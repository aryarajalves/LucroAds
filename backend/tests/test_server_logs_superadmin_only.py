from fastapi.testclient import TestClient

from app.core.security import create_access_token, hash_password
from app.db.migrations import run_schema_migrations, seed_initial_data
from app.db.session import Base
from app.main import app
from app.models import User
from tests.test_utmfy import TestingSessionLocal, _auth_headers, test_engine


def _reset_db():
    Base.metadata.drop_all(bind=test_engine)
    run_schema_migrations(test_engine)
    db = TestingSessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()


def test_server_and_logs_routes_are_strictly_super_admin_only():
    """Garante que apenas super_admin acesse Infra, Backups, Logs Docker e Auditoria (admin e user recebem 403)."""
    _reset_db()
    db = TestingSessionLocal()
    try:
        admin_user = User(
            name="Admin Comum",
            email="admin_comum@teste.com",
            password_hash=hash_password("SenhaForte123!"),
            role="admin",
            permissions={"all": True},
            is_active=True,
        )
        normal_user = User(
            name="Usuario Normal",
            email="normal@teste.com",
            password_hash=hash_password("SenhaForte123!"),
            role="user",
            permissions={"resumo": True, "meta": True, "servidor": True},
            is_active=True,
        )
        db.add_all([admin_user, normal_user])
        db.commit()
        db.refresh(admin_user)
        db.refresh(normal_user)
        admin_headers = {
            "Authorization": f"Bearer {create_access_token(str(admin_user.id), admin_user.role)}"
        }
        user_headers = {
            "Authorization": f"Bearer {create_access_token(str(normal_user.id), normal_user.role)}"
        }
    finally:
        db.close()

    client = TestClient(app)
    super_headers = _auth_headers(client)

    protected_routes = [
        "/api/infra/metrics",
        "/api/infra/logs?container=lucroads_backend&lines=10",
        "/api/backups/overview",
        "/api/backups",
        "/api/system-audit/history",
    ]

    for route in protected_routes:
        r_admin = client.get(route, headers=admin_headers)
        assert r_admin.status_code == 403, f"Admin não deveria acessar {route} (recebeu {r_admin.status_code})"

        r_user = client.get(route, headers=user_headers)
        assert r_user.status_code == 403, f"User não deveria acessar {route} (recebeu {r_user.status_code})"

        r_super = client.get(route, headers=super_headers)
        assert r_super.status_code != 403, f"Super Admin deve ter acesso a {route} (recebeu {r_super.status_code})"
