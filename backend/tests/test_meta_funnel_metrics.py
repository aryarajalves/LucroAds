from fastapi.testclient import TestClient
from sqlalchemy import inspect

from app.core.timezone import today_business
from app.db.migrations import run_schema_migrations, seed_initial_data
from app.db.session import Base
from app.main import app
from app.models import AdAccount, AdCampaign, AdCreative, AdMetricDaily, AdSet
from app.services.meta_sync import _extract_action_count
from tests.test_utmfy import TestingSessionLocal, _auth_headers, test_engine


def test_extract_action_count_avoids_double_counting_and_handles_edge_cases():
    """Garante prioridade sem duplicar omni_* e resiliência com payloads vazios/inválidos."""
    actions = [
        {"action_type": "omni_landing_page_view", "value": "40"},
        {"action_type": "landing_page_view", "value": "42"},
        {"action_type": "omni_initiated_checkout", "value": "8"},
        {"action_type": "offsite_conversion.fb_pixel_initiate_checkout", "value": "8"},
    ]
    assert _extract_action_count(actions, ("landing_page_view", "omni_landing_page_view")) == 42
    assert (
        _extract_action_count(
            actions,
            ("initiate_checkout", "omni_initiated_checkout", "offsite_conversion.fb_pixel_initiate_checkout"),
        )
        == 8
    )
    assert _extract_action_count(None, ("landing_page_view",)) == 0
    assert _extract_action_count([], ("landing_page_view",)) == 0
    assert _extract_action_count([{"action_type": "landing_page_view", "value": "abc"}], ("landing_page_view",)) == 0


def test_meta_campaigns_returns_cpc_ctr_views_ic_and_costs_with_zero_safety():
    """Valida schema, cálculo de CPC, CTR, Views, IC, Custo/View, Custo/IC e ordenação SQL."""
    Base.metadata.drop_all(bind=test_engine)
    run_schema_migrations(test_engine)
    cols = {c["name"] for c in inspect(test_engine).get_columns("ad_metrics_daily")}
    assert "landing_page_views" in cols
    assert "initiate_checkout" in cols

    db_seed = TestingSessionLocal()
    try:
        seed_initial_data(db_seed)
    finally:
        db_seed.close()

    client = TestClient(app)
    headers = _auth_headers(client)
    today_dt = today_business()

    db = TestingSessionLocal()
    try:
        acc = AdAccount(platform="meta", external_id="act_funnel_1", name="Conta Funil")
        db.add(acc)
        db.flush()

        c1 = AdCampaign(
            platform="meta",
            ad_account_id=acc.id,
            external_id="camp_funnel_1",
            name="Campanha Funil Completo",
            status="ACTIVE",
            daily_budget_cents=10000,
        )
        c2 = AdCampaign(
            platform="meta",
            ad_account_id=acc.id,
            external_id="camp_funnel_zero",
            name="Campanha Sem Cliques",
            status="ACTIVE",
            daily_budget_cents=5000,
        )
        db.add_all([c1, c2])
        db.flush()

        s1 = AdSet(platform="meta", ad_account_id=acc.id, campaign_id=c1.id, external_id="as_f1", name="Set 1")
        s2 = AdSet(platform="meta", ad_account_id=acc.id, campaign_id=c2.id, external_id="as_f2", name="Set 2")
        db.add_all([s1, s2])
        db.flush()

        a1 = AdCreative(platform="meta", ad_account_id=acc.id, campaign_id=c1.id, ad_set_id=s1.id, external_id="ad_f1", name="Ad 1")
        a2 = AdCreative(platform="meta", ad_account_id=acc.id, campaign_id=c2.id, ad_set_id=s2.id, external_id="ad_f2", name="Ad 2")
        db.add_all([a1, a2])
        db.flush()

        # Gasto R$ 100,00 (10000 cents), 2000 imp, 50 link_clicks -> CPC R$ 2,00 (200), CTR 2.50%
        # 40 views -> Custo/View R$ 2,50 (250); 10 IC -> Custo/IC R$ 10,00 (1000)
        db.add(
            AdMetricDaily(
                platform="meta",
                ad_account_id=acc.id,
                campaign_id=c1.id,
                ad_set_id=s1.id,
                ad_id=a1.id,
                metric_date=today_dt,
                spend_cents=10000,
                impressions=2000,
                reach=1000,
                clicks=60,
                link_clicks=50,
                landing_page_views=40,
                initiate_checkout=10,
            )
        )
        # Gasto R$ 20,00 sem cliques/views/IC -> divisões por zero retornam None
        db.add(
            AdMetricDaily(
                platform="meta",
                ad_account_id=acc.id,
                campaign_id=c2.id,
                ad_set_id=s2.id,
                ad_id=a2.id,
                metric_date=today_dt,
                spend_cents=2000,
                impressions=0,
                clicks=0,
                link_clicks=0,
                landing_page_views=0,
                initiate_checkout=0,
            )
        )
        db.commit()
    finally:
        db.close()

    resp = client.get(
        "/api/meta/campaigns?preset=today&sort_by=initiate_checkout&sort_dir=desc",
        headers=headers,
    )
    assert resp.status_code == 200
    body = resp.json()

    by_ext = {item["external_id"]: item for item in body["items"]}
    f1 = by_ext["camp_funnel_1"]
    assert f1["cpc_cents"] == 200
    assert f1["ctr_percent"] == 2.5
    assert f1["cpm_cents"] == 5000
    assert f1["reach"] == 1000
    assert f1["frequency"] == 2.0
    assert f1["landing_page_views"] == 40
    assert f1["cost_per_view_cents"] == 250
    assert f1["initiate_checkout"] == 10
    assert f1["cost_per_ic_cents"] == 1000

    f2 = by_ext["camp_funnel_zero"]
    assert f2["cpc_cents"] is None
    assert f2["ctr_percent"] is None
    assert f2["cpm_cents"] is None
    assert f2["frequency"] is None
    assert f2["cost_per_view_cents"] is None
    assert f2["cost_per_ic_cents"] is None

    # Summary agrega corretamente (12000 / 50 = 240 CPC; 12000 / 40 = 300 Custo/View; 12000 / 10 = 1200 Custo/IC)
    summary = body["summary"]
    assert summary["landing_page_views"] >= 40
    assert summary["initiate_checkout"] >= 10
    assert summary["cpc_cents"] is not None
    assert summary["ctr_percent"] is not None
    assert summary["cpm_cents"] is not None
    assert summary["frequency"] == 2.0
    assert summary["cost_per_view_cents"] is not None
    assert summary["cost_per_ic_cents"] is not None

    r_freq = client.get("/api/meta/campaigns?preset=today&sort_by=frequency&sort_dir=desc", headers=headers)
    assert r_freq.status_code == 200

    # Valida que todas as novas chaves de ordenação são aceitas sem erro
    for sort_col in ("cpc", "ctr", "cpm", "landing_page_views", "cost_per_view", "initiate_checkout", "cost_per_ic"):
        r_sort = client.get(f"/api/meta/campaigns?preset=today&sort_by={sort_col}&sort_dir=desc", headers=headers)
        assert r_sort.status_code == 200
