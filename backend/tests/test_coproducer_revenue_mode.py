from fastapi.testclient import TestClient

from app.core.timezone import now_business, today_business
from app.db.migrations import run_schema_migrations, seed_initial_data
from app.db.session import Base
from app.main import app
from app.models import AdAccount, AdCampaign, AdCreative, AdMetricDaily, AdSet
from app.services.hotmart_webhook import process_hotmart_event
from tests.test_utmfy import TestingSessionLocal, _auth_headers, test_engine


def test_coproducer_shares_traffic_toggle_switches_revenue_between_producer_and_marketplace_net():
    """Valida alternância instantânea entre parte PRODUCER (R$ 25,90) e líquido pós-Hotmart (R$ 39,86)."""
    Base.metadata.drop_all(bind=test_engine)
    run_schema_migrations(test_engine)
    today_dt = today_business()
    now_ms = int(now_business().timestamp() * 1000)

    db = TestingSessionLocal()
    try:
        seed_initial_data(db)
        acc = AdAccount(platform="meta", external_id="act_coprod", name="Conta Coprod")
        db.add(acc)
        db.flush()
        camp = AdCampaign(
            platform="meta",
            ad_account_id=acc.id,
            external_id="camp_coprod",
            name="Campanha Coprod",
            status="ACTIVE",
            category="sales",
        )
        db.add(camp)
        db.flush()
        adset = AdSet(
            platform="meta",
            ad_account_id=acc.id,
            campaign_id=camp.id,
            external_id="adset_coprod",
            name="Set Coprod",
            status="ACTIVE",
        )
        db.add(adset)
        db.flush()
        ad = AdCreative(
            platform="meta",
            ad_account_id=acc.id,
            campaign_id=camp.id,
            ad_set_id=adset.id,
            external_id="ad_coprod",
            name="AD_COPROD_01",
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
                spend_cents=1000,
                impressions=500,
                clicks=10,
            )
        )
        db.commit()

        # Payload real Hotmart: R$ 47,00 bruto, R$ 7,14 MARKETPLACE, R$ 25,90 PRODUCER
        process_hotmart_event(
            db,
            {
                "event": "PURCHASE_APPROVED",
                "version": "2.0.0",
                "data": {
                    "buyer": {"name": "Claudia", "email": "claudia@teste.com"},
                    "product": {"id": 8349168, "name": "Bússola Astrológica", "has_co_production": True},
                    "purchase": {
                        "transaction": "HP_COPROD_01",
                        "status": "APPROVED",
                        "price": {"value": 47, "currency_value": "BRL"},
                        "full_price": {"value": 47, "currency_value": "BRL"},
                        "origin": {"sck": "AD_COPROD_01"},
                        "order_bump": {"is_order_bump": False},
                        "order_date": now_ms,
                        "approved_date": now_ms,
                    },
                    "commissions": [
                        {"value": 7.14, "source": "MARKETPLACE", "currency_value": "BRL"},
                        {"value": 25.9, "source": "PRODUCER", "currency_value": "BRL"},
                    ],
                },
            },
        )
    finally:
        db.close()

    client = TestClient(app)
    headers = _auth_headers(client)

    # 1. Padrão (coproducer_shares_traffic = False): usa R$ 25,90 (2590 cents)
    s1 = client.get("/api/dashboard/summary?preset=today", headers=headers).json()
    m1 = client.get("/api/meta/campaigns?preset=today", headers=headers).json()
    assert s1["kpis"]["net_revenue_cents"] == 2590
    assert m1["items"][0]["revenue_cents"] == 2590

    # 2. Ativa coprodutor pagando tráfego: usa R$ 47,00 - R$ 7,14 = R$ 39,86 (3986 cents)
    r_put = client.put(
        "/api/finance/settings",
        headers=headers,
        json={
            "sales_tax_percent": 0,
            "default_gateway_fee_percent": 0,
            "default_product_cost_cents": 0,
            "coproducer_shares_traffic": True,
        },
    )
    assert r_put.status_code == 200
    assert r_put.json()["coproducer_shares_traffic"] is True

    s2 = client.get("/api/dashboard/summary?preset=today", headers=headers).json()
    m2 = client.get("/api/meta/campaigns?preset=today", headers=headers).json()
    assert s2["kpis"]["net_revenue_cents"] == 3986
    assert s2["kpis"]["platform_fees_cents"] == 714
    assert m2["items"][0]["revenue_cents"] == 3986

    # 3. Desativa novamente: volta para R$ 25,90 sem perda de dados
    client.put(
        "/api/finance/settings",
        headers=headers,
        json={
            "sales_tax_percent": 0,
            "default_gateway_fee_percent": 0,
            "default_product_cost_cents": 0,
            "coproducer_shares_traffic": False,
        },
    )
    s3 = client.get("/api/dashboard/summary?preset=today", headers=headers).json()
    assert s3["kpis"]["net_revenue_cents"] == 2590

    # 4. Filtro SQL only_with_sales=true oculta entidades sem vendas
    db2 = TestingSessionLocal()
    try:
        acc_db = db2.query(AdAccount).filter(AdAccount.external_id == "act_coprod").first()
        db2.add(
            AdCampaign(
                platform="meta",
                ad_account_id=acc_db.id,
                external_id="camp_no_sales",
                name="Campanha Sem Vendas",
                status="ACTIVE",
                category="sales",
            )
        )
        db2.commit()
    finally:
        db2.close()

    m_all = client.get("/api/meta/campaigns?preset=today&only_with_sales=false", headers=headers).json()
    m_only = client.get("/api/meta/campaigns?preset=today&only_with_sales=true", headers=headers).json()
    assert m_all["total"] == 2
    assert m_only["total"] == 1
    assert m_only["items"][0]["external_id"] == "camp_coprod"
