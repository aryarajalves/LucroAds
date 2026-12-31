import asyncio

import httpx
from fastapi.testclient import TestClient

from app.db.migrations import run_schema_migrations, seed_initial_data
from app.db.session import Base
from app.main import app
from app.models import SpyCompetitor
from app.services.ad_spy.competitor_radar import check_competitor_now
from app.services.ad_spy.providers import update_spy_settings
from tests.test_utmfy import TestingSessionLocal, _auth_headers, test_engine


def _reset_db():
    Base.metadata.drop_all(bind=test_engine)
    run_schema_migrations(test_engine)
    db = TestingSessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()


def test_spy_competitors_crud_and_radar_check():
    """Valida CRUD de concorrentes, toggle, varredura simulada e exclusão segura."""
    _reset_db()
    client = TestClient(app)
    headers = _auth_headers(client)

    # 1. Cadastra concorrente (rejeita URL javascript:)
    r_bad = client.post(
        "/api/spy/competitors",
        headers=headers,
        json={"name": "Invalido", "page_url": "javascript:alert(1)"},
    )
    assert r_bad.status_code == 400

    r_create = client.post(
        "/api/spy/competitors",
        headers=headers,
        json={
            "name": "Portal Astral Pro",
            "search_query": "portal astral",
            "country": "BR",
            "page_url": "https://instagram.com/portalastral",
            "notes": "Concorrente direto",
        },
    )
    assert r_create.status_code == 201
    comp_id = r_create.json()["item"]["id"]

    # 2. Listagem paginada e toggle
    r_list = client.get("/api/spy/competitors", headers=headers)
    assert r_list.status_code == 200
    assert r_list.json()["total"] == 1
    assert "facebook.com/ads/library" in r_list.json()["items"][0]["meta_library_url"]

    r_toggle = client.patch(f"/api/spy/competitors/{comp_id}/toggle", headers=headers)
    assert r_toggle.status_code == 200
    assert r_toggle.json()["item"]["is_active"] is False

    # 3. Varredura simulada via SearchApi atualiza contadores active_ads_count e scaling_ads_count
    def _mock_search(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "ads": [
                    {
                        "ad_archive_id": "101010",
                        "page_name": "Portal Astral Pro",
                        "start_date": "2025-01-01",
                        "collation_count": 8,
                        "snapshot": {"body": {"text": "Quiz astral"}},
                    }
                ]
            },
        )

    db = TestingSessionLocal()
    try:
        update_spy_settings(db, preferred_provider="searchapi", searchapi_key="sapi_fake_1234")
        comp = db.query(SpyCompetitor).filter(SpyCompetitor.id == comp_id).first()

        async def _run_check():
            transport = httpx.MockTransport(_mock_search)
            async with httpx.AsyncClient(transport=transport) as mock_client:
                return await check_competitor_now(db, comp, http_client=mock_client)

        res = asyncio.run(_run_check())
        assert res["competitor"]["last_status"] == "ok"
        assert res["competitor"]["active_ads_count"] == 1
        assert res["competitor"]["scaling_ads_count"] == 1
    finally:
        db.close()

    # 4. Exclusão
    assert client.delete(f"/api/spy/competitors/{comp_id}", headers=headers).status_code == 204
    assert client.get("/api/spy/competitors", headers=headers).json()["total"] == 0
