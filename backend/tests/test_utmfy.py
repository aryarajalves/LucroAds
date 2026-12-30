import asyncio
import os
from datetime import date

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect
from sqlalchemy.orm import sessionmaker

# Configura banco SQLite descartável antes de importar app
os.environ["DATABASE_URL"] = "sqlite:///./test_utmfy_suite.db"
os.environ["HOTMART_HOTTOK"] = "test_hottok_secret_123"
os.environ["ZAPJORDS_WEBHOOK_SECRET"] = "test_zapjords_secret_456"
os.environ["META_ACCESS_TOKEN"] = "fake_meta_token_for_tests"
os.environ["META_AD_ACCOUNT_IDS"] = "act_fail_1,act_ok_2"

from app.core.config import get_settings  # noqa: E402
from app.core.timezone import today_business  # noqa: E402
from app.db.migrations import run_schema_migrations, seed_initial_data  # noqa: E402
from app.db.session import Base, get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models import (  # noqa: E402
    AdAccount,
    AdCampaign,
    AdCreative,
    AdMetricDaily,
    AdSet,
    Order,
    User,
)
from app.services.meta_sync import MetaAdsSyncService  # noqa: E402

TEST_DB_URL = "sqlite:///./test_utmfy_suite.db"
test_engine = create_engine(TEST_DB_URL, connect_args={"check_same_thread": False})
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


app.dependency_overrides[get_db] = override_get_db


@pytest.fixture(autouse=True)
def reset_database():
    os.environ["DATABASE_URL"] = "sqlite:///./test_utmfy_suite.db"
    os.environ["ZAPJORDS_WEBHOOK_SECRET"] = "test_zapjords_secret_456"
    os.environ["META_ACCESS_TOKEN"] = "fake_meta_token_for_tests"
    os.environ["META_AD_ACCOUNT_IDS"] = "act_fail_1,act_ok_2"
    get_settings.cache_clear()
    app.dependency_overrides[get_db] = override_get_db
    Base.metadata.drop_all(bind=test_engine)
    run_schema_migrations(test_engine)
    db = TestingSessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()
    yield
    Base.metadata.drop_all(bind=test_engine)


def _auth_headers(client: TestClient) -> dict:
    resp = client.post(
        "/api/auth/login",
        json={"email": "admin@utmfy.local", "password": "Admin@123456"},
    )
    assert resp.status_code == 200
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_schema_migrations_idempotent():
    """Garante que auto-migração roda repetidas vezes sem erro e cria todas as tabelas."""
    run_schema_migrations(test_engine)
    inspector = inspect(test_engine)
    tables = set(inspector.get_table_names())
    expected = {
        "users",
        "integration_configs",
        "ad_accounts",
        "ad_campaigns",
        "ad_sets",
        "ad_creatives",
        "ad_metrics_daily",
        "products",
        "orders",
        "finance_settings",
        "expenses",
        "infra_alert_settings",
        "infra_metric_peaks",
        "backup_settings",
        "backup_records",
        "system_health_audits",
    }
    assert expected.issubset(tables)


def test_argon2id_hash_and_login():
    """Verifica hash Argon2id obrigatório, login válido e rejeição de senha incorreta."""
    db = TestingSessionLocal()
    try:
        admin = db.query(User).filter(User.email == "admin@utmfy.local").first()
        assert admin is not None
        assert admin.password_hash.startswith("$argon2id$")
        assert admin.role == "super_admin"
    finally:
        db.close()

    client = TestClient(app)
    ok_resp = client.post(
        "/api/auth/login",
        json={"email": "admin@utmfy.local", "password": "Admin@123456"},
    )
    assert ok_resp.status_code == 200
    assert ok_resp.json()["user"]["role"] == "super_admin"

    bad_resp = client.post(
        "/api/auth/login",
        json={"email": "admin@utmfy.local", "password": "SenhaErrada!"},
    )
    assert bad_resp.status_code == 401


def test_zapjords_webhook_duplicate_and_out_of_order_events():
    """Cenário de risco: evento duplicado não cria 2 vendas; pending atrasado não regride approved."""
    db = TestingSessionLocal()
    try:
        acc = AdAccount(platform="meta", external_id="act_100", name="Conta Teste")
        db.add(acc)
        db.flush()
        camp = AdCampaign(
            platform="meta", ad_account_id=acc.id, external_id="999001", name="Campanha Escala"
        )
        db.add(camp)
        db.flush()
        adset = AdSet(
            platform="meta",
            ad_account_id=acc.id,
            campaign_id=camp.id,
            external_id="999002",
            name="Conjunto 01",
        )
        db.add(adset)
        db.flush()
        ad = AdCreative(
            platform="meta",
            ad_account_id=acc.id,
            campaign_id=camp.id,
            ad_set_id=adset.id,
            external_id="999003",
            name="Criativo Video 01",
        )
        db.add(ad)
        db.commit()
    finally:
        db.close()

    client = TestClient(app)
    base_payload = {
        "event": "PURCHASE_APPROVED",
        "data": {
            "product": {"id": 555, "name": "Curso Principal"},
            "buyer": {"name": "Maria", "email": "maria@example.com"},
            "purchase": {
                "transaction": "HP999888777",
                "price": {"value": 197.0, "currency_value": "BRL"},
                "origin": {
                    "utm_source": "FB",
                    "utm_campaign": "Campanha Escala|999001",
                    "utm_medium": "Conjunto 01|999002",
                    "utm_content": "Criativo Video 01|999003",
                },
            },
            "commissions": [{"source": "PRODUCER", "value": 177.30}],
        },
    }

    headers_zj = {"X-ZAPJORDS-SECRET": "test_zapjords_secret_456"}

    # 1. Aprovada
    r1 = client.post(
        "/api/webhooks/zapjords",
        headers=headers_zj,
        json={"platform": "hotmart", "payload": base_payload},
    )
    assert r1.status_code == 200
    assert r1.json()["processed"] == 1

    # 2. Duplicada (mesma transação)
    r2 = client.post(
        "/api/webhooks/zapjords",
        headers=headers_zj,
        json={"platform": "hotmart", "payload": base_payload},
    )
    assert r2.status_code == 200

    # 3. Boleto atrasado chegando fora de ordem -> NÃO pode regredir para pending
    delayed_pending = dict(base_payload)
    delayed_pending["event"] = "PURCHASE_BILLET_PRINTED"
    r3 = client.post(
        "/api/webhooks/zapjords",
        headers=headers_zj,
        json={"platform": "hotmart", "payload": delayed_pending},
    )
    assert r3.status_code == 200

    # 4. Reembolso -> deve transicionar para refunded
    refund_payload = dict(base_payload)
    refund_payload["event"] = "PURCHASE_REFUNDED"
    r4 = client.post(
        "/api/webhooks/zapjords",
        headers=headers_zj,
        json={"platform": "hotmart", "payload": refund_payload},
    )
    assert r4.status_code == 200

    db = TestingSessionLocal()
    try:
        orders = db.query(Order).filter(Order.external_transaction_id == "HP999888777").all()
        assert len(orders) == 1
        assert orders[0].status == "refunded"
        assert orders[0].attributed_ad_id is not None
        assert orders[0].net_amount_cents == 17730
        assert orders[0].platform_fee_cents == 1970
    finally:
        db.close()


def test_meta_sync_partial_failure_isolation():
    """Cenário de risco: falha em 1 conta de anúncio não derruba a sincronização da outra."""
    today_iso = today_business().isoformat()

    def mock_handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if "act_fail_1" in path:
            return httpx.Response(500, json={"error": {"message": "Erro temporário na conta 1"}})
        if path.endswith("/act_ok_2"):
            return httpx.Response(
                200,
                json={
                    "id": "act_ok_2",
                    "name": "Conta Saudável",
                    "currency": "BRL",
                    "account_status": 1,
                    "timezone_name": "America/Sao_Paulo",
                },
            )
        if path.endswith("/act_ok_2/campaigns"):
            return httpx.Response(
                200,
                json={
                    "data": [
                        {
                            "id": "camp_1",
                            "name": "Campanha Vendas",
                            "status": "ACTIVE",
                            "daily_budget": "10000",
                        }
                    ]
                },
            )
        if path.endswith("/act_ok_2/adsets"):
            return httpx.Response(
                200,
                json={
                    "data": [
                        {
                            "id": "adset_1",
                            "name": "Conjunto Aberto",
                            "campaign_id": "camp_1",
                            "status": "ACTIVE",
                            "daily_budget": "10000",
                        }
                    ]
                },
            )
        if path.endswith("/act_ok_2/ads"):
            return httpx.Response(
                200,
                json={
                    "data": [
                        {
                            "id": "ad_1",
                            "name": "AD 01",
                            "campaign_id": "camp_1",
                            "adset_id": "adset_1",
                            "status": "ACTIVE",
                        }
                    ]
                },
            )
        if path.endswith("/act_ok_2/insights"):
            return httpx.Response(
                200,
                json={
                    "data": [
                        {
                            "ad_id": "ad_1",
                            "adset_id": "adset_1",
                            "campaign_id": "camp_1",
                            "spend": "45.50",
                            "impressions": "1200",
                            "reach": "900",
                            "clicks": "50",
                            "inline_link_clicks": "30",
                            "date_start": today_iso,
                        }
                    ]
                },
            )
        return httpx.Response(404, json={"error": {"message": "Not found"}})

    async def _run():
        transport = httpx.MockTransport(mock_handler)
        async with httpx.AsyncClient(transport=transport) as mock_client:
            db = TestingSessionLocal()
            try:
                service = MetaAdsSyncService(client=mock_client)
                return await service.sync_all(db=db, days_back=1)
            finally:
                db.close()

    summary = asyncio.run(_run())
    assert summary["synced_accounts"] == 1
    assert summary["synced_campaigns"] == 1
    assert summary["synced_ads"] == 1
    assert summary["synced_metrics"] == 1
    assert len(summary["errors"]) == 1


def test_dashboard_summary_kpis_and_meta_pagination():
    """Cenário de risco: lista vazia (ROAS=None) + lote com sobra (11 campanhas em páginas de 10)."""
    client = TestClient(app)
    headers = _auth_headers(client)

    # 1. Lista vazia -> KPIs zerados e ROAS None
    empty_res = client.get("/api/dashboard/summary?preset=today", headers=headers)
    assert empty_res.status_code == 200
    assert empty_res.json()["kpis"]["roas"] is None
    assert empty_res.json()["kpis"]["profit_cents"] == 0

    # 2. Popula 11 campanhas, gastos e despesa
    today_dt = today_business()
    db = TestingSessionLocal()
    try:
        acc = AdAccount(platform="meta", external_id="act_pag", name="Conta Paginação")
        db.add(acc)
        db.flush()
        for i in range(1, 12):
            c = AdCampaign(
                platform="meta",
                ad_account_id=acc.id,
                external_id=f"c_{i}",
                name=f"Campanha {i:02d}",
                status="ACTIVE",
                daily_budget_cents=5000,
            )
            db.add(c)
            db.flush()
            if i == 1:
                s = AdSet(
                    platform="meta",
                    ad_account_id=acc.id,
                    campaign_id=c.id,
                    external_id="s_1",
                    name="Set 1",
                )
                db.add(s)
                db.flush()
                ad = AdCreative(
                    platform="meta",
                    ad_account_id=acc.id,
                    campaign_id=c.id,
                    ad_set_id=s.id,
                    external_id="a_1",
                    name="Ad 1",
                )
                db.add(ad)
                db.flush()
                db.add(
                    AdMetricDaily(
                        platform="meta",
                        ad_account_id=acc.id,
                        campaign_id=c.id,
                        ad_set_id=s.id,
                        ad_id=ad.id,
                        metric_date=today_dt,
                        spend_cents=10000,
                    )
                )
                db.add(
                    Order(
                        platform="hotmart",
                        external_transaction_id="TX_KPI_1",
                        product_name="Produto A",
                        status="approved",
                        gross_amount_cents=30000,
                        net_amount_cents=27000,
                        platform_fee_cents=3000,
                        attributed_account_id=acc.id,
                        attributed_campaign_id=c.id,
                        attributed_ad_set_id=s.id,
                        attributed_ad_id=ad.id,
                        order_date=today_dt,
                    )
                )
        db.commit()
    finally:
        db.close()

    # Cria despesa adicional de R$ 20,00
    exp_resp = client.post(
        "/api/expenses",
        headers=headers,
        json={
            "description": "Ferramenta Teste",
            "category": "SaaS",
            "amount_cents": 2000,
            "expense_date": today_dt.isoformat(),
        },
    )
    assert exp_resp.status_code == 201
    exp_id = exp_resp.json()["id"]

    # Valida KPIs: Faturamento Líquido 27000, Gasto 10000, Despesa 2000 -> Lucro 15000, ROAS 2.7
    kpi_resp = client.get("/api/dashboard/summary?preset=today", headers=headers)
    assert kpi_resp.status_code == 200
    kpis = kpi_resp.json()["kpis"]
    assert kpis["net_revenue_cents"] == 27000
    assert kpis["ad_spend_cents"] == 10000
    assert kpis["additional_expenses_cents"] == 2000
    assert kpis["profit_cents"] == 15000
    assert kpis["roas"] == 2.7

    # Valida paginação real: 11 campanhas em páginas de 10 -> p1=10, p2=1
    p1 = client.get("/api/meta/campaigns?preset=today&page=1&limit=10", headers=headers)
    p2 = client.get("/api/meta/campaigns?preset=today&page=2&limit=10", headers=headers)
    assert p1.status_code == 200 and p2.status_code == 200
    assert p1.json()["total"] == 11
    assert p1.json()["total_pages"] == 2
    assert len(p1.json()["items"]) == 10
    assert len(p2.json()["items"]) == 1

    # Exclui despesa
    del_resp = client.delete(f"/api/expenses/{exp_id}", headers=headers)
    assert del_resp.status_code == 204


def test_zapjords_webhook_rejects_invalid_secret():
    client = TestClient(app)
    resp = client.post(
        "/api/webhooks/zapjords",
        headers={"X-ZAPJORDS-SECRET": "segredo_errado"},
        json={"platform": "hotmart", "payload": {}},
    )
    assert resp.status_code == 401


def test_zapjords_webhook_batch_with_partial_failure():
    """Cenário de risco: lote do ZapJords com 1 item inválido não derruba os demais válidos."""
    client = TestClient(app)
    batch_payload = {
        "events": [
            {
                "platform": "hotmart",
                "payload": {
                    "event": "PURCHASE_APPROVED",
                    "data": {
                        "product": {"id": 10, "name": "Produto ZapJords 1"},
                        "purchase": {
                            "transaction": "ZJ_TX_01",
                            "price": {"value": 97.0, "currency_value": "BRL"},
                            "origin": {"utm_source": "FB", "utm_campaign": "Camp ZJ"},
                        },
                    },
                },
            },
            {
                "platform": "hotmart",
                "payload": {"event": "PURCHASE_APPROVED", "data": {"purchase": {}}},
            },
            {
                "platform": "hotmart",
                "payload": {
                    "event": "PURCHASE_APPROVED",
                    "data": {
                        "product": {"id": 10, "name": "Produto ZapJords 1"},
                        "purchase": {
                            "transaction": "ZJ_TX_02",
                            "price": {"value": 197.0, "currency_value": "BRL"},
                            "origin": {"utm_source": "FB", "utm_campaign": "Camp ZJ"},
                        },
                    },
                },
            },
        ]
    }

    resp = client.post(
        "/api/webhooks/zapjords",
        headers={"X-ZAPJORDS-SECRET": "test_zapjords_secret_456"},
        json=batch_payload,
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["processed"] == 2
    assert body["failed"] == 1

    db = TestingSessionLocal()
    try:
        saved = db.query(Order).filter(Order.external_transaction_id.in_(["ZJ_TX_01", "ZJ_TX_02"])).all()
        assert len(saved) == 2
    finally:
        db.close()


def test_users_crud_and_super_admin_protection():
    """Cenário de risco: Super Admin único em 1º lugar, protegido contra edição/exclusão, senha forte e Argon2id."""
    client = TestClient(app)
    headers = _auth_headers(client)

    # 1. Lista inicial tem super_admin em primeiro
    r_list = client.get("/api/users", headers=headers)
    assert r_list.status_code == 200
    items = r_list.json()["items"]
    assert len(items) == 1
    super_admin_id = items[0]["id"]
    assert items[0]["role"] == "super_admin"

    # 2. Proibido criar outro super_admin
    r_super = client.post(
        "/api/users",
        headers=headers,
        json={
            "name": "Outro Super",
            "email": "outro@utmfy.local",
            "password": "SenhaForte@2026!",
            "role": "super_admin",
        },
    )
    assert r_super.status_code == 422

    # 3. Senha fraca rejeitada
    r_weak = client.post(
        "/api/users",
        headers=headers,
        json={
            "name": "Socio",
            "email": "socio@utmfy.local",
            "password": "123",
            "role": "admin",
        },
    )
    assert r_weak.status_code == 422

    # 4. Cria usuário Admin com sucesso (Argon2id + whatsapp)
    r_create = client.post(
        "/api/users",
        headers=headers,
        json={
            "name": "Sócio Teste",
            "email": "socio@utmfy.local",
            "whatsapp": "+55 (85) 99999-0000",
            "password": "SenhaForte@2026!",
            "role": "admin",
            "permissions": {"resumo": True, "meta": True, "pedidos": True, "configuracoes": False},
        },
    )
    assert r_create.status_code == 201
    created_id = r_create.json()["id"]
    assert r_create.json()["whatsapp"] == "+55 (85) 99999-0000"

    db = TestingSessionLocal()
    try:
        u_db = db.query(User).filter(User.id == created_id).first()
        assert u_db is not None
        assert u_db.password_hash.startswith("$argon2id$")
    finally:
        db.close()

    # 5. E-mail duplicado rejeitado (409)
    r_dup = client.post(
        "/api/users",
        headers=headers,
        json={
            "name": "Duplicado",
            "email": "socio@utmfy.local",
            "password": "SenhaForte@2026!",
            "role": "user",
        },
    )
    assert r_dup.status_code == 409

    # 6. Super Admin continua em 1º lugar mesmo com usuário mais recente
    r_list2 = client.get("/api/users?sort=recent", headers=headers)
    assert r_list2.json()["items"][0]["role"] == "super_admin"

    # 7. Proibido editar ou excluir o Super Admin (403)
    assert client.put(
        f"/api/users/{super_admin_id}",
        headers=headers,
        json={"name": "Tentativa Hack"},
    ).status_code == 403
    assert client.delete(f"/api/users/{super_admin_id}", headers=headers).status_code == 403

    # 8. Editar e excluir o usuário normal funciona
    r_upd = client.put(
        f"/api/users/{created_id}",
        headers=headers,
        json={"name": "Sócio Atualizado", "role": "user"},
    )
    assert r_upd.status_code == 200
    assert r_upd.json()["name"] == "Sócio Atualizado"

    assert client.delete(f"/api/users/{created_id}", headers=headers).status_code == 204


def test_infra_metrics_peaks_and_ssrf_protection():
    """Verifica coleta real de RAM/CPU/Banco, registro de picos e bloqueio SSRF no webhook."""
    client = TestClient(app)
    headers = _auth_headers(client)

    res = client.get("/api/infra/metrics", headers=headers)
    assert res.status_code == 200
    body = res.json()
    assert body["ram"]["total_gb"] > 0
    assert body["cpu"]["vcpus"] >= 1
    assert len(body["hourly_history"]) >= 1
    assert body["alerts"]["is_active"] is False

    # Bloqueio SSRF: loopback, metadata cloud e IP privado devem retornar 400
    for bad_url in (
        "http://127.0.0.1:8000/hook",
        "http://169.254.169.254/latest/meta-data/",
        "http://10.0.0.5/internal",
        "ftp://example.com/hook",
    ):
        r_bad = client.put(
            "/api/infra/alerts",
            headers=headers,
            json={
                "pool_alert_enabled": True,
                "pool_alert_percent": 75,
                "ram_alert_enabled": True,
                "ram_alert_percent": 80,
                "cpu_alert_enabled": True,
                "cpu_alert_percent": 85,
                "cooldown_minutes": 15,
                "webhook_url": bad_url,
                "notify_normalized": True,
            },
        )
        assert r_bad.status_code == 400

    # URL externa HTTPS válida deve salvar e ativar alertas
    r_ok = client.put(
        "/api/infra/alerts",
        headers=headers,
        json={
            "pool_alert_enabled": True,
            "pool_alert_percent": 70,
            "ram_alert_enabled": True,
            "ram_alert_percent": 80,
            "cpu_alert_enabled": True,
            "cpu_alert_percent": 85,
            "cooldown_minutes": 15,
            "webhook_url": "https://webhook.site/utmfy-test-123",
            "notify_normalized": True,
        },
    )
    assert r_ok.status_code == 200
    assert r_ok.json()["is_active"] is True
    assert r_ok.json()["pool_alert_percent"] == 70


def test_docker_logs_parser_classification_and_whitelist():
    """Valida demux de frames Docker, conversão para Brasília, classificação e bloqueio de serviço inválido."""
    import struct
    from app.services.docker_logs import (
        classify_log_line,
        demux_docker_log_stream,
        parse_docker_timestamp_line,
    )

    msg1 = b'2026-12-28T23:24:28.123456789Z INFO: "GET /api/health HTTP/1.1" 200 OK\n'
    msg2 = b"2026-12-28T23:24:29.000000000Z [ERROR] Falha simulada\n"
    framed = (
        struct.pack(">BxxxI", 1, len(msg1))
        + msg1
        + struct.pack(">BxxxI", 2, len(msg2))
        + msg2
    )

    lines = demux_docker_log_stream(framed)
    assert len(lines) == 2

    ts1, text1 = parse_docker_timestamp_line(lines[0])
    # 23:24:28 UTC -> 20:24:28 Horário de Brasília (UTC-3)
    assert ts1 == "28/12/2026 20:24:28"
    assert classify_log_line(text1) == "http"

    ts2, text2 = parse_docker_timestamp_line(lines[1])
    assert ts2 == "28/12/2026 20:24:29"
    assert classify_log_line(text2) == "error"

    client = TestClient(app)
    headers = _auth_headers(client)
    bad = client.get("/api/infra/logs?service=outro_container_malicioso", headers=headers)
    assert bad.status_code == 400

    ok = client.get("/api/infra/logs?service=backend&tail=50", headers=headers)
    assert ok.status_code == 200
    assert ok.json()["container"] == "lucroads_backend"


def test_backups_manual_import_retention_and_security():
    """Valida backup manual, download, rename, upload seguro (.sql/.dump.gz), bloqueio .svg/.exe e retenção."""
    client = TestClient(app)
    headers = _auth_headers(client)

    # 1. Configura retenção máxima = 2
    r_cfg = client.put(
        "/api/backups/settings",
        headers=headers,
        json={
            "enabled": True,
            "interval_hours": 6,
            "s3_prefix": "utmfy/backups/",
            "max_retention": 2,
        },
    )
    assert r_cfg.status_code == 200
    assert r_cfg.json()["max_retention"] == 2

    # 2. Executa 2 backups manuais
    b1 = client.post("/api/backups/run", headers=headers)
    assert b1.status_code == 201
    b1_id = b1.json()["id"]
    b2 = client.post("/api/backups/run", headers=headers)
    assert b2.status_code == 201

    # 3. Download e rename do 1º backup
    dl = client.get(f"/api/backups/{b1_id}/download", headers=headers)
    assert dl.status_code == 200
    assert len(dl.content) > 0

    rn = client.patch(
        f"/api/backups/{b1_id}/rename",
        headers=headers,
        json={"filename": "backup_renomeado.dump.gz"},
    )
    assert rn.status_code == 200
    assert rn.json()["filename"] == "backup_renomeado.dump.gz"

    # 4. Upload de extensão proibida (.svg / .exe) deve retornar 400
    r_bad = client.post(
        "/api/backups/import",
        headers=headers,
        files={"file": ("evil.svg", b"<svg></svg>", "image/svg+xml")},
    )
    assert r_bad.status_code == 400

    # 5. Upload de .sql válido cria tag 'importado' e retenção mantém apenas 2 backups
    r_imp = client.post(
        "/api/backups/import",
        headers=headers,
        files={"file": ("migracao_externa.sql", b"SELECT 1;", "application/sql")},
    )
    assert r_imp.status_code == 201
    assert r_imp.json()["backup_type"] == "importado"
    imp_id = r_imp.json()["id"]

    r_list = client.get("/api/backups?page=1&limit=20", headers=headers)
    assert r_list.status_code == 200
    assert r_list.json()["total"] == 2

    # 6. Exclusão funciona
    assert client.delete(f"/api/backups/{imp_id}", headers=headers).status_code == 204


def test_system_audit_run_ui_patch_history_and_delete():
    """Valida auditoria de backend + simulação com rollback + anexo de UI + histórico + exclusão."""
    client = TestClient(app)
    headers = _auth_headers(client)

    r_run = client.post("/api/system-audit/run", headers=headers, json={"simulate_db_write": True})
    assert r_run.status_code == 201
    audit = r_run.json()
    audit_id = audit["id"]
    assert audit["total_sql_queries"] >= 1
    assert audit["perf_metrics_json"]["simulation"]["ok"] is True

    # Anexa relatório de varredura de UI
    r_patch = client.patch(
        f"/api/system-audit/history/{audit_id}/ui-audit",
        headers=headers,
        json={
            "total_sections": 2,
            "ok_sections": 2,
            "total_buttons_tested": 10,
            "duration_ms": 420.5,
            "sections": [
                {
                    "section_id": "resumo",
                    "label": "Resumo",
                    "buttons_tested": 5,
                    "duration_ms": 200.0,
                    "status": "ok",
                    "errors": [],
                },
                {
                    "section_id": "meta",
                    "label": "Meta",
                    "buttons_tested": 5,
                    "duration_ms": 220.5,
                    "status": "ok",
                    "errors": [],
                },
            ],
        },
    )
    assert r_patch.status_code == 200
    assert r_patch.json()["perf_metrics_json"]["ui_audit"]["total_buttons_tested"] == 10

    # Histórico paginado e exclusão
    r_hist = client.get("/api/system-audit/history?page=1&limit=10", headers=headers)
    assert r_hist.status_code == 200
    assert r_hist.json()["total"] >= 1

    assert client.delete(f"/api/system-audit/history/{audit_id}", headers=headers).status_code == 204


def test_meta_disconnect_disables_env_fallback_until_reenabled():
    """Valida que desativar o token Meta limpa a conexão e impede uso do .env até reconfigurar."""
    client = TestClient(app)
    headers = _auth_headers(client)

    r_disc = client.post("/api/integrations/meta/disconnect", headers=headers)
    assert r_disc.status_code == 200
    assert r_disc.json()["is_connected"] is False

    # Testar sem enviar novo token deve retornar 400 pois está desativado
    r_test = client.post("/api/integrations/meta/test", headers=headers, json={})
    assert r_test.status_code == 400

    # Reativar salvando novo token volta a conectar
    r_save = client.put(
        "/api/integrations/meta",
        headers=headers,
        json={"access_token": "novo_token_teste_123"},
    )
    assert r_save.status_code == 200
    assert r_save.json()["is_connected"] is True


def test_meta_sorting_and_drilldown():
    """Valida ordenação SQL (gasto desc + ativas primeiro) e drill-down por campaign_id / ad_set_id."""
    client = TestClient(app)
    headers = _auth_headers(client)
    today_dt = today_business()

    db = TestingSessionLocal()
    try:
        acc = AdAccount(platform="meta", external_id="act_sort", name="Conta Sort")
        db.add(acc)
        db.flush()

        c_paused_zero = AdCampaign(
            platform="meta",
            ad_account_id=acc.id,
            external_id="c_p0",
            name="AAA Pausada Sem Gasto",
            status="PAUSED",
            daily_budget_cents=1000,
        )
        c_active_zero = AdCampaign(
            platform="meta",
            ad_account_id=acc.id,
            external_id="c_a0",
            name="ZZZ Ativa Sem Gasto",
            status="ACTIVE",
            daily_budget_cents=2000,
        )
        c_top_spend = AdCampaign(
            platform="meta",
            ad_account_id=acc.id,
            external_id="c_top",
            name="MMM Campanha Com Gasto",
            status="PAUSED",
            daily_budget_cents=5000,
        )
        db.add_all([c_paused_zero, c_active_zero, c_top_spend])
        db.flush()

        s_top = AdSet(
            platform="meta",
            ad_account_id=acc.id,
            campaign_id=c_top_spend.id,
            external_id="s_top",
            name="Conjunto Top",
            status="ACTIVE",
        )
        s_other = AdSet(
            platform="meta",
            ad_account_id=acc.id,
            campaign_id=c_active_zero.id,
            external_id="s_other",
            name="Conjunto Outro",
            status="ACTIVE",
        )
        db.add_all([s_top, s_other])
        db.flush()

        ad_top = AdCreative(
            platform="meta",
            ad_account_id=acc.id,
            campaign_id=c_top_spend.id,
            ad_set_id=s_top.id,
            external_id="ad_top",
            name="Anuncio Top",
            status="ACTIVE",
        )
        ad_other = AdCreative(
            platform="meta",
            ad_account_id=acc.id,
            campaign_id=c_active_zero.id,
            ad_set_id=s_other.id,
            external_id="ad_other",
            name="Anuncio Outro",
            status="ACTIVE",
        )
        db.add_all([ad_top, ad_other])
        db.flush()

        db.add(
            AdMetricDaily(
                platform="meta",
                ad_account_id=acc.id,
                campaign_id=c_top_spend.id,
                ad_set_id=s_top.id,
                ad_id=ad_top.id,
                metric_date=today_dt,
                spend_cents=25000,
            )
        )
        db.commit()
        top_camp_id = c_top_spend.id
        top_set_id = s_top.id
    finally:
        db.close()

    # 1. Padrão (sort_by=spend, sort_dir=desc): maior gasto primeiro, depois ACTIVE antes de PAUSED
    res_default = client.get("/api/meta/campaigns?preset=today", headers=headers)
    assert res_default.status_code == 200
    names = [item["name"] for item in res_default.json()["items"]]
    assert names == ["MMM Campanha Com Gasto", "ZZZ Ativa Sem Gasto", "AAA Pausada Sem Gasto"]

    # 2. Ordenação por nome ascendente
    res_name = client.get(
        "/api/meta/campaigns?preset=today&sort_by=name&sort_dir=asc", headers=headers
    )
    assert res_name.status_code == 200
    assert [item["name"] for item in res_name.json()["items"]] == [
        "AAA Pausada Sem Gasto",
        "MMM Campanha Com Gasto",
        "ZZZ Ativa Sem Gasto",
    ]

    # 3. Drill-down de Conjuntos por campaign_id
    res_adsets = client.get(
        f"/api/meta/adsets?preset=today&campaign_id={top_camp_id}", headers=headers
    )
    assert res_adsets.status_code == 200
    assert [item["name"] for item in res_adsets.json()["items"]] == ["Conjunto Top"]

    # 4. Drill-down de Anúncios por ad_set_id
    res_ads = client.get(
        f"/api/meta/ads?preset=today&ad_set_id={top_set_id}", headers=headers
    )
    assert res_ads.status_code == 200
    assert [item["name"] for item in res_ads.json()["items"]] == ["Anuncio Top"]

    # 5. Filtro rápido de status: ACTIVE, INACTIVE (desativados) e ALL (todos)
    res_active = client.get("/api/meta/campaigns?preset=today&status=ACTIVE", headers=headers)
    assert res_active.status_code == 200
    assert [item["name"] for item in res_active.json()["items"]] == ["ZZZ Ativa Sem Gasto"]

    res_inactive = client.get("/api/meta/campaigns?preset=today&status=INACTIVE", headers=headers)
    assert res_inactive.status_code == 200
    assert [item["name"] for item in res_inactive.json()["items"]] == [
        "MMM Campanha Com Gasto",
        "AAA Pausada Sem Gasto",
    ]

    res_all = client.get("/api/meta/campaigns?preset=today&status=ALL", headers=headers)
    assert res_all.status_code == 200
    assert res_all.json()["total"] == 3


def test_meta_update_entity_status_and_budget():
    """Cenário de risco: sucesso atualiza banco, erro da Meta mantém banco intacto e anúncio bloqueia orçamento."""
    import asyncio
    import httpx
    from app.services.meta_sync import MetaAdsSyncService

    db = TestingSessionLocal()
    try:
        acc = AdAccount(platform="meta", external_id="act_upd", name="Conta Update")
        db.add(acc)
        db.flush()
        camp = AdCampaign(
            platform="meta",
            ad_account_id=acc.id,
            external_id="camp_upd_1",
            name="Campanha Editável",
            status="ACTIVE",
            daily_budget_cents=10000,
        )
        db.add(camp)
        db.flush()
        adset = AdSet(
            platform="meta",
            ad_account_id=acc.id,
            campaign_id=camp.id,
            external_id="set_upd_1",
            name="Conjunto Editável",
            status="ACTIVE",
            daily_budget_cents=5000,
        )
        db.add(adset)
        db.flush()
        ad = AdCreative(
            platform="meta",
            ad_account_id=acc.id,
            campaign_id=camp.id,
            ad_set_id=adset.id,
            external_id="ad_upd_1",
            name="Anuncio Editável",
            status="ACTIVE",
        )
        db.add(ad)
        db.commit()
        camp_id = camp.id
        ad_id = ad.id
    finally:
        db.close()

    def ok_handler(request: httpx.Request) -> httpx.Response:
        assert request.method == "POST"
        assert request.url.path.endswith("/camp_upd_1")
        return httpx.Response(200, json={"success": True})

    def fail_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(400, json={"error": {"message": "Budget below minimum"}})

    async def _run_ok():
        async with httpx.AsyncClient(transport=httpx.MockTransport(ok_handler)) as mock_client:
            s = TestingSessionLocal()
            try:
                return await MetaAdsSyncService(client=mock_client).update_entity(
                    db=s, level="campaigns", entity_id=camp_id, status="PAUSED", daily_budget_cents=25000
                )
            finally:
                s.close()

    updated = asyncio.run(_run_ok())
    assert updated["status"] == "PAUSED"
    assert updated["budget_cents"] == 25000

    # Erro da Meta NÃO deve alterar o banco local
    async def _run_fail():
        async with httpx.AsyncClient(transport=httpx.MockTransport(fail_handler)) as mock_client:
            s = TestingSessionLocal()
            try:
                await MetaAdsSyncService(client=mock_client).update_entity(
                    db=s, level="campaigns", entity_id=camp_id, daily_budget_cents=150
                )
            finally:
                s.close()

    try:
        asyncio.run(_run_fail())
        assert False, "Deveria lançar RuntimeError"
    except RuntimeError as exc:
        assert "Budget below minimum" in str(exc)

    db = TestingSessionLocal()
    try:
        camp_db = db.query(AdCampaign).filter(AdCampaign.id == camp_id).first()
        assert camp_db is not None
        assert camp_db.daily_budget_cents == 25000
    finally:
        db.close()

    # Anúncio individual não pode ter orçamento editado via rota PATCH (HTTP 400)
    client = TestClient(app)
    headers = _auth_headers(client)
    r_ad_budget = client.patch(
        f"/api/meta/ads/{ad_id}",
        headers=headers,
        json={"daily_budget_cents": 5000},
    )
    assert r_ad_budget.status_code == 400


def test_dashboard_summary_daily_series():
    """Valida série diária de 7 dias no resumo do dashboard (Gastos x Faturamento x Lucro)."""
    client = TestClient(app)
    headers = _auth_headers(client)
    today_dt = today_business()

    db = TestingSessionLocal()
    try:
        acc = AdAccount(platform="meta", external_id="act_series", name="Conta Series")
        db.add(acc)
        db.flush()
        camp = AdCampaign(
            platform="meta",
            ad_account_id=acc.id,
            external_id="camp_series",
            name="Camp Series",
        )
        db.add(camp)
        db.flush()
        adset = AdSet(
            platform="meta",
            ad_account_id=acc.id,
            campaign_id=camp.id,
            external_id="set_series",
            name="Set Series",
        )
        db.add(adset)
        db.flush()
        ad = AdCreative(
            platform="meta",
            ad_account_id=acc.id,
            campaign_id=camp.id,
            ad_set_id=adset.id,
            external_id="ad_series",
            name="Ad Series",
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
                spend_cents=8000,
            )
        )
        db.add(
            Order(
                platform="hotmart",
                external_transaction_id="TX_SERIES_1",
                product_name="Produto Series",
                status="approved",
                gross_amount_cents=20000,
                net_amount_cents=18000,
                platform_fee_cents=2000,
                attributed_account_id=acc.id,
                order_date=today_dt,
            )
        )
        db.commit()
    finally:
        db.close()

    resp = client.get("/api/dashboard/summary?preset=last_7d", headers=headers)
    assert resp.status_code == 200
    series = resp.json()["daily_series"]
    assert len(series) == 7
    last_point = series[-1]
    assert last_point["date"] == today_dt.isoformat()
    assert last_point["spend_cents"] == 8000
    assert last_point["revenue_cents"] == 18000
    assert last_point["profit_cents"] == 10000


def test_campaign_category_hidden_and_summary_toggle():
    """Valida classificação (sales/leads/content), ocultação local e toggle include_non_sales no Resumo."""
    from app.services.meta_sync import infer_campaign_category

    assert infer_campaign_category("OUTCOME_AWARENESS", "Distribuição") == "content"
    assert infer_campaign_category("OUTCOME_LEADS", "Captação") == "leads"
    assert infer_campaign_category("OUTCOME_SALES", "Conversão Quizz") == "sales"

    client = TestClient(app)
    headers = _auth_headers(client)
    today_dt = today_business()

    db = TestingSessionLocal()
    try:
        acc = AdAccount(platform="meta", external_id="act_cat", name="Conta Cat")
        db.add(acc)
        db.flush()

        c_sales = AdCampaign(
            platform="meta",
            ad_account_id=acc.id,
            external_id="c_sales",
            name="Campanha Vendas",
            status="ACTIVE",
            category="sales",
        )
        c_content = AdCampaign(
            platform="meta",
            ad_account_id=acc.id,
            external_id="c_content",
            name="Distribuição de Conteúdo",
            status="ACTIVE",
            category="content",
        )
        db.add_all([c_sales, c_content])
        db.flush()

        for idx, camp in enumerate((c_sales, c_content), start=1):
            s = AdSet(
                platform="meta",
                ad_account_id=acc.id,
                campaign_id=camp.id,
                external_id=f"s_cat_{idx}",
                name=f"Set {idx}",
            )
            db.add(s)
            db.flush()
            a = AdCreative(
                platform="meta",
                ad_account_id=acc.id,
                campaign_id=camp.id,
                ad_set_id=s.id,
                external_id=f"a_cat_{idx}",
                name=f"Ad {idx}",
            )
            db.add(a)
            db.flush()
            db.add(
                AdMetricDaily(
                    platform="meta",
                    ad_account_id=acc.id,
                    campaign_id=camp.id,
                    ad_set_id=s.id,
                    ad_id=a.id,
                    metric_date=today_dt,
                    spend_cents=10000 if idx == 1 else 5000,
                )
            )
        db.commit()
        content_id = c_content.id
    finally:
        db.close()

    # 1. Resumo padrão (include_non_sales=false): soma apenas Vendas e reporta excluded_spend_cents
    r_pure = client.get("/api/dashboard/summary?preset=today", headers=headers)
    assert r_pure.status_code == 200
    assert r_pure.json()["kpis"]["ad_spend_cents"] == 10000
    assert r_pure.json()["excluded_spend_cents"] == 5000

    # 2. Resumo com include_non_sales=true: soma tudo (Vendas + Conteúdo)
    r_full = client.get("/api/dashboard/summary?preset=today&include_non_sales=true", headers=headers)
    assert r_full.status_code == 200
    assert r_full.json()["kpis"]["ad_spend_cents"] == 15000
    assert r_full.json()["excluded_spend_cents"] == 0

    # 3. Alterar categoria para leads e ocultar localmente
    r_patch = client.patch(
        f"/api/meta/campaigns/{content_id}/local",
        headers=headers,
        json={"category": "leads", "is_hidden": True},
    )
    assert r_patch.status_code == 200
    assert r_patch.json()["item"]["category"] == "leads"
    assert r_patch.json()["item"]["is_hidden"] is True

    # 4. Listagem padrão oculta a campanha; com include_hidden=true&category=leads ela aparece
    r_vis = client.get("/api/meta/campaigns?preset=today", headers=headers)
    assert [i["name"] for i in r_vis.json()["items"]] == ["Campanha Vendas"]

    r_hid = client.get(
        "/api/meta/campaigns?preset=today&include_hidden=true&category=leads", headers=headers
    )
    assert [i["name"] for i in r_hid.json()["items"]] == ["Distribuição de Conteúdo"]


def test_jwt_expire_minutes_zero_creates_non_expiring_token(monkeypatch):
    """Valida que JWT_EXPIRE_MINUTES=0 gera token válido sem claim exp, e >0 gera com exp."""
    from app.core.security import create_access_token, decode_access_token

    monkeypatch.setenv("JWT_EXPIRE_MINUTES", "60")
    get_settings.cache_clear()
    tok_exp = create_access_token(subject="1", role="super_admin")
    dec_exp = decode_access_token(tok_exp)
    assert dec_exp is not None
    assert "exp" in dec_exp

    monkeypatch.setenv("JWT_EXPIRE_MINUTES", "0")
    get_settings.cache_clear()
    tok_inf = create_access_token(subject="1", role="super_admin")
    dec_inf = decode_access_token(tok_inf)
    assert dec_inf is not None
    assert "exp" not in dec_inf

    get_settings.cache_clear()


def test_password_reset_link_single_use_and_argon2id():
    """Cenário de risco: Super Admin bloqueado, link anterior invalidado, Argon2id e uso único."""
    client = TestClient(app)
    headers = _auth_headers(client)

    users = client.get("/api/users", headers=headers).json()["items"]
    super_id = users[0]["id"]
    assert client.post(f"/api/users/{super_id}/reset-password-link", headers=headers).status_code == 403

    r_u = client.post(
        "/api/users",
        headers=headers,
        json={
            "name": "Jordao Teste",
            "email": "jordao.reset@utmfy.local",
            "whatsapp": "+55 48 99999-8888",
            "password": "SenhaInicial@2026!",
            "role": "admin",
        },
    )
    assert r_u.status_code == 201
    uid = r_u.json()["id"]

    r_link1 = client.post(f"/api/users/{uid}/reset-password-link", headers=headers)
    assert r_link1.status_code == 200
    tok1 = r_link1.json()["token"]

    r_link2 = client.post(f"/api/users/{uid}/reset-password-link", headers=headers)
    assert r_link2.status_code == 200
    tok2 = r_link2.json()["token"]

    assert client.get(f"/api/auth/reset-password/validate?token={tok1}").status_code == 400
    r_val2 = client.get(f"/api/auth/reset-password/validate?token={tok2}")
    assert r_val2.status_code == 200
    assert r_val2.json()["user_email"] == "jordao.reset@utmfy.local"

    r_conf = client.post(
        "/api/auth/reset-password/confirm",
        json={"token": tok2, "new_password": "NovaSenhaForte@2027!"},
    )
    assert r_conf.status_code == 200

    assert (
        client.post(
            "/api/auth/reset-password/confirm",
            json={"token": tok2, "new_password": "OutraSenhaForte@2028!"},
        ).status_code
        == 400
    )

    db = TestingSessionLocal()
    try:
        u_db = db.query(User).filter(User.id == uid).first()
        assert u_db is not None
        assert u_db.password_hash.startswith("$argon2id$")
    finally:
        db.close()

    assert (
        client.post(
            "/api/auth/login",
            json={"email": "jordao.reset@utmfy.local", "password": "SenhaInicial@2026!"},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/auth/login",
            json={"email": "jordao.reset@utmfy.local", "password": "NovaSenhaForte@2027!"},
        ).status_code
        == 200
    )


def test_integrations_webhook_url_respects_forwarded_https():
    """Regressão: atrás de Traefik/Nginx com X-Forwarded-Proto=https, webhook_url deve sair com https://."""
    client = TestClient(app)
    headers = _auth_headers(client)
    headers["X-Forwarded-Proto"] = "https"
    headers["X-Forwarded-Host"] = "lucroadscrassus.aryaraj.shop"

    res = client.get("/api/integrations", headers=headers)
    assert res.status_code == 200
    zap = next(i for i in res.json() if i["platform"] == "zapjords")
    assert zap["webhook_url"] == "https://lucroadscrassus.aryaraj.shop/api/webhooks/zapjords"
