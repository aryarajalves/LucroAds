import asyncio
from datetime import timedelta

import httpx
from fastapi.testclient import TestClient

from app.core.security import create_access_token, hash_password
from app.core.timezone import today_business
from app.db.migrations import run_schema_migrations, seed_initial_data
from app.db.session import Base
from app.main import app
from app.models import User
from app.services.ad_spy.providers import search_ads_multi_provider, update_spy_settings
from tests.test_utmfy import TestingSessionLocal, _auth_headers, test_engine


def _reset_db():
    Base.metadata.drop_all(bind=test_engine)
    run_schema_migrations(test_engine)
    db = TestingSessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()


def test_spy_settings_admin_only_and_secret_masking():
    """Valida RBAC admin-only em /api/spy/settings e máscara de tokens."""
    _reset_db()
    db = TestingSessionLocal()
    try:
        normal_user = User(
            name="Comum Spy",
            email="comum_spy@teste.com",
            password_hash=hash_password("SenhaForte123!"),
            role="user",
            permissions={"espiao": True},
            is_active=True,
        )
        db.add(normal_user)
        db.commit()
        user_headers = {
            "Authorization": f"Bearer {create_access_token(str(normal_user.id), normal_user.role)}"
        }
    finally:
        db.close()

    client = TestClient(app)
    admin_headers = _auth_headers(client)

    assert client.get("/api/spy/settings", headers=user_headers).status_code == 403
    assert client.put("/api/spy/settings", headers=user_headers, json={"preferred_provider": "apify"}).status_code == 403

    r_put = client.put(
        "/api/spy/settings",
        headers=admin_headers,
        json={
            "preferred_provider": "apify",
            "apify_token": "apify_api_SUPERSECRET9999",
            "searchapi_key": "sapi_SECRETKEY1234",
        },
    )
    assert r_put.status_code == 200
    s = r_put.json()["settings"]
    assert s["preferred_provider"] == "apify"
    assert s["has_apify_token"] is True
    assert s["has_searchapi_key"] is True
    assert "SUPERSECRET" not in (s["masked_apify_token"] or "")
    assert "SECRETKEY" not in (s["masked_searchapi_key"] or "")


def test_multi_provider_search_direct_fallback_to_apify_and_searchapi():
    """Valida Modo Direto bloqueado -> fallback automático para Apify e consulta SearchApi.io (sem rede real)."""
    _reset_db()
    db = TestingSessionLocal()
    try:
        update_spy_settings(
            db,
            preferred_provider="direct",
            apify_token="apify_fake_token_123456",
            searchapi_key="searchapi_fake_key_123456",
        )
    finally:
        db.close()

    # 1. Simula Meta bloqueando o modo direto (HTTP 403) e SearchApi retornando 2 anúncios
    def _mock_fallback(request: httpx.Request) -> httpx.Response:
        url_str = str(request.url)
        if "facebook.com" in url_str:
            return httpx.Response(403, text="checkpoint captcha")
        if "searchapi.io" in url_str:
            return httpx.Response(
                200,
                json={
                    "ads": [
                        {
                            "ad_archive_id": "111222333",
                            "page_name": "Astrologia Escala",
                            "start_date": "2025-01-01",
                            "collation_count": 7,
                            "snapshot": {
                                "title": "Seu Mapa Astral Completo",
                                "body": {"text": "Faça o quiz agora"},
                                "link_url": "https://quiz.astrologiaescala.com/start",
                                "videos": [{"video_hd_url": "https://cdn.meta.exemplo/v1.mp4"}],
                            },
                        },
                        {
                            "ad_archive_id": "444555666",
                            "page_name": "Teste Novo",
                            "start_date": today_business().isoformat(),
                            "collation_count": 1,
                            "snapshot": {
                                "body": {"text": "Novo anúncio"},
                                "images": [{"original_image_url": "https://cdn.meta.exemplo/i1.jpg"}],
                            },
                        },
                    ]
                },
            )
        if "api.apify.com" in url_str:
            return httpx.Response(
                200,
                json=[
                    {
                        "ad_archive_id": "999888777",
                        "page_name": "Concorrente Apify",
                        "start_date": "2025-02-01",
                        "collation_count": 6,
                        "snapshot": {
                            "title": "Bússola da Vida",
                            "body": {"text": "Descubra seu signo"},
                            "link_url": "https://pay.hotmart.com/ABC123",
                            "videos": [{"video_sd_url": "https://cdn.meta.exemplo/apify.mp4"}],
                        },
                    }
                ],
            )
        return httpx.Response(404)

    async def _run_checks():
        transport = httpx.MockTransport(_mock_fallback)
        db_local = TestingSessionLocal()
        try:
            async with httpx.AsyncClient(transport=transport) as mock_client:
                # Modo auto: tenta direct -> 403 -> cai automaticamente para searchapi!
                res_auto = await search_ads_multi_provider(
                    db_local,
                    query="mapa astral",
                    only_scaling=True,
                    provider_override="auto",
                    http_client=mock_client,
                )
                assert res_auto["provider_used"] == "searchapi"
                assert res_auto["fallback_notice"] is not None
                assert res_auto["total"] == 1  # only_scaling filtrou apenas o de 7 variações / 2025
                assert res_auto["items"][0]["funnel_type"] == "quiz"
                assert res_auto["items"][0]["scale_status"] == "scaling"

                # Provedor Apify explícito com min_active_days=10
                res_apify = await search_ads_multi_provider(
                    db_local,
                    query="astrologia",
                    min_active_days=10,
                    provider_override="apify",
                    http_client=mock_client,
                )
                assert res_apify["provider_used"] == "apify"
                assert res_apify["total"] == 1
                assert res_apify["items"][0]["scale_status"] == "scaling"
                assert res_apify["items"][0]["page_name"] == "Concorrente Apify"
                assert res_apify["items"][0]["funnel_type"] == "checkout"
                assert res_apify["items"][0]["media_type"] == "video"
        finally:
            db_local.close()

    asyncio.run(_run_checks())


def test_spy_media_proxy_rejects_unauthorized_ssrf_and_non_meta_domains():
    """Regressão: proxy de vídeo exige token válido e aceita somente domínios da CDN Meta."""
    _reset_db()
    client = TestClient(app)
    headers = _auth_headers(client)
    jwt_token = headers["Authorization"].replace("Bearer ", "")

    # Token inválido -> 401
    r_unauth = client.get("/api/spy/media-proxy?url=https://video.fbcdn.net/v.mp4&token=token_invalido_123")
    assert r_unauth.status_code == 401

    # Domínio fora da whitelist Meta -> 400
    r_foreign = client.get(f"/api/spy/media-proxy?url=https://evil.example.com/v.mp4&token={jwt_token}")
    assert r_foreign.status_code == 400

    # SSRF loopback -> 400
    r_ssrf = client.get(f"/api/spy/media-proxy?url=http://127.0.0.1:8000/secret&token={jwt_token}")
    assert r_ssrf.status_code == 400


def test_language_and_offer_category_filters():
    """Valida filtragem de espanhol em buscas PT e classificação de Infoproduto vs E-commerce/App/WhatsApp."""
    from app.services.ad_spy.interpreter import detect_ad_language, detect_offer_category

    assert detect_ad_language("Futuro Revelado", "¿Curioso sobre tu futuro? Lecturas de palma IA") == "es"
    assert detect_ad_language("Mapa Astral", "Descubra hoje o bloqueio do seu signo, clique agora!") == "pt"

    assert detect_offer_category("https://quiz.astrowake.com/mapa", "Responda o quiz", funnel_type="quiz") == "infoproduto"
    assert detect_offer_category("https://sementesdgaia.com", "Compre joias e semijoias com pedras naturais anti-alérgicos") == "ecommerce"
    assert detect_offer_category("https://play.google.com/store/apps/details?id=x", "Baixe o app", cta_text="Instalar") == "app"
    assert detect_offer_category("https://instagram.com/perfil", "Siga o perfil") == "instagram"
    assert detect_offer_category("https://wa.me/5511999999999", "Atendimento agora", funnel_type="whatsapp") == "whatsapp"


def test_spy_blacklist_crud_search_filtering_and_social_links():
    """Valida Blacklist (criar, listar, filtrar buscas, desbloquear) e extração de links Facebook/Instagram."""
    _reset_db()
    client = TestClient(app)
    headers = _auth_headers(client)

    # Configura Apify fake
    r_cfg = client.put(
        "/api/spy/settings",
        headers=headers,
        json={"preferred_provider": "apify", "apify_token": "apify_fake_token_12345"},
    )
    assert r_cfg.status_code == 200

    # Adiciona anunciante na Blacklist
    r_add = client.post(
        "/api/spy/blacklist",
        headers=headers,
        json={"page_name": "Loja Bloqueada", "page_id": "999111", "reason": "E-commerce"},
    )
    assert r_add.status_code == 201
    blocked_id = r_add.json()["item"]["id"]
    assert r_add.json()["already_blocked"] is False

    # Idempotência: bloquear o mesmo nome novamente não duplica
    r_dup = client.post(
        "/api/spy/blacklist",
        headers=headers,
        json={"page_name": "loja bloqueada", "reason": "E-commerce confirmado"},
    )
    assert r_dup.status_code == 201
    assert r_dup.json()["already_blocked"] is True
    assert r_dup.json()["item"]["id"] == blocked_id

    # Listagem da Blacklist
    r_list = client.get("/api/spy/blacklist", headers=headers)
    assert r_list.status_code == 200
    assert r_list.json()["total"] == 1

    def _mock_apify(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json=[
                {
                    "ad_archive_id": "ad_blocked_1",
                    "page_id": "999111",
                    "page_name": "Loja Bloqueada",
                    "start_date": "2026-12-01",
                    "snapshot": {
                        "body": {"text": "Compre nosso planner físico hoje mesmo"},
                        "page_profile_uri": "https://www.facebook.com/lojabloqueada",
                    },
                },
                {
                    "ad_archive_id": "ad_allowed_1",
                    "page_id": "888222",
                    "page_name": "Claudia Lisboa",
                    "start_date": "2026-12-01",
                    "snapshot": {
                        "body": {"text": "Descubra seu mapa astral hoje"},
                        "page_profile_uri": "https://www.facebook.com/claudialisboa",
                        "instagram_actor_name": "claudialisboa.oficial",
                    },
                },
            ],
        )

    async def _run_search():
        transport = httpx.MockTransport(_mock_apify)
        db_local = TestingSessionLocal()
        try:
            async with httpx.AsyncClient(transport=transport) as mock_client:
                return await search_ads_multi_provider(
                    db_local,
                    query="astrologia",
                    provider_override="apify",
                    language="all",
                    http_client=mock_client,
                )
        finally:
            db_local.close()

    res = asyncio.run(_run_search())
    assert res["total"] == 1
    assert res["blocked_filtered_count"] == 1
    assert res["items"][0]["page_name"] == "Claudia Lisboa"
    assert res["items"][0]["page_url"] == "https://www.facebook.com/claudialisboa"
    assert res["items"][0]["instagram_url"] == "https://www.instagram.com/claudialisboa.oficial/"

    # Remove da Blacklist e confirma que volta a aparecer
    r_del = client.delete(f"/api/spy/blacklist/{blocked_id}", headers=headers)
    assert r_del.status_code == 204
    res_after = asyncio.run(_run_search())
    assert res_after["total"] == 2
    assert res_after["blocked_filtered_count"] == 0


def test_spy_funnel_map_mcp_tools_and_json_import():
    """Valida tools MCP (list_spy_saved_ads, get_spy_ad_details, save_spy_funnel_map) e PUT /funnel-map."""
    _reset_db()
    client = TestClient(app)
    headers = _auth_headers(client)

    # Cria 2 criativos da mesma anunciante
    r1 = client.post(
        "/api/spy/ads",
        headers=headers,
        json={
            "page_name": "Claudia Lisboa",
            "headline": "Mapa 1",
            "destination_url": "https://claudialisboa.com.br/pv",
            "download_media": False,
            "capture_funnel": False,
        },
    )
    r2 = client.post(
        "/api/spy/ads",
        headers=headers,
        json={
            "page_name": "Claudia Lisboa",
            "headline": "Mapa 2",
            "download_media": False,
            "capture_funnel": False,
        },
    )
    assert r1.status_code == 201 and r2.status_code == 201
    ad1_id = r1.json()["item"]["id"]
    ad2_id = r2.json()["item"]["id"]

    # Cria token MCP com escopos read_spy e write_spy
    r_tok = client.post(
        "/api/mcp/tokens",
        headers=headers,
        json={"name": "Antigravity Funil", "scopes": ["read_spy", "write_spy"]},
    )
    assert r_tok.status_code == 201
    mcp_headers = {"Authorization": f"Bearer {r_tok.json()['plain_token']}"}

    # Lista anúncios via MCP
    r_list = client.post(
        "/api/mcp",
        headers=mcp_headers,
        json={
            "jsonrpc": "2.0",
            "id": 1,
            "method": "tools/call",
            "params": {"name": "list_spy_saved_ads", "arguments": {"search": "Claudia"}},
        },
    )
    assert r_list.status_code == 200
    assert '"Claudia Lisboa"' in r_list.json()["result"]["content"][0]["text"]

    # Salva mapa mental via MCP aplicando para todos os criativos do anunciante
    funnel_map_payload = {
        "title": "Funil Completo — Claudia Lisboa",
        "summary": "VSL direta com combo de 2 mapas",
        "generated_by": "antigravity_mcp",
        "nodes": [
            {
                "id": "n1",
                "parent_id": None,
                "type": "ad",
                "title": "Anúncio Vídeo Ano Novo",
                "summary": "Gancho sobre sacudida nos relacionamentos.",
                "triggers": ["Urgência sazonal"],
            },
            {
                "id": "n2",
                "parent_id": "n1",
                "branch_label": "Clique no anúncio",
                "type": "checkout",
                "title": "Checkout Combo 2 Mapas",
                "url": "https://claudialisboa.com.br/pv",
                "price": "R$ 149,90",
                "objections": ["Não entendo de astrologia"],
                "modeling_tip": "Usar ancoragem de R$ 199,80 por R$ 149,90.",
            },
        ],
    }
    r_save = client.post(
        "/api/mcp",
        headers=mcp_headers,
        json={
            "jsonrpc": "2.0",
            "id": 2,
            "method": "tools/call",
            "params": {
                "name": "save_spy_funnel_map",
                "arguments": {
                    "ad_id": ad1_id,
                    "apply_to_advertiser": True,
                    "funnel_map": funnel_map_payload,
                },
            },
        },
    )
    assert r_save.status_code == 200
    assert '"updated_ads_count": 2' in r_save.json()["result"]["content"][0]["text"]

    # Confirma via get_spy_ad_details no anúncio irmão (ad2_id) que o mapa foi replicado
    r_det = client.post(
        "/api/mcp",
        headers=mcp_headers,
        json={
            "jsonrpc": "2.0",
            "id": 3,
            "method": "tools/call",
            "params": {"name": "get_spy_ad_details", "arguments": {"ad_id": ad2_id}},
        },
    )
    assert r_det.status_code == 200
    assert "Checkout Combo 2 Mapas" in r_det.json()["result"]["content"][0]["text"]

    # Importação via HTTP com JSON inválido (sem nodes) -> 400
    r_bad = client.put(
        f"/api/spy/ads/{ad1_id}/funnel-map",
        headers=headers,
        json={"funnel_map": {"title": "Vazio", "nodes": []}},
    )
    assert r_bad.status_code == 400


def test_spy_generate_funnel_map_auto_with_ai(monkeypatch):
    """Valida geração automática em 1 clique do Mapa Mental do Funil via OpenAI (mockado)."""
    import json
    from app.models import SpySavedAd
    from app.services.ad_spy import funnel_map as fm_mod
    from app.services.ad_spy.ai_analyzer import reset_ai_rate_limits_for_tests
    from app.services.ad_spy.providers import get_or_create_spy_settings

    _reset_db()
    reset_ai_rate_limits_for_tests()
    monkeypatch.setattr(fm_mod, "get_effective_openai_api_key", lambda: "sk-proj-FAKE_FUNNEL_MAP")
    client = TestClient(app)
    headers = _auth_headers(client)

    r_ad = client.post(
        "/api/spy/ads",
        headers=headers,
        json={
            "page_name": "Mapa Auto",
            "headline": "Combo Astral",
            "ad_copy": "Clique e descubra seu mapa por R$ 47",
            "download_media": False,
            "capture_funnel": False,
        },
    )
    assert r_ad.status_code == 201
    ad_id = r_ad.json()["item"]["id"]

    def _mock_openai(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(
                                {
                                    "title": "Funil Completo — Mapa Auto",
                                    "summary": "VSL direta para checkout Hotmart com order bump.",
                                    "nodes": [
                                        {
                                            "id": "n1",
                                            "parent_id": None,
                                            "type": "ad",
                                            "title": "Anúncio Vídeo",
                                            "summary": "Gancho direto",
                                            "triggers": ["Curiosidade"],
                                        },
                                        {
                                            "id": "n2",
                                            "parent_id": "n1",
                                            "branch_label": "Clique",
                                            "type": "checkout",
                                            "title": "Checkout Hotmart",
                                            "price": "R$ 47,00",
                                            "modeling_tip": "Usar oferta de entrada de R$ 47.",
                                        },
                                    ],
                                }
                            )
                        }
                    }
                ]
            },
        )

    db = TestingSessionLocal()
    try:
        ad = db.query(SpySavedAd).filter(SpySavedAd.id == ad_id).first()
        cfg = get_or_create_spy_settings(db)

        async def _run():
            transport = httpx.MockTransport(_mock_openai)
            async with httpx.AsyncClient(transport=transport) as mock_client:
                return await fm_mod.generate_funnel_map_with_ai(
                    db,
                    user_id=1,
                    ad=ad,
                    cfg=cfg,
                    apply_to_advertiser=True,
                    http_client=mock_client,
                )

        result = asyncio.run(_run())
        assert result["funnel_map"]["title"] == "Funil Completo — Mapa Auto"
        assert result["funnel_map"]["generated_by"].startswith("openai:")
        assert len(result["funnel_map"]["nodes"]) == 2
    finally:
        db.close()


def test_funnel_capture_extracts_multiple_order_bumps_from_checkout_json():
    """Valida extração de múltiplos Order Bumps de JSON embutido em checkouts (Hotmart/Kiwify)."""
    from app.services.ad_spy.funnel_capture import _extract_funnel_from_html

    fake_checkout_html = """
    <html><head><title>Checkout Hotmart</title></head><body>
    <h1>Mapa do Trabalho</h1><p>R$ 89,00</p>
    <script>
      window.__NUXT__ = {"orderBumps": [
        {"title": "Mapa do Dinheiro", "price": "R$ 47,00"},
        {"title": "Mapa do Amor", "price": "R$ 39,90"},
        {"title": "Previsões 2027", "price": "R$ 59,00"}
      ]};
    </script>
    </body></html>
    """
    snap = _extract_funnel_from_html(
        html=fake_checkout_html,
        original_url="https://pay.hotmart.com/ABC123",
        final_url="https://pay.hotmart.com/ABC123",
        redirect_chain=["https://pay.hotmart.com/ABC123"],
        http_status=200,
    )
    obs = snap["detected_order_bumps"]
    assert len(obs) == 3
    assert any("Mapa do Dinheiro" in o for o in obs)
    assert any("Mapa do Amor" in o for o in obs)
    assert any("Previsões 2027" in o for o in obs)
