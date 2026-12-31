import asyncio

import httpx
from fastapi.testclient import TestClient

from app.core.security import create_access_token, hash_password
from app.core.timezone import now_business, today_business
from app.db.migrations import run_schema_migrations, seed_initial_data
from app.db.session import Base
from app.main import app
from app.models import (
    AdAccount,
    AdAutomationRule,
    AdCampaign,
    AdCreative,
    AdMetricDaily,
    AdSet,
    Order,
    Product,
    User,
)
from app.services.automation_rules import evaluate_rule
from tests.test_utmfy import TestingSessionLocal, _auth_headers, test_engine


def _reset_db():
    Base.metadata.drop_all(bind=test_engine)
    run_schema_migrations(test_engine)
    db = TestingSessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()


class _FakeMetaService:
    def __init__(self, fail_entity_id: int | None = None):
        self.paused_ids: list[int] = []
        self.fail_entity_id = fail_entity_id

    async def update_entity(self, db, level: str, entity_id: int, status: str | None = None, **_kwargs):
        if self.fail_entity_id == entity_id:
            raise RuntimeError("Falha simulada na Meta API")
        self.paused_ids.append(entity_id)
        return {"id": entity_id, "status": status}


def test_automation_rules_crud_ssrf_dry_run_pause_cooldown_and_partial_failure():
    """Valida CRUD, bloqueio SSRF, permissão user=403, dry-run, pausa+webhook, cooldown e falha parcial."""
    _reset_db()
    today_dt = today_business()
    now_dt = now_business()

    db = TestingSessionLocal()
    try:
        normal_user = User(
            name="Comum Auto",
            email="comum_auto@teste.com",
            password_hash=hash_password("SenhaForte123!"),
            role="user",
            permissions={"configuracoes": True},
            is_active=True,
        )
        db.add(normal_user)
        db.flush()

        acc = AdAccount(platform="meta", external_id="act_auto_1", name="Conta Auto")
        db.add(acc)
        db.flush()
        camp = AdCampaign(
            platform="meta",
            ad_account_id=acc.id,
            external_id="camp_auto_1",
            name="Camp Vendas",
            status="ACTIVE",
            category="sales",
        )
        db.add(camp)
        db.flush()
        # Conjunto 1: gastou R$ 55,00 com 0 vendas -> deve disparar Stop-Loss
        s1 = AdSet(
            platform="meta",
            ad_account_id=acc.id,
            campaign_id=camp.id,
            external_id="adset_loss_1",
            name="CJ10_sem_vendas",
            status="ACTIVE",
        )
        # Conjunto 2: gastou R$ 50,00 com 0 vendas -> testará falha parcial isolada
        s2 = AdSet(
            platform="meta",
            ad_account_id=acc.id,
            campaign_id=camp.id,
            external_id="adset_loss_2",
            name="CJ06_sem_vendas",
            status="ACTIVE",
        )
        # Conjunto 3: gastou R$ 50,00 com 2 vendas (R$ 150,00) -> ROAS 3.0x (não dispara Stop-Loss)
        s3 = AdSet(
            platform="meta",
            ad_account_id=acc.id,
            campaign_id=camp.id,
            external_id="adset_win_3",
            name="CJ04_campeao",
            status="ACTIVE",
        )
        db.add_all([s1, s2, s3])
        db.flush()

        a1 = AdCreative(platform="meta", ad_account_id=acc.id, campaign_id=camp.id, ad_set_id=s1.id, external_id="a1", name="A1", status="ACTIVE")
        a2 = AdCreative(platform="meta", ad_account_id=acc.id, campaign_id=camp.id, ad_set_id=s2.id, external_id="a2", name="A2", status="ACTIVE")
        a3 = AdCreative(platform="meta", ad_account_id=acc.id, campaign_id=camp.id, ad_set_id=s3.id, external_id="a3", name="A3", status="ACTIVE")
        db.add_all([a1, a2, a3])
        db.flush()

        prod = Product(platform="hotmart", external_id="p_auto", name="Produto Principal")
        db.add(prod)
        db.flush()

        db.add_all([
            AdMetricDaily(platform="meta", ad_account_id=acc.id, campaign_id=camp.id, ad_set_id=s1.id, ad_id=a1.id, metric_date=today_dt, spend_cents=5500, impressions=1000, clicks=20),
            AdMetricDaily(platform="meta", ad_account_id=acc.id, campaign_id=camp.id, ad_set_id=s2.id, ad_id=a2.id, metric_date=today_dt, spend_cents=5000, impressions=900, clicks=15),
            AdMetricDaily(platform="meta", ad_account_id=acc.id, campaign_id=camp.id, ad_set_id=s3.id, ad_id=a3.id, metric_date=today_dt, spend_cents=5000, impressions=1200, clicks=30),
            Order(
                platform="hotmart",
                external_transaction_id="HP_AUTO_WIN_1",
                product_id=prod.id,
                product_name=prod.name,
                status="approved",
                gross_amount_cents=15000,
                net_amount_cents=15000,
                platform_fee_cents=0,
                is_order_bump=False,
                attributed_account_id=acc.id,
                attributed_campaign_id=camp.id,
                attributed_ad_set_id=s3.id,
                attributed_ad_id=a3.id,
                order_date=today_dt,
                ordered_at=now_dt,
            ),
        ])
        db.commit()
        s1_id, s2_id = s1.id, s2.id
        user_headers = {
            "Authorization": f"Bearer {create_access_token(str(normal_user.id), normal_user.role)}"
        }
    finally:
        db.close()

    client = TestClient(app)
    admin_headers = _auth_headers(client)

    # 1. Usuário normal bloqueado (403)
    assert client.get("/api/automations/rules", headers=user_headers).status_code == 403

    # 2. Proteção SSRF bloqueia webhook local (400)
    r_ssrf = client.post(
        "/api/automations/rules",
        headers=admin_headers,
        json={
            "name": "Regra SSRF",
            "scope": "adset",
            "date_window": "today",
            "condition_type": "spend_no_sales",
            "threshold_spend_cents": 4000,
            "action_type": "notify_only",
            "webhook_url": "http://127.0.0.1:8000/interno",
        },
    )
    assert r_ssrf.status_code == 400

    # 3. Cria regra Stop-Loss válida (R$ 40,00 sem vendas -> Pausar + Avisar)
    r_create = client.post(
        "/api/automations/rules",
        headers=admin_headers,
        json={
            "name": "Stop-Loss R$ 40",
            "scope": "adset",
            "date_window": "today",
            "condition_type": "spend_no_sales",
            "threshold_spend_cents": 4000,
            "action_type": "pause_and_notify",
            "webhook_url": "https://hooks.exemplo-teste.com/alerta",
            "cooldown_minutes": 180,
        },
    )
    assert r_create.status_code == 201
    rule_id = r_create.json()["item"]["id"]

    # 4. Dry-run (simulação) identifica exatamente s1 e s2, sem pausar nem criar log
    r_sim = client.post(f"/api/automations/rules/{rule_id}/simulate", headers=admin_headers)
    assert r_sim.status_code == 200
    sim = r_sim.json()
    assert sim["dry_run"] is True
    assert sim["matched_count"] == 2
    assert {m["entity_id"] for m in sim["matches"]} == {s1_id, s2_id}
    assert client.get("/api/automations/logs", headers=admin_headers).json()["total"] == 0

    # 5. Execução real com falha parcial em s2: s1 pausa e envia webhook; s2 registra erro sem derrubar o lote
    webhook_calls: list[dict] = []

    def _webhook_handler(request: httpx.Request) -> httpx.Response:
        webhook_calls.append(request.read().decode("utf-8"))
        return httpx.Response(200, json={"ok": True})

    fake_meta = _FakeMetaService(fail_entity_id=s2_id)
    db = TestingSessionLocal()
    try:
        rule_obj = db.query(AdAutomationRule).filter(AdAutomationRule.id == rule_id).first()
        assert rule_obj is not None

        async def _run_eval():
            async with httpx.AsyncClient(transport=httpx.MockTransport(_webhook_handler)) as hc:
                return await evaluate_rule(
                    db=db,
                    rule=rule_obj,
                    dry_run=False,
                    meta_service=fake_meta,  # type: ignore[arg-type]
                    http_client=hc,
                )

        res1 = asyncio.run(_run_eval())
        assert res1["executed_count"] == 1
        assert res1["errors_count"] == 1
        assert fake_meta.paused_ids == [s1_id]
        assert len(webhook_calls) == 1

        # 6. Segunda execução imediata respeita cooldown em s1 (não dispara de novo!)
        fake_meta.fail_entity_id = None
        res2 = asyncio.run(_run_eval())
        assert res2["skipped_cooldown"] == 1
        assert res2["executed_count"] == 1  # s2 que tinha falhado agora executa!
        assert fake_meta.paused_ids == [s1_id, s2_id]
    finally:
        db.close()

    # 7. Logs paginados, toggle e exclusão
    r_logs = client.get(f"/api/automations/logs?rule_id={rule_id}", headers=admin_headers)
    assert r_logs.status_code == 200
    assert r_logs.json()["total"] == 3

    r_toggle = client.patch(f"/api/automations/rules/{rule_id}/toggle", headers=admin_headers)
    assert r_toggle.status_code == 200
    assert r_toggle.json()["item"]["is_active"] is False

    r_del = client.delete(f"/api/automations/rules/{rule_id}", headers=admin_headers)
    assert r_del.status_code == 204


def test_meta_table_returns_rule_alerts_highlight():
    """Tabela Meta Ads retorna rule_alerts nos conjuntos atingidos por regras ativas."""
    _reset_db()
    today_dt = today_business()
    now_dt = now_business()

    db = TestingSessionLocal()
    try:
        acc = AdAccount(platform="meta", external_id="act_hl_1", name="Conta Destaque")
        db.add(acc)
        db.flush()
        camp = AdCampaign(
            platform="meta",
            ad_account_id=acc.id,
            external_id="camp_hl_1",
            name="Camp Destaque",
            status="ACTIVE",
            category="sales",
        )
        db.add(camp)
        db.flush()
        s_stop = AdSet(
            platform="meta",
            ad_account_id=acc.id,
            campaign_id=camp.id,
            external_id="adset_hl_stop",
            name="CJ10_sem_vendas",
            status="ACTIVE",
        )
        s_scale = AdSet(
            platform="meta",
            ad_account_id=acc.id,
            campaign_id=camp.id,
            external_id="adset_hl_scale",
            name="CJ04_campeao",
            status="ACTIVE",
        )
        s_ok = AdSet(
            platform="meta",
            ad_account_id=acc.id,
            campaign_id=camp.id,
            external_id="adset_hl_ok",
            name="CJ02_normal",
            status="ACTIVE",
        )
        db.add_all([s_stop, s_scale, s_ok])
        db.flush()

        a_stop = AdCreative(platform="meta", ad_account_id=acc.id, campaign_id=camp.id, ad_set_id=s_stop.id, external_id="ah1", name="AH1", status="ACTIVE")
        a_scale = AdCreative(platform="meta", ad_account_id=acc.id, campaign_id=camp.id, ad_set_id=s_scale.id, external_id="ah2", name="AH2", status="ACTIVE")
        a_ok = AdCreative(platform="meta", ad_account_id=acc.id, campaign_id=camp.id, ad_set_id=s_ok.id, external_id="ah3", name="AH3", status="ACTIVE")
        db.add_all([a_stop, a_scale, a_ok])
        db.flush()

        prod = Product(platform="hotmart", external_id="p_hl", name="Produto Destaque")
        db.add(prod)
        db.flush()

        db.add_all([
            AdMetricDaily(metric_date=today_dt, ad_account_id=acc.id, campaign_id=camp.id, ad_set_id=s_stop.id, ad_id=a_stop.id, spend_cents=6000, impressions=1000, clicks=20),
            AdMetricDaily(metric_date=today_dt, ad_account_id=acc.id, campaign_id=camp.id, ad_set_id=s_scale.id, ad_id=a_scale.id, spend_cents=5000, impressions=1000, clicks=30),
            AdMetricDaily(metric_date=today_dt, ad_account_id=acc.id, campaign_id=camp.id, ad_set_id=s_ok.id, ad_id=a_ok.id, spend_cents=2000, impressions=500, clicks=10),
        ])
        for idx in range(3):
            db.add(
                Order(
                    platform="hotmart",
                    external_transaction_id=f"HP_HL_SCALE_{idx}",
                    product_id=prod.id,
                    status="approved",
                    is_order_bump=False,
                    gross_amount_cents=5500,
                    net_amount_cents=5000,
                    order_date=today_dt,
                    ordered_at=now_dt,
                    attributed_account_id=acc.id,
                    attributed_campaign_id=camp.id,
                    attributed_ad_set_id=s_scale.id,
                    attributed_ad_id=a_scale.id,
                )
            )
        db.commit()
        s_stop_id, s_scale_id, s_ok_id = s_stop.id, s_scale.id, s_ok.id
    finally:
        db.close()

    client = TestClient(app)
    admin_headers = _auth_headers(client)

    r1 = client.post(
        "/api/automations/rules",
        headers=admin_headers,
        json={
            "name": "Stop-Loss R$50",
            "scope": "adset",
            "date_window": "last_3d",
            "condition_type": "spend_no_sales",
            "threshold_spend_cents": 5000,
            "action_type": "notify_only",
            "cooldown_minutes": 180,
        },
    )
    assert r1.status_code == 201
    r2 = client.post(
        "/api/automations/rules",
        headers=admin_headers,
        json={
            "name": "Alerta de Escala: ROAS >= 2.5x",
            "scope": "adset",
            "date_window": "last_3d",
            "condition_type": "roas_above",
            "threshold_roas": 2.5,
            "min_sales_count": 3,
            "action_type": "notify_only",
            "cooldown_minutes": 180,
        },
    )
    assert r2.status_code == 201

    resp = client.get("/api/meta/adsets?preset=today&limit=20", headers=admin_headers)
    assert resp.status_code == 200
    items_by_id = {it["id"]: it for it in resp.json()["items"]}

    assert len(items_by_id[s_stop_id]["rule_alerts"]) == 1
    assert items_by_id[s_stop_id]["rule_alerts"][0]["condition_type"] == "spend_no_sales"
    assert items_by_id[s_stop_id]["rule_alerts"][0]["rule_name"] == "Stop-Loss R$50"

    assert len(items_by_id[s_scale_id]["rule_alerts"]) == 1
    assert items_by_id[s_scale_id]["rule_alerts"][0]["condition_type"] == "roas_above"
    assert items_by_id[s_scale_id]["rule_alerts"][0]["rule_name"] == "Alerta de Escala: ROAS >= 2.5x"

    assert items_by_id[s_ok_id]["rule_alerts"] == []
