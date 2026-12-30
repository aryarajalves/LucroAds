from datetime import timedelta

from fastapi.testclient import TestClient

from app.core.security import create_access_token, hash_password
from app.core.timezone import now_business
from app.db.migrations import run_schema_migrations, seed_initial_data
from app.db.session import Base
from app.main import app
from app.models import McpToken, User
from tests.test_utmfy import TestingSessionLocal, _auth_headers, test_engine


def _reset_db():
    Base.metadata.drop_all(bind=test_engine)
    run_schema_migrations(test_engine)
    db = TestingSessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()


def test_mcp_token_lifecycle_scopes_expiry_and_jsonrpc_protocol():
    """Valida criação/revogação/exclusão de tokens MCP, isolamento de escopos e JSON-RPC 2.0."""
    _reset_db()
    db = TestingSessionLocal()
    try:
        normal_user = User(
            name="Comum",
            email="comum_mcp@teste.com",
            password_hash=hash_password("SenhaForte123!"),
            role="user",
            permissions={"configuracoes": True},
            is_active=True,
        )
        db.add(normal_user)
        db.commit()
        db.refresh(normal_user)
        user_headers = {
            "Authorization": f"Bearer {create_access_token(str(normal_user.id), normal_user.role)}"
        }
    finally:
        db.close()

    client = TestClient(app)
    admin_headers = _auth_headers(client)

    # 1. Usuário normal não pode acessar gestão do MCP (403)
    assert client.get("/api/mcp/info", headers=user_headers).status_code == 403
    assert client.get("/api/mcp/tokens", headers=user_headers).status_code == 403

    # 2. Admin acessa /api/mcp/info (com X-Forwarded-Proto HTTPS)
    r_info = client.get(
        "/api/mcp/info",
        headers={**admin_headers, "X-Forwarded-Proto": "https", "X-Forwarded-Host": "lucroads.app"},
    )
    assert r_info.status_code == 200
    assert r_info.json()["mcp_url"] == "https://lucroads.app/api/mcp"
    assert len(r_info.json()["scopes"]) == 4

    # 3. Cria token com escopo restrito (apenas read_summary) e validade 30 dias
    r_create = client.post(
        "/api/mcp/tokens",
        headers=admin_headers,
        json={"name": "Agente Leitura", "scopes": ["read_summary"], "expires_in_days": 30},
    )
    assert r_create.status_code == 201
    created = r_create.json()
    plain_token = created["plain_token"]
    token_id = created["item"]["id"]
    assert plain_token.startswith("lcr_mcp_")
    assert created["item"]["status"] == "active"
    assert created["item"]["expires_at"] is not None

    # 4. Endpoint /api/mcp rejeita requisição sem token ou com token inválido (401)
    assert client.post("/api/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "ping"}).status_code == 401
    assert (
        client.post(
            "/api/mcp",
            headers={"Authorization": "Bearer lcr_mcp_invalido"},
            json={"jsonrpc": "2.0", "id": 1, "method": "ping"},
        ).status_code
        == 401
    )

    mcp_headers = {"Authorization": f"Bearer {plain_token}"}

    # 5. initialize + tools/list só retorna ferramentas permitidas pelo escopo do token
    r_init = client.post(
        "/api/mcp",
        headers=mcp_headers,
        json={"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}},
    )
    assert r_init.status_code == 200
    assert r_init.json()["result"]["serverInfo"]["name"] == "lucroads-mcp"

    r_tools = client.post(
        "/api/mcp",
        headers=mcp_headers,
        json={"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
    )
    assert r_tools.status_code == 200
    tool_names = [t["name"] for t in r_tools.json()["result"]["tools"]]
    assert tool_names == ["get_dashboard_summary"]

    # 6. tools/call permitido (get_dashboard_summary) funciona e registra last_used_at
    r_call_ok = client.post(
        "/api/mcp",
        headers=mcp_headers,
        json={
            "jsonrpc": "2.0",
            "id": 3,
            "method": "tools/call",
            "params": {"name": "get_dashboard_summary", "arguments": {"preset": "today"}},
        },
    )
    assert r_call_ok.status_code == 200
    assert r_call_ok.json()["result"]["isError"] is False

    # 7. tools/call fora do escopo (update_meta_entity) retorna erro -32003
    r_call_denied = client.post(
        "/api/mcp",
        headers=mcp_headers,
        json={
            "jsonrpc": "2.0",
            "id": 4,
            "method": "tools/call",
            "params": {
                "name": "update_meta_entity",
                "arguments": {"level": "campaigns", "entity_id": 1, "status": "PAUSED"},
            },
        },
    )
    assert r_call_denied.status_code == 200
    assert r_call_denied.json()["error"]["code"] == -32003

    # 8. Token expirado é bloqueado (401)
    db = TestingSessionLocal()
    try:
        rec = db.query(McpToken).filter(McpToken.id == token_id).first()
        assert rec is not None and rec.last_used_at is not None
        rec.expires_at = now_business() - timedelta(minutes=1)
        db.commit()
    finally:
        db.close()
    assert (
        client.post(
            "/api/mcp",
            headers=mcp_headers,
            json={"jsonrpc": "2.0", "id": 5, "method": "ping"},
        ).status_code
        == 401
    )

    # 9. Revogar e excluir token via API administrativa
    r_rev = client.patch(f"/api/mcp/tokens/{token_id}/revoke", headers=admin_headers)
    assert r_rev.status_code == 200
    assert r_rev.json()["item"]["status"] == "revoked"

    r_del = client.delete(f"/api/mcp/tokens/{token_id}", headers=admin_headers)
    assert r_del.status_code == 204
