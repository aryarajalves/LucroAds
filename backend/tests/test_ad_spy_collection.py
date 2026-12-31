import asyncio
from datetime import timedelta

import httpx
import pytest
from fastapi.testclient import TestClient

from app.core.timezone import today_business
from app.db.migrations import run_schema_migrations, seed_initial_data
from app.db.session import Base
from app.main import app
from app.services.ad_spy import (
    compute_scale_metrics,
    detect_funnel_type,
    extract_ad_id_from_library_url,
    store_remote_media,
)
from tests.test_utmfy import TestingSessionLocal, _auth_headers, test_engine


def _reset_db():
    Base.metadata.drop_all(bind=test_engine)
    run_schema_migrations(test_engine)
    db = TestingSessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()


def test_ad_spy_interpreter_and_media_ssrf_protection():
    """Valida extração de ID, detecção de funil, Termômetro de Escala e bloqueio SSRF."""
    assert (
        extract_ad_id_from_library_url("https://www.facebook.com/ads/library/?id=9876543210123")
        == "9876543210123"
    )
    assert extract_ad_id_from_library_url("https://google.com") is None

    assert detect_funnel_type("https://quiz.astrowake.com/mapa") == "quiz"
    assert detect_funnel_type("https://pay.hotmart.com/X12345") == "checkout"
    assert detect_funnel_type("https://wa.me/5511999999999") == "whatsapp"
    assert detect_funnel_type("https://oferta.exemplo.com/vsl") == "vsl"

    days_old = today_business() - timedelta(days=20)
    days, scale = compute_scale_metrics(started_at=days_old, variations_count=1)
    assert days == 20
    assert scale == "scaling"

    _, scale_var = compute_scale_metrics(started_at=today_business(), variations_count=6)
    assert scale_var == "scaling"

    _, scale_val = compute_scale_metrics(
        started_at=today_business() - timedelta(days=10), variations_count=1
    )
    assert scale_val == "validating"

    _, scale_test = compute_scale_metrics(started_at=today_business(), variations_count=1)
    assert scale_test == "testing"

    # Proteção SSRF bloqueia loopback/IP privado
    async def _try_ssrf():
        try:
            await store_remote_media("http://127.0.0.1:8000/interno.mp4")
            return False
        except ValueError:
            return True

    assert asyncio.run(_try_ssrf()) is True

    # Download válido simulado (sem rede real) salva no fallback local quando B2 está desligado
    def _mock_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, headers={"content-type": "video/mp4"}, content=b"\x00\x00\x00\x18ftypmp42")

    async def _try_mock_download():
        transport = httpx.MockTransport(_mock_handler)
        async with httpx.AsyncClient(transport=transport) as mock_client:
            return await store_remote_media(
                "https://cdn.exemplo-publico.com/video.mp4",
                http_client=mock_client,
            )

    backend, key, mtype = asyncio.run(_try_mock_download())
    assert backend in ("local", "b2")
    assert key.endswith(".mp4")
    assert mtype == "video"


def test_ad_spy_collections_and_ads_crud_with_filters():
    """Valida CRUD de pastas e anúncios, rejeição de URL javascript:, filtros e preservação ao excluir pasta."""
    _reset_db()
    client = TestClient(app)
    headers = _auth_headers(client)

    # 1. Criar pasta
    r_col = client.post(
        "/api/spy/collections",
        headers=headers,
        json={"name": "Ganchos Astrowake", "description": "Vídeos validados", "color": "blue"},
    )
    assert r_col.status_code == 201
    col_id = r_col.json()["item"]["id"]

    # 2. Rejeita URL javascript: (proteção XSS)
    r_bad = client.post(
        "/api/spy/ads",
        headers=headers,
        json={
            "page_name": "Teste XSS",
            "destination_url": "javascript:alert(1)",
            "download_media": False,
        },
    )
    assert r_bad.status_code == 400

    # 3. Salva anúncio escalando com URL de quiz e SSRF na mídia (falha parcial controlada)
    started_20d = (today_business() - timedelta(days=20)).isoformat()
    r_ad = client.post(
        "/api/spy/ads",
        headers=headers,
        json={
            "collection_id": col_id,
            "page_name": "Portal Astral Pro",
            "ad_library_url": "https://www.facebook.com/ads/library/?id=555666777888",
            "destination_url": "https://quiz.portalastral.com/inicio",
            "original_media_url": "http://127.0.0.1/bloqueado.mp4",
            "media_type": "video",
            "headline": "Descubra seu mapa astral hoje",
            "ad_copy": "Responda o quiz de 2 minutos.",
            "started_at": started_20d,
            "variations_count": 3,
            "tags": ["gancho", "quiz"],
            "notes": "Excelente retenção nos 3s",
            "download_media": True,
        },
    )
    assert r_ad.status_code == 201
    body = r_ad.json()
    ad = body["item"]
    assert ad["external_ad_id"] == "555666777888"
    assert ad["funnel_type"] == "quiz"
    assert ad["scale_status"] == "scaling"
    assert ad["active_days"] == 20
    assert ad["storage_backend"] == "none"
    assert body["media_warning"] is not None

    # 4. Listagem filtrada por scale_status=scaling e funnel_type=quiz
    r_list = client.get(
        f"/api/spy/ads?collection_id={col_id}&scale_status=scaling&funnel_type=quiz&search=Portal",
        headers=headers,
    )
    assert r_list.status_code == 200
    assert r_list.json()["total"] == 1
    assert r_list.json()["summary"]["scaling_count"] == 1

    # 5. Excluir pasta preserva o anúncio em "Todos" (collection_id = None)
    r_del_col = client.delete(f"/api/spy/collections/{col_id}", headers=headers)
    assert r_del_col.status_code == 204

    r_after_col = client.get("/api/spy/ads", headers=headers)
    assert r_after_col.status_code == 200
    assert r_after_col.json()["total"] == 1
    assert r_after_col.json()["items"][0]["collection_id"] is None

    # 6. Excluir anúncio
    r_del_ad = client.delete(f"/api/spy/ads/{ad['id']}", headers=headers)
    assert r_del_ad.status_code == 204
    assert client.get("/api/spy/ads", headers=headers).json()["total"] == 0


def test_ad_spy_funnel_snapshot_capture_and_custom_steps():
    """Valida captura de funil (redirect, preços, ferramentas, checkout, anti-SSRF) e etapas manuais."""
    from app.services.ad_spy.funnel_capture import capture_funnel_snapshot

    _reset_db()
    sample_html = """
    <html>
      <head>
        <title>Quiz Bússola Astrológica</title>
        <meta name="description" content="Descubra seu mapa em 2 minutos" />
        <script src="https://connect.facebook.net/en_US/fbevents.js"></script>
      </head>
      <body>
        <h1>Descubra o bloqueio do seu signo</h1>
        <p>Acesso completo por apenas R$ 47,00 hoje + bônus de R$ 19,90!</p>
        <a href="https://pay.hotmart.com/X999999">Garantir agora</a>
      </body>
    </html>
    """

    def _mock_funnel(request: httpx.Request) -> httpx.Response:
        if "short.exemplo.com" in str(request.url):
            return httpx.Response(302, headers={"location": "https://quiz.astrowake.exemplo/start"})
        return httpx.Response(200, text=sample_html)

    async def _run_capture():
        transport = httpx.MockTransport(_mock_funnel)
        async with httpx.AsyncClient(transport=transport) as mock_client:
            return await capture_funnel_snapshot(
                "https://short.exemplo.com/go",
                http_client=mock_client,
            )

    snap = asyncio.run(_run_capture())
    assert snap["final_url"] == "https://quiz.astrowake.exemplo/start"
    assert len(snap["redirect_chain"]) == 2
    assert snap["title"] == "Quiz Bússola Astrológica"
    assert "Meta Pixel" in snap["detected_tools"]
    assert "Hotmart" in snap["detected_tools"]
    assert "R$ 47,00" in snap["detected_prices"]
    assert "https://pay.hotmart.com/X999999" in snap["checkout_links"]

    # Valida PUT /api/spy/ads/{id}/funnel-steps
    client = TestClient(app)
    headers = _auth_headers(client)
    r_ad = client.post(
        "/api/spy/ads",
        headers=headers,
        json={"page_name": "Funil Teste", "download_media": False, "capture_funnel": False},
    )
    ad_id = r_ad.json()["item"]["id"]

    r_steps = client.put(
        f"/api/spy/ads/{ad_id}/funnel-steps",
        headers=headers,
        json={
            "steps": [
                {"label": "Quiz Inicial", "url": "https://quiz.exemplo.com", "notes": "10 perguntas"},
                {"label": "Checkout", "url": "https://pay.hotmart.com/ABC", "notes": "R$ 47 + 2 OB"},
            ]
        },
    )
    assert r_steps.status_code == 200
    assert len(r_steps.json()["funnel_snapshot"]["custom_steps"]) == 2


@pytest.mark.regression
def test_save_spy_ad_accepts_long_meta_cdn_urls_over_1000_chars():
    """Regressão: URLs assinadas da CDN da Meta (>1000 chars) não podem causar HTTP 422 ao salvar."""
    _reset_db()
    client = TestClient(app)
    headers = _auth_headers(client)

    long_cdn_video = "https://video.fcgh10-1.fna.fbcdn.net/v/t42.1790-2/video.mp4?efg=" + ("A" * 1400)
    long_cdn_thumb = "https://scontent.fcgh10-1.fna.fbcdn.net/v/t39.35426-6/thumb.jpg?oe=" + ("B" * 1400)

    r_ad = client.post(
        "/api/spy/ads",
        headers=headers,
        json={
            "source_provider": "apify",
            "page_name": "Claudia Lisboa",
            "media_type": "video",
            "original_media_url": long_cdn_video,
            "thumbnail_url": long_cdn_thumb,
            "download_media": False,
            "capture_funnel": False,
        },
    )
    assert r_ad.status_code == 201
    assert len(r_ad.json()["item"]["original_media_url"]) > 1400
