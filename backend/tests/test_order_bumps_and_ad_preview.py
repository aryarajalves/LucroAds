import asyncio
from datetime import datetime

import httpx
import pytest
from fastapi.testclient import TestClient

from app.core.timezone import now_business, today_business
from app.db.migrations import run_schema_migrations, seed_initial_data
from app.db.session import Base
from app.main import app
from app.models import AdAccount, AdCampaign, AdCreative, AdMetricDaily, AdSet, IntegrationConfig, Order
from app.services.hotmart_webhook import process_hotmart_event
from app.services.meta_sync import MetaAdsSyncService
from tests.test_utmfy import TestingSessionLocal, _auth_headers, test_engine


def _reset_db():
    Base.metadata.drop_all(bind=test_engine)
    run_schema_migrations(test_engine)
    db = TestingSessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()


def _payload(
    tx_id: str,
    prod_id: int,
    prod_name: str,
    gross: float,
    net: float,
    sck: str = "",
    is_ob: bool = False,
    parent_tx: str = "",
):
    now_ms = int(now_business().timestamp() * 1000)
    ob_dict = {"is_order_bump": is_ob}
    if parent_tx:
        ob_dict["parent_purchase_transaction"] = parent_tx
    return {
        "event": "PURCHASE_APPROVED",
        "version": "2.0.0",
        "data": {
            "buyer": {"name": "Cliente Funil", "email": "funil@teste.com"},
            "product": {"id": prod_id, "name": prod_name},
            "purchase": {
                "transaction": tx_id,
                "status": "APPROVED",
                "price": {"value": gross, "currency_value": "BRL"},
                "full_price": {"value": gross, "currency_value": "BRL"},
                "origin": {"sck": sck} if sck else {},
                "order_bump": ob_dict,
                "order_date": now_ms,
                "approved_date": now_ms,
            },
            "commissions": [
                {"value": round(gross - net, 2), "source": "MARKETPLACE", "currency_value": "BRL"},
                {"value": net, "source": "PRODUCER", "currency_value": "BRL"},
            ],
        },
    }


def test_order_bumps_separated_from_main_sales_with_exact_prices_and_parent_inheritance():
    """1 venda principal + 3 Order Bumps de preços diferentes -> CPA usa só 1 venda; faturamento soma tudo."""
    _reset_db()
    today_dt = today_business()

    db = TestingSessionLocal()
    try:
        acc = AdAccount(platform="meta", external_id="act_ob_1", name="Conta OB")
        db.add(acc)
        db.flush()
        camp = AdCampaign(
            platform="meta",
            ad_account_id=acc.id,
            external_id="camp_ob_1",
            name="Campanha OB",
            status="ACTIVE",
            category="sales",
        )
        db.add(camp)
        db.flush()
        adset = AdSet(
            platform="meta",
            ad_account_id=acc.id,
            campaign_id=camp.id,
            external_id="adset_ob_1",
            name="Conjunto OB",
            status="ACTIVE",
        )
        db.add(adset)
        db.flush()
        ad = AdCreative(
            platform="meta",
            ad_account_id=acc.id,
            campaign_id=camp.id,
            ad_set_id=adset.id,
            external_id="ad_ob_1",
            name="AD_OB_CRIATIVO_01",
            status="ACTIVE",
        )
        db.add(ad)
        db.flush()
        db.add(
            AdMetricDaily(
                platform="meta",
                ad_account_id=acc.id,
                campaign_id=camp.id,
                ad_set_id=adset.id,
                ad_id=ad.id,
                metric_date=today_dt,
                spend_cents=2000,  # R$ 20,00 gastos
                impressions=1000,
                clicks=20,
            )
        )
        db.commit()

        # 1 venda principal + 3 Order Bumps de preços diferentes (o 3º sem sck, herdando do parent)
        process_hotmart_event(db, _payload("HP_MAIN_C1", 101, "Bússola Astrológica", 47.0, 25.90, sck="AD_OB_CRIATIVO_01", is_ob=False))
        process_hotmart_event(db, _payload("HP_MAIN_C2", 201, "Order Bump 1 - Guia", 19.90, 12.00, sck="AD_OB_CRIATIVO_01", is_ob=True, parent_tx="HP_MAIN_C1"))
        process_hotmart_event(db, _payload("HP_MAIN_C3", 202, "Order Bump 2 - Mapa", 29.90, 18.50, sck="AD_OB_CRIATIVO_01", is_ob=True, parent_tx="HP_MAIN_C1"))
        process_hotmart_event(db, _payload("HP_MAIN_C4", 203, "Order Bump 3 - Áudio", 37.00, 22.00, sck="", is_ob=True, parent_tx="HP_MAIN_C1"))
    finally:
        db.close()

    client = TestClient(app)
    headers = _auth_headers(client)

    # 1. Tabela Meta: 1 venda principal (CPA = R$ 20,00), 3 Order Bumps (R$ 52,50), Faturamento total = R$ 78,40
    r_meta = client.get("/api/meta/campaigns?preset=today&sort_by=order_bumps&sort_dir=desc", headers=headers)
    assert r_meta.status_code == 200
    row = r_meta.json()["items"][0]
    assert row["sales_count"] == 1
    assert row["cpa_cents"] == 2000
    assert row["order_bump_count"] == 3
    assert row["order_bump_revenue_cents"] == 5250
    assert row["revenue_cents"] == 7840

    # 2. Resumo: separa sales_by_product (principal) vs order_bumps_by_product (3 bumps)
    r_sum = client.get("/api/dashboard/summary?preset=today", headers=headers)
    assert r_sum.status_code == 200
    s = r_sum.json()
    assert s["kpis"]["main_sales_count"] == 1
    assert s["kpis"]["main_revenue_cents"] == 2590
    assert s["kpis"]["order_bump_count"] == 3
    assert s["kpis"]["order_bump_revenue_cents"] == 5250
    assert s["kpis"]["order_bump_rate_percent"] == 300.0
    assert len(s["sales_by_product"]) == 1
    assert s["sales_by_product"][0]["product_name"] == "Bússola Astrológica"
    assert len(s["order_bumps_by_product"]) == 3
    ob_sum = sum(item["net_revenue_cents"] for item in s["order_bumps_by_product"])
    assert ob_sum == 5250


def test_ad_creative_preview_streams_video_or_falls_back_to_iframe():
    """Valida preview sob demanda via Meta Graph API (vídeo direto + fallback iframe) sem gravar em disco."""
    _reset_db()
    db = TestingSessionLocal()
    try:
        cfg = db.query(IntegrationConfig).filter(IntegrationConfig.platform == "meta").first()
        cfg.config_json = {"access_token": "tok_preview_123"}
        acc = AdAccount(platform="meta", external_id="act_prev", name="Conta Preview")
        db.add(acc)
        db.flush()
        camp = AdCampaign(platform="meta", ad_account_id=acc.id, external_id="c_prev", name="Camp", status="ACTIVE")
        db.add(camp)
        db.flush()
        adset = AdSet(platform="meta", ad_account_id=acc.id, campaign_id=camp.id, external_id="s_prev", name="Set", status="ACTIVE")
        db.add(adset)
        db.flush()
        ad = AdCreative(
            platform="meta",
            ad_account_id=acc.id,
            campaign_id=camp.id,
            ad_set_id=adset.id,
            external_id="1202999888777",
            name="AD05_VIDEO",
            status="ACTIVE",
        )
        db.add(ad)
        db.commit()
        ad_id = ad.id

        # Caso 1: Meta retorna video_id com source direto
        def handler_video(request: httpx.Request) -> httpx.Response:
            path = request.url.path
            if path.endswith("/1202999888777"):
                return httpx.Response(
                    200,
                    json={
                        "id": "1202999888777",
                        "name": "AD05_VIDEO",
                        "creative": {
                            "video_id": "99887766",
                            "title": "Descubra seu mapa",
                            "body": "Texto principal do anúncio",
                            "thumbnail_url": "https://scontent.fbcdn.net/thumb.jpg",
                            "call_to_action_type": "LEARN_MORE",
                        },
                    },
                )
            if path.endswith("/99887766"):
                return httpx.Response(
                    200,
                    json={
                        "source": "https://video.fbcdn.net/v/ad05.mp4",
                        "length": 34.6,
                    },
                )
            return httpx.Response(404, json={"error": {"message": "not found"}})

        async def _run_video():
            async with httpx.AsyncClient(transport=httpx.MockTransport(handler_video)) as client:
                return await MetaAdsSyncService(client=client).get_ad_creative_preview(db, ad_id)

        res1 = asyncio.run(_run_video())
        assert res1["media_type"] == "video"
        assert res1["video_url"] == "https://video.fbcdn.net/v/ad05.mp4"
        assert res1["video_length_sec"] == 34.6
        assert res1["headline"] == "Descubra seu mapa"
        assert res1["primary_text"] == "Texto principal do anúncio"
        assert res1["cta"] == "LEARN_MORE"

        # Caso 2: Vídeo sem permissão de source -> cai no fallback de iframe oficial da Meta
        def handler_fallback(request: httpx.Request) -> httpx.Response:
            path = request.url.path
            if path.endswith("/1202999888777"):
                return httpx.Response(
                    200,
                    json={"id": "1202999888777", "creative": {"video_id": "99887766"}},
                )
            if path.endswith("/99887766"):
                return httpx.Response(403, json={"error": {"message": "no permission"}})
            if path.endswith("/previews"):
                return httpx.Response(
                    200,
                    json={"data": [{"body": '<iframe src="https://www.facebook.com/ads/api/preview_iframe.php?d=abc&amp;t=1"></iframe>'}]},
                )
            return httpx.Response(404)

        async def _run_fallback():
            async with httpx.AsyncClient(transport=httpx.MockTransport(handler_fallback)) as client:
                return await MetaAdsSyncService(client=client).get_ad_creative_preview(db, ad_id)

        res2 = asyncio.run(_run_fallback())
        assert res2["video_url"] is None
        assert res2["preview_iframe_src"] == "https://www.facebook.com/ads/api/preview_iframe.php?d=abc&t=1"
    finally:
        db.close()


@pytest.mark.regression
def test_hotmart_c1_never_classified_as_order_bump_and_c2_inherits_parent():
    """Regressão: Hotmart envia order_bump.is_order_bump=true e parent_purchase_transaction sem C1 no próprio C1."""
    _reset_db()
    db = TestingSessionLocal()
    try:
        acc = AdAccount(platform="meta", external_id="act_c1", name="Conta C1")
        db.add(acc)
        db.flush()
        camp = AdCampaign(
            platform="meta",
            ad_account_id=acc.id,
            external_id="camp_c1",
            name="Campanha C1",
            status="ACTIVE",
            category="sales",
        )
        db.add(camp)
        db.flush()
        adset = AdSet(
            platform="meta",
            ad_account_id=acc.id,
            campaign_id=camp.id,
            external_id="adset_c1",
            name="CJ04_habito-tranquilas",
            status="ACTIVE",
        )
        db.add(adset)
        db.flush()
        ad = AdCreative(
            platform="meta",
            ad_account_id=acc.id,
            campaign_id=camp.id,
            ad_set_id=adset.id,
            external_id="ad_c1",
            name="AD04_habito-tranquilas",
            status="ACTIVE",
        )
        db.add(ad)
        db.commit()

        # 1. C1 chegando com order_bump.is_order_bump=True e parent sem sufixo C1 (payload real Hotmart v2)
        o_c1 = process_hotmart_event(
            db,
            _payload(
                "HP2156718813C1",
                101,
                "Bússola Astrológica",
                47.0,
                25.90,
                sck="AD04_habito-tranquilas",
                is_ob=True,
                parent_tx="HP2156718813",
            ),
        )
        assert o_c1.is_order_bump is False
        assert o_c1.parent_transaction_id is None
        assert o_c1.attributed_ad_set_id == adset.id

        # 2. C2 chegando sem sck e com parent sem sufixo C1 -> deve ser OB e herdar atribuição do C1
        o_c2 = process_hotmart_event(
            db,
            _payload(
                "HP2156718813C2",
                201,
                "Order Bump 1",
                19.90,
                12.00,
                sck="",
                is_ob=True,
                parent_tx="HP2156718813",
            ),
        )
        assert o_c2.is_order_bump is True
        assert o_c2.attributed_ad_set_id == adset.id

        # 3. Reenvio corrige C1 que estava marcado erroneamente como Order Bump no banco
        o_c1.is_order_bump = True
        db.commit()
        o_c1_re = process_hotmart_event(
            db,
            _payload(
                "HP2156718813C1",
                101,
                "Bússola Astrológica",
                47.0,
                25.90,
                sck="AD04_habito-tranquilas",
                is_ob=True,
                parent_tx="HP2156718813",
            ),
        )
        assert o_c1_re.is_order_bump is False

        # 4. Auto-migração no startup corrige C1 marcado como Order Bump sem precisar reenviar webhook
        o_c1_re.is_order_bump = True
        db.commit()
        run_schema_migrations(test_engine)
        db.expire_all()
        fixed_c1 = db.query(Order).filter(Order.external_transaction_id == "HP2156718813C1").first()
        kept_c2 = db.query(Order).filter(Order.external_transaction_id == "HP2156718813C2").first()
        assert fixed_c1 is not None and fixed_c1.is_order_bump is False
        assert kept_c2 is not None and kept_c2.is_order_bump is True
    finally:
        db.close()


@pytest.mark.regression
def test_hotmart_without_c1_suffix_main_has_parent_equal_to_self_or_empty():
    """Regressão: Hotmart sem sufixo C1/C2 envia is_order_bump=True e parent==tx_id (ou vazio) no produto principal."""
    _reset_db()
    db = TestingSessionLocal()
    try:
        # Produto principal sem sufixo C1, mas Hotmart marca is_order_bump=True com parent==tx_id
        o_main = process_hotmart_event(
            db,
            _payload(
                "HP1354456060",
                101,
                "Bússola Astrológica",
                47.0,
                39.86,
                sck="AD02_o-nada_G1_V1",
                is_ob=True,
                parent_tx="HP1354456060",
            ),
        )
        assert o_main.is_order_bump is False
        assert o_main.parent_transaction_id is None

        # Order Bump sem sufixo C2, com parent apontando para o principal diferente de si
        o_ob = process_hotmart_event(
            db,
            _payload(
                "HP1027804243",
                201,
                "Order Bump",
                27.0,
                21.84,
                sck="AD02_o-nada_G1_V1",
                is_ob=True,
                parent_tx="HP1354456060",
            ),
        )
        assert o_ob.is_order_bump is True
        assert o_ob.parent_transaction_id == "HP1354456060"

        # Auto-migração no startup corrige pedido principal salvo errado sem parent_transaction_id
        o_main.is_order_bump = True
        o_main.parent_transaction_id = None
        db.commit()
        run_schema_migrations(test_engine)
        db.expire_all()
        fixed_main = db.query(Order).filter(Order.external_transaction_id == "HP1354456060").first()
        kept_ob = db.query(Order).filter(Order.external_transaction_id == "HP1027804243").first()
        assert fixed_main is not None and fixed_main.is_order_bump is False
        assert kept_ob is not None and kept_ob.is_order_bump is True
    finally:
        db.close()
