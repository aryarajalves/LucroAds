import asyncio
import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app.db.migrations import run_schema_migrations, seed_initial_data
from app.db.session import Base
from app.main import app
from app.models import SpySavedAd
from app.services.ad_spy import ai_analyzer, transcriber
from app.services.ad_spy.ai_analyzer import (
    AiRateLimitError,
    MAX_AI_CALLS_PER_HOUR,
    analyze_spy_ad_with_ai,
    reset_ai_rate_limits_for_tests,
)
from app.services.ad_spy.providers import get_or_create_spy_settings
from app.services.ad_spy.transcriber import (
    reset_transcribe_rate_limits_for_tests,
    transcribe_spy_ad_video,
)
from tests.test_utmfy import TestingSessionLocal, _auth_headers, test_engine


def _reset_db():
    Base.metadata.drop_all(bind=test_engine)
    run_schema_migrations(test_engine)
    reset_ai_rate_limits_for_tests()
    db = TestingSessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()


def test_spy_ai_analysis_openai_env_cache_and_rate_limit(monkeypatch):
    """Valida leitura exclusiva via OPENAI_API_KEY no .env, cache no banco e rate limit (sem rede real)."""
    _reset_db()
    monkeypatch.setattr(ai_analyzer, "get_effective_openai_api_key", lambda: "")
    monkeypatch.setattr("app.services.ad_spy.providers.manager.get_effective_openai_api_key", lambda: "")
    client = TestClient(app)
    headers = _auth_headers(client)

    r_ad = client.post(
        "/api/spy/ads",
        headers=headers,
        json={
            "page_name": "Mapa Astral Pro",
            "headline": "O bloqueio oculto do seu signo",
            "ad_copy": "Se você sente que repete padrões, responda o quiz de 2 minutos.",
            "destination_url": "https://quiz.mapaastral.com/teste",
            "download_media": False,
            "capture_funnel": False,
        },
    )
    assert r_ad.status_code == 201
    ad_id = r_ad.json()["item"]["id"]

    # Sem OPENAI_API_KEY no ambiente -> 400 claro
    r_no_key = client.post(f"/api/spy/ads/{ad_id}/analyze", headers=headers, json={})
    assert r_no_key.status_code == 400

    # Define OPENAI_API_KEY simulada e valida máscara no GET /api/spy/settings
    monkeypatch.setattr(ai_analyzer, "get_effective_openai_api_key", lambda: "sk-proj-FAKEKEY_SECRET_9876")
    monkeypatch.setattr(
        "app.services.ad_spy.providers.manager.get_effective_openai_api_key",
        lambda: "sk-proj-FAKEKEY_SECRET_9876",
    )
    r_get = client.get("/api/spy/settings", headers=headers)
    assert r_get.status_code == 200
    assert r_get.json()["settings"]["has_ai_api_key"] is True
    assert "FAKEKEY" not in (r_get.json()["settings"]["masked_ai_api_key"] or "")

    ai_json = {
        "hook": "Pergunta direta sobre repetição de padrões emocionais nos 3 primeiros segundos.",
        "pain_or_desire": "Desejo de clareza e destravar padrões repetitivos na vida.",
        "mechanism": "Quiz rápido de 2 minutos que revela bloqueios pelo mapa astral.",
        "offer_and_cta": "Chamada de baixo atrito convidando a responder o quiz.",
        "strengths": ["Gancho empático", "Baixo atrito com quiz de 2 minutos"],
        "adaptation_ideas": [
            "Roteiro 1: Comece perguntando por que o mesmo ciclo se repete todo ano.",
            "Roteiro 2: Mostre 3 sinais no mapa astral de quem pensa demais.",
            "Roteiro 3: Convide para o diagnóstico gratuito em 60 segundos.",
        ],
    }

    def _mock_openai(request: httpx.Request) -> httpx.Response:
        assert request.headers.get("authorization") == "Bearer sk-proj-FAKEKEY_SECRET_9876"
        body_sent = json.loads(request.content.decode("utf-8"))
        assert body_sent["model"] == "gpt-5.4-mini"
        assert "max_completion_tokens" in body_sent
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": json.dumps(ai_json)}}]},
        )

    db = TestingSessionLocal()
    try:
        ad = db.query(SpySavedAd).filter(SpySavedAd.id == ad_id).first()
        cfg = get_or_create_spy_settings(db)

        async def _run_once():
            transport = httpx.MockTransport(_mock_openai)
            async with httpx.AsyncClient(transport=transport) as mock_client:
                return await analyze_spy_ad_with_ai(
                    user_id=1,
                    ad=ad,
                    cfg=cfg,
                    product_context="Bússola Astrológica R$ 47",
                    http_client=mock_client,
                )

        result = asyncio.run(_run_once())
        assert result["provider"] == "openai"
        assert result["model"] == "gpt-5.4-mini"
        assert len(result["adaptation_ideas"]) == 3
        ad.ai_analysis_json = result
        db.commit()
    finally:
        db.close()

    # Segunda chamada retorna do cache sem gastar API
    r_cached = client.post(
        f"/api/spy/ads/{ad_id}/analyze",
        headers=headers,
        json={"force_refresh": False},
    )
    assert r_cached.status_code == 200
    assert r_cached.json()["from_cache"] is True

    # Rate limit por user_id
    db = TestingSessionLocal()
    try:
        ad = db.query(SpySavedAd).filter(SpySavedAd.id == ad_id).first()
        cfg = get_or_create_spy_settings(db)
        reset_ai_rate_limits_for_tests()

        async def _exhaust_limit():
            transport = httpx.MockTransport(_mock_openai)
            async with httpx.AsyncClient(transport=transport) as mock_client:
                for _ in range(MAX_AI_CALLS_PER_HOUR):
                    await analyze_spy_ad_with_ai(user_id=99, ad=ad, cfg=cfg, http_client=mock_client)
                try:
                    await analyze_spy_ad_with_ai(user_id=99, ad=ad, cfg=cfg, http_client=mock_client)
                    return False
                except AiRateLimitError:
                    return True

        assert asyncio.run(_exhaust_limit()) is True
    finally:
        db.close()


def test_spy_ai_models_catalog_only_openai_family_5_and_6_with_pricing():
    """Valida que o catálogo contém apenas modelos OpenAI Famílias 5 e 6 (sem Gemini)."""
    _reset_db()
    client = TestClient(app)
    headers = _auth_headers(client)

    r_get = client.get("/api/spy/settings", headers=headers)
    assert r_get.status_code == 200
    catalog = r_get.json()["settings"]["ai_models_catalog"]
    by_id = {m["id"]: m for m in catalog}

    assert all(m["provider"] == "openai" for m in catalog)
    assert not any("gemini" in m["id"] for m in catalog)
    assert "gpt-5.4-nano" in by_id
    assert "gpt-5.4-mini" in by_id
    assert "gpt-5.2" in by_id
    assert "gpt-6-luna" in by_id
    assert "gpt-6.2-sol" in by_id
    assert "gpt-6.3-astra" in by_id
    assert by_id["gpt-5.4-mini"]["input_usd_per_1m"] == 0.25
    assert by_id["gpt-5.4-mini"]["output_usd_per_1m"] == 2.00

    r_put = client.put("/api/spy/settings", headers=headers, json={"ai_model": "gpt-6.2-sol"})
    assert r_put.status_code == 200
    assert r_put.json()["settings"]["ai_model"] == "gpt-6.2-sol"


def test_spy_video_transcription_script_fallback_and_cache(monkeypatch, tmp_path):
    """Valida transcrição de vídeo, fallback whisper-1, roteiro estruturado, rejeição de imagem e cache."""
    _reset_db()
    reset_transcribe_rate_limits_for_tests()
    monkeypatch.setattr(transcriber, "get_effective_openai_api_key", lambda: "sk-proj-FAKEKEY_TRANSCRIBE")
    client = TestClient(app)
    headers = _auth_headers(client)

    # 1) Anúncio de imagem deve retornar 400
    r_img = client.post(
        "/api/spy/ads",
        headers=headers,
        json={
            "page_name": "Imagem Teste",
            "media_type": "image",
            "download_media": False,
            "capture_funnel": False,
        },
    )
    assert r_img.status_code == 201
    img_id = r_img.json()["item"]["id"]
    r_img_err = client.post(f"/api/spy/ads/{img_id}/transcribe", headers=headers, json={})
    assert r_img_err.status_code == 400

    # 2) Anúncio de vídeo salvo localmente
    r_vid = client.post(
        "/api/spy/ads",
        headers=headers,
        json={
            "page_name": "Video Astral",
            "media_type": "video",
            "headline": "Descubra seu mapa",
            "download_media": False,
            "capture_funnel": False,
        },
    )
    assert r_vid.status_code == 201
    vid_id = r_vid.json()["item"]["id"]

    monkeypatch.setattr(transcriber, "read_stored_media", lambda b, k: (b"FAKE_MP4_BYTES", "video/mp4"))

    calls = {"transcribe": 0, "script": 0}

    def _mock_openai_transcribe_and_script(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/audio/transcriptions"):
            calls["transcribe"] += 1
            # 1ª tentativa (gpt-4o-mini-transcribe) simula 404 para testar fallback whisper-1
            if calls["transcribe"] == 1:
                return httpx.Response(404, json={"error": {"message": "model not found"}})
            return httpx.Response(
                200,
                json={"text": "Você já sentiu que repete o mesmo ciclo todo ano? Clique abaixo e faça o teste."},
            )
        if request.url.path.endswith("/chat/completions"):
            calls["script"] += 1
            return httpx.Response(
                200,
                json={
                    "choices": [
                        {
                            "message": {
                                "content": json.dumps(
                                    {
                                        "detected_language": "Português",
                                        "script_sections": [
                                            {
                                                "stage": "Gancho (0-3s)",
                                                "text": "Você já sentiu que repete o mesmo ciclo todo ano?",
                                                "notes": "Olhar direto para a câmera",
                                            },
                                            {
                                                "stage": "CTA",
                                                "text": "Clique abaixo e faça o teste.",
                                                "notes": "Apontar para o botão",
                                            },
                                        ],
                                        "full_script_markdown": "[GANCHO]\nVocê já sentiu que repete o mesmo ciclo todo ano?\n\n[CTA]\nClique abaixo e faça o teste.",
                                    }
                                )
                            }
                        }
                    ]
                },
            )
        return httpx.Response(404)

    db = TestingSessionLocal()
    try:
        ad = db.query(SpySavedAd).filter(SpySavedAd.id == vid_id).first()
        ad.storage_backend = "local"
        ad.stored_media_key = "spy_fake.mp4"
        db.commit()
        cfg = get_or_create_spy_settings(db)

        async def _run():
            transport = httpx.MockTransport(_mock_openai_transcribe_and_script)
            async with httpx.AsyncClient(transport=transport) as mock_client:
                return await transcribe_spy_ad_video(
                    user_id=1,
                    ad=ad,
                    cfg=cfg,
                    http_client=mock_client,
                )

        result = asyncio.run(_run())
        assert result["transcription_model"] == "whisper-1"
        assert result["detected_language"] == "Português"
        assert len(result["script_sections"]) == 2
        assert "[GANCHO]" in result["full_script_markdown"]
        ad.transcript_json = result
        db.commit()
    finally:
        db.close()

    # 3) Segunda chamada no endpoint retorna do cache (0 créditos) e listagem mostra has_transcript=True
    r_cached = client.post(f"/api/spy/ads/{vid_id}/transcribe", headers=headers, json={"force_refresh": False})
    assert r_cached.status_code == 200
    assert r_cached.json()["from_cache"] is True
    assert "[GANCHO]" in r_cached.json()["transcript"]["full_script_markdown"]

    r_list = client.get("/api/spy/ads", headers=headers)
    assert r_list.status_code == 200
    saved_vid = next(i for i in r_list.json()["items"] if i["id"] == vid_id)
    assert saved_vid["has_transcript"] is True


@pytest.mark.regression
def test_regression_gpt6_reasoning_budget_and_effort(monkeypatch):
    """Regressão: modelos GPT-5/GPT-6 não podem esgotar max_completion_tokens=900 no raciocínio."""
    captured_payloads = []

    def _mock_gpt6(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        captured_payloads.append(body)
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": '{"ok": true}'}}]},
        )

    async def _run():
        transport = httpx.MockTransport(_mock_gpt6)
        async with httpx.AsyncClient(transport=transport) as mock_client:
            return await ai_analyzer._call_openai(
                api_key="sk-fake",
                model_id="gpt-6.1-terra",
                prompt="Estruture o roteiro",
                http_client=mock_client,
            )

    raw = asyncio.run(_run())
    assert raw == '{"ok": true}'
    assert len(captured_payloads) == 1
    assert captured_payloads[0]["max_completion_tokens"] >= 3000
    assert captured_payloads[0]["reasoning_effort"] == "low"
