from fastapi.testclient import TestClient

from app.core.timezone import now_business, today_business
from app.db.migrations import run_schema_migrations, seed_initial_data
from app.db.session import Base
from app.main import app
from app.models import AdAccount, AdCampaign, AdCreative, AdMetricDaily, AdSet, Order, Product
from tests.test_utmfy import TestingSessionLocal, _auth_headers, test_engine


def _reset_db():
    Base.metadata.drop_all(bind=test_engine)
    run_schema_migrations(test_engine)
    db = TestingSessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()


def test_dashboard_summary_origin_filter_all_paid_organic_and_organic_orders_endpoint():
    """Valida filtro Todos/Tráfego Pago/Orgânico no Resumo e paginação real de vendas orgânicas."""
    _reset_db()
    today_dt = today_business()
    now_dt = now_business()

    db = TestingSessionLocal()
    try:
        acc = AdAccount(platform="meta", external_id="act_org_1", name="Conta Org")
        db.add(acc)
        db.flush()
        camp = AdCampaign(
            platform="meta",
            ad_account_id=acc.id,
            external_id="camp_org_1",
            name="Campanha Vendas",
            status="ACTIVE",
            category="sales",
        )
        db.add(camp)
        db.flush()
        adset = AdSet(
            platform="meta",
            ad_account_id=acc.id,
            campaign_id=camp.id,
            external_id="adset_org_1",
            name="Conjunto Vendas",
            status="ACTIVE",
        )
        db.add(adset)
        db.flush()
        ad = AdCreative(
            platform="meta",
            ad_account_id=acc.id,
            campaign_id=camp.id,
            ad_set_id=adset.id,
            external_id="ad_org_1",
            name="Anuncio Vendas",
            status="ACTIVE",
        )
        db.add(ad)
        db.flush()

        prod_main = Product(platform="hotmart", external_id="p_main", name="Bússola Astrológica")
        prod_ob = Product(platform="hotmart", external_id="p_ob", name="Guia Astral OB")
        db.add_all([prod_main, prod_ob])
        db.flush()

        # Gasto Meta: R$ 50,00 (5000 cents)
        db.add(
            AdMetricDaily(
                platform="meta",
                ad_account_id=acc.id,
                campaign_id=camp.id,
                ad_set_id=adset.id,
                ad_id=ad.id,
                metric_date=today_dt,
                spend_cents=5000,
                impressions=1000,
                clicks=40,
            )
        )

        # 1 venda PAGA: R$ 100,00 líquidos
        db.add(
            Order(
                platform="hotmart",
                external_transaction_id="HP_PAID_1",
                product_id=prod_main.id,
                product_name=prod_main.name,
                buyer_name="Cliente Pago",
                status="approved",
                gross_amount_cents=12000,
                net_amount_cents=10000,
                platform_fee_cents=2000,
                is_order_bump=False,
                attributed_account_id=acc.id,
                attributed_campaign_id=camp.id,
                order_date=today_dt,
                ordered_at=now_dt,
            )
        )

        # 1 venda ORGÂNICA principal (bio-instagram): R$ 40,00 líquidos
        db.add(
            Order(
                platform="hotmart",
                external_transaction_id="HP_ORG_1C1",
                product_id=prod_main.id,
                product_name=prod_main.name,
                buyer_name="Maria Bio",
                status="approved",
                gross_amount_cents=4700,
                net_amount_cents=4000,
                platform_fee_cents=700,
                is_order_bump=False,
                sck="bio-instagram",
                order_date=today_dt,
                ordered_at=now_dt,
            )
        )

        # 1 Order Bump ORGÂNICO (bio-instagram): R$ 15,00 líquidos
        db.add(
            Order(
                platform="hotmart",
                external_transaction_id="HP_ORG_1C2",
                product_id=prod_ob.id,
                product_name=prod_ob.name,
                buyer_name="Maria Bio",
                status="approved",
                gross_amount_cents=1990,
                net_amount_cents=1500,
                platform_fee_cents=490,
                is_order_bump=True,
                sck="bio-instagram",
                order_date=today_dt,
                ordered_at=now_dt,
            )
        )

        # 1 venda ORGÂNICA sem UTM nenhuma (Direto / Sem UTM): R$ 45,00 líquidos
        db.add(
            Order(
                platform="hotmart",
                external_transaction_id="HP_ORG_DIRECT",
                product_id=prod_main.id,
                product_name=prod_main.name,
                buyer_name="João Direto",
                status="approved",
                gross_amount_cents=4700,
                net_amount_cents=4500,
                platform_fee_cents=200,
                is_order_bump=False,
                order_date=today_dt,
                ordered_at=now_dt,
            )
        )
        db.commit()
    finally:
        db.close()

    client = TestClient(app)
    headers = _auth_headers(client)

    # 1. origin_type=all -> Faturamento Total = 100 + 40 + 15 + 45 = R$ 200,00; Gasto = R$ 50,00; ROAS = 4.00x
    r_all = client.get("/api/dashboard/summary?preset=today&origin_type=all", headers=headers)
    assert r_all.status_code == 200
    d_all = r_all.json()
    assert d_all["kpis"]["net_revenue_cents"] == 20000
    assert d_all["kpis"]["ad_spend_cents"] == 5000
    assert d_all["kpis"]["roas"] == 4.0
    assert d_all["organic_summary"]["main_sales_count"] == 2
    assert d_all["organic_summary"]["order_bump_count"] == 1
    assert d_all["organic_summary"]["net_revenue_cents"] == 10000
    assert d_all["organic_summary"]["share_of_total_percent"] == 50.0

    # 2. origin_type=paid -> Faturamento Pago = R$ 100,00; Gasto = R$ 50,00; ROAS = 2.00x
    r_paid = client.get("/api/dashboard/summary?preset=today&origin_type=paid", headers=headers)
    assert r_paid.status_code == 200
    d_paid = r_paid.json()
    assert d_paid["kpis"]["net_revenue_cents"] == 10000
    assert d_paid["kpis"]["ad_spend_cents"] == 5000
    assert d_paid["kpis"]["roas"] == 2.0

    # 3. origin_type=organic -> Faturamento Orgânico = R$ 100,00; Gasto = R$ 0,00; ROAS = None
    r_org = client.get("/api/dashboard/summary?preset=today&origin_type=organic", headers=headers)
    assert r_org.status_code == 200
    d_org = r_org.json()
    assert d_org["kpis"]["net_revenue_cents"] == 10000
    assert d_org["kpis"]["ad_spend_cents"] == 0
    assert d_org["kpis"]["roas"] is None
    assert d_org["kpis"]["profit_cents"] == 10000

    # 4. Endpoint /api/dashboard/organic-orders: paginação real + quebra por origem + busca SQL
    r_list = client.get("/api/dashboard/organic-orders?preset=today&page=1&limit=2", headers=headers)
    assert r_list.status_code == 200
    body = r_list.json()
    assert body["total"] == 3
    assert body["total_pages"] == 2
    assert len(body["items"]) == 2
    assert body["summary"]["main_sales_count"] == 2
    assert body["summary"]["order_bump_count"] == 1
    assert body["summary"]["net_revenue_cents"] == 10000
    sources = {s["source_label"]: s for s in body["by_source"]}
    assert sources["bio-instagram"]["net_revenue_cents"] == 5500
    assert sources["Direto / Sem UTM"]["net_revenue_cents"] == 4500

    # 5. Filtro search no banco
    r_search = client.get(
        "/api/dashboard/organic-orders?preset=today&search=bio-instagram",
        headers=headers,
    )
    assert r_search.status_code == 200
    assert r_search.json()["total"] == 2

    # 6. Período sem vendas orgânicas (ontem) retorna lista vazia segura
    r_empty = client.get("/api/dashboard/organic-orders?preset=yesterday", headers=headers)
    assert r_empty.status_code == 200
    assert r_empty.json()["total"] == 0
    assert r_empty.json()["items"] == []

    # 7. Filtro de data personalizada (preset=custom) inclusive com datas invertidas
    today_iso = today_dt.isoformat()
    r_custom = client.get(
        f"/api/dashboard/summary?preset=custom&start_date={today_iso}&end_date=2020-01-01",
        headers=headers,
    )
    assert r_custom.status_code == 200
    assert r_custom.json()["period"]["start_date"] == "2020-01-01"
    assert r_custom.json()["period"]["end_date"] == today_iso
    assert r_custom.json()["kpis"]["net_revenue_cents"] == 20000

    r_custom_org = client.get(
        f"/api/dashboard/organic-orders?preset=custom&start_date={today_iso}&end_date={today_iso}",
        headers=headers,
    )
    assert r_custom_org.status_code == 200
    assert r_custom_org.json()["total"] == 3

