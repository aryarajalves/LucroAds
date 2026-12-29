"""Smoke Test Dinâmico Autoatualizável (Etapa 4 da skill auditoria-plataforma).

Valida automaticamente todas as rotas GET descobertas via OpenAPI:
1. Zero erros HTTP 500 autenticado como Super Admin;
2. Rotas administrativas nunca retornam HTTP 200 para um usuário comum (role='user');
3. Zero rotas duplicadas (METHOD, path) no roteamento do FastAPI.
"""

import os
from collections import Counter

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

os.environ["DATABASE_URL"] = "sqlite:///./test_smoke_dynamic.db"
os.environ["ZAPJORDS_WEBHOOK_SECRET"] = "smoke_secret_123"

from app.core.security import hash_password  # noqa: E402
from app.core.timezone import today_business  # noqa: E402
from app.db.migrations import run_schema_migrations, seed_initial_data  # noqa: E402
from app.db.session import Base, get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models import AdAccount, AdCampaign, Order, Product, User  # noqa: E402

SMOKE_DB_URL = "sqlite:///./test_smoke_dynamic.db"
smoke_engine = create_engine(SMOKE_DB_URL, connect_args={"check_same_thread": False})
SmokeSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=smoke_engine)


def _override_db():
    db = SmokeSessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture(autouse=True)
def setup_smoke_db():
    prev_override = app.dependency_overrides.get(get_db)
    app.dependency_overrides[get_db] = _override_db
    Base.metadata.drop_all(bind=smoke_engine)
    run_schema_migrations(smoke_engine)
    db = SmokeSessionLocal()
    try:
        seed_initial_data(db)
        # Seed mínimo das entidades principais + 1 usuário comum
        db.add(
            User(
                name="Usuário Comum Smoke",
                email="user.smoke@utmfy.local",
                password_hash=hash_password("UserSmoke@2026!"),
                role="user",
                permissions={"resumo": True, "meta": True},
                is_active=True,
            )
        )
        acc = AdAccount(platform="meta", external_id="act_smoke_1", name="Conta Smoke")
        db.add(acc)
        db.flush()
        camp = AdCampaign(
            platform="meta",
            ad_account_id=acc.id,
            external_id="camp_smoke_1",
            name="Campanha Smoke",
        )
        db.add(camp)
        prod = Product(platform="hotmart", external_id="prod_smoke_1", name="Produto Smoke")
        db.add(prod)
        db.flush()
        db.add(
            Order(
                platform="hotmart",
                external_transaction_id="SMOKE_TX_1",
                product_id=prod.id,
                product_name=prod.name,
                status="approved",
                gross_amount_cents=10000,
                net_amount_cents=9000,
                platform_fee_cents=1000,
                order_date=today_business(),
            )
        )
        db.commit()
    finally:
        db.close()
    yield
    Base.metadata.drop_all(bind=smoke_engine)
    if prev_override is not None:
        app.dependency_overrides[get_db] = prev_override
    else:
        app.dependency_overrides.pop(get_db, None)


def _login(client: TestClient, email: str, password: str) -> dict:
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_no_duplicate_routes():
    """Garante 0 rotas duplicadas (METHOD, path) no FastAPI."""
    pairs = []
    for route in app.routes:
        methods = getattr(route, "methods", None)
        path = getattr(route, "path", None)
        if not methods or not path:
            continue
        for m in methods:
            if m in ("HEAD", "OPTIONS"):
                continue
            pairs.append((m, path))
    duplicates = [pair for pair, count in Counter(pairs).items() if count > 1]
    assert duplicates == [], f"Rotas duplicadas detectadas: {duplicates}"


def test_all_discovered_get_routes_no_500_and_admin_isolation():
    """Auto-descobre todas as rotas GET sem {param} via OpenAPI, valida 0 HTTP 500 e isolamento admin."""
    client = TestClient(app)
    admin_headers = _login(client, "admin@utmfy.local", "Admin@123456")
    user_headers = _login(client, "user.smoke@utmfy.local", "UserSmoke@2026!")

    schema = app.openapi()
    admin_only_prefixes = ("/api/users", "/api/infra", "/api/backups", "/api/system-audit")

    discovered_gets = []
    for path, methods in schema.get("paths", {}).items():
        if "get" not in methods:
            continue
        if "{" in path or "/test-" in path or path in ("/docs", "/redoc", "/openapi.json"):
            continue
        discovered_gets.append(path)

    assert len(discovered_gets) >= 8

    for path in discovered_gets:
        resp_admin = client.get(path, headers=admin_headers)
        assert resp_admin.status_code < 500, f"HTTP {resp_admin.status_code} em GET {path}"

        if path.startswith(admin_only_prefixes):
            resp_user = client.get(path, headers=user_headers)
            assert resp_user.status_code != 200, (
                f"Rota administrativa GET {path} retornou 200 para usuário comum!"
            )
