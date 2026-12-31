import json
import logging
import re
import time
from collections import defaultdict, deque
from pathlib import Path
from typing import Any, Deque, Dict, List, Optional, Tuple

import httpx

from app.core.timezone import now_business
from app.models import SpyProviderSetting, SpySavedAd
from app.services.ad_spy.ai_analyzer import (
    AiConfigError,
    AiRateLimitError,
    _call_openai,
    get_effective_openai_api_key,
    resolve_ai_model,
)
from app.services.ad_spy.media_storage import read_stored_media
from app.services.infra_monitor import validate_safe_webhook_url

logger = logging.getLogger(__name__)

MAX_TRANSCRIBE_BYTES = 25 * 1024 * 1024  # 25 MB (limite oficial OpenAI Audio Transcriptions)
MAX_TRANSCRIBE_CALLS_PER_HOUR = 15
TRANSCRIBE_RATE_WINDOW_SECONDS = 3600
TRANSCRIPTION_MODELS = ("gpt-4o-mini-transcribe", "whisper-1")

_ACTIVE_TRANSCRIBE_USERS: set[int] = set()
_USER_TRANSCRIBE_TIMESTAMPS: Dict[int, Deque[float]] = defaultdict(deque)


def reset_transcribe_rate_limits_for_tests() -> None:
    """Auxiliar para testes unitários limparem o estado de rate limit de transcrição."""
    _ACTIVE_TRANSCRIBE_USERS.clear()
    _USER_TRANSCRIBE_TIMESTAMPS.clear()


def _check_and_acquire_transcribe_slot(user_id: int) -> None:
    if user_id in _ACTIVE_TRANSCRIBE_USERS:
        raise AiRateLimitError(
            "Já existe uma transcrição em andamento para sua conta. Aguarde a conclusão."
        )
    now_ts = time.monotonic()
    bucket = _USER_TRANSCRIBE_TIMESTAMPS[user_id]
    while bucket and (now_ts - bucket[0]) > TRANSCRIBE_RATE_WINDOW_SECONDS:
        bucket.popleft()
    if len(bucket) >= MAX_TRANSCRIBE_CALLS_PER_HOUR:
        raise AiRateLimitError(
            f"Limite de {MAX_TRANSCRIBE_CALLS_PER_HOUR} transcrições por hora atingido. Tente novamente mais tarde."
        )
    _ACTIVE_TRANSCRIBE_USERS.add(user_id)
    bucket.append(now_ts)


def _release_transcribe_slot(user_id: int) -> None:
    _ACTIVE_TRANSCRIBE_USERS.discard(user_id)


async def _load_video_bytes(
    ad: SpySavedAd,
    http_client: Optional[httpx.AsyncClient] = None,
) -> Tuple[bytes, str, str]:
    """Obtém bytes do vídeo salvo (B2/Local) ou baixa da URL original com anti-SSRF e limite de 25 MB."""
    if ad.stored_media_key and ad.storage_backend != "none":
        try:
            content, content_type = read_stored_media(ad.storage_backend, ad.stored_media_key)
            if len(content) > MAX_TRANSCRIBE_BYTES:
                raise ValueError(
                    "O vídeo excede o limite de 25 MB suportado para transcrição automática."
                )
            if not content:
                raise ValueError("O arquivo de vídeo armazenado está vazio.")
            ext = Path(ad.stored_media_key).suffix.lower() or ".mp4"
            return content, f"video{ext}", content_type
        except FileNotFoundError:
            logger.warning(
                "Arquivo de mídia local/B2 não encontrado para anúncio id=%s; tentando URL original.",
                ad.id,
            )

    if not ad.original_media_url:
        raise ValueError("Este anúncio não possui vídeo salvo nem URL de vídeo disponível.")

    safe_url = validate_safe_webhook_url(ad.original_media_url)
    if not safe_url:
        raise ValueError("URL do vídeo inválida ou bloqueada pela proteção anti-SSRF.")

    if http_client is not None:
        resp = await http_client.get(safe_url, timeout=30.0)
        if resp.status_code >= 400:
            raise ValueError(f"Não foi possível baixar o vídeo para transcrição (HTTP {resp.status_code}).")
        raw = resp.content
        content_type = (resp.headers.get("content-type") or "video/mp4").split(";")[0].strip()
    else:
        chunks: List[bytes] = []
        total = 0
        async with httpx.AsyncClient(timeout=35.0, follow_redirects=True) as client:
            async with client.stream("GET", safe_url) as resp:
                if resp.status_code >= 400:
                    raise ValueError(
                        f"Não foi possível baixar o vídeo para transcrição (HTTP {resp.status_code})."
                    )
                content_type = (resp.headers.get("content-type") or "video/mp4").split(";")[0].strip()
                async for chunk in resp.aiter_bytes(65536):
                    total += len(chunk)
                    if total > MAX_TRANSCRIBE_BYTES:
                        raise ValueError(
                            "O vídeo excede o limite de 25 MB suportado para transcrição automática."
                        )
                    chunks.append(chunk)
        raw = b"".join(chunks)

    if len(raw) > MAX_TRANSCRIBE_BYTES:
        raise ValueError("O vídeo excede o limite de 25 MB suportado para transcrição automática.")
    if not raw:
        raise ValueError("O vídeo baixado está vazio.")

    ext = ".webm" if "webm" in content_type else ".mp4"
    return raw, f"video{ext}", content_type or "video/mp4"


async def _call_openai_transcribe(
    *,
    api_key: str,
    file_bytes: bytes,
    filename: str,
    content_type: str,
    http_client: Optional[httpx.AsyncClient] = None,
) -> Tuple[str, str]:
    """Transcreve áudio/vídeo na OpenAI Audio Transcriptions com fallback automático para whisper-1."""
    url = "https://api.openai.com/v1/audio/transcriptions"
    headers = {"Authorization": f"Bearer {api_key}"}
    last_error = "Falha desconhecida na transcrição."

    for model_name in TRANSCRIPTION_MODELS:
        files = {"file": (filename, file_bytes, content_type)}
        data = {"model": model_name, "response_format": "json"}
        if http_client is not None:
            resp = await http_client.post(url, headers=headers, data=data, files=files, timeout=90.0)
        else:
            async with httpx.AsyncClient(timeout=90.0) as client:
                resp = await client.post(url, headers=headers, data=data, files=files)

        if resp.status_code in (401, 403):
            raise AiConfigError("Chave da API OpenAI inválida ou sem permissão para transcrição.")

        if resp.status_code < 400:
            body = resp.json()
            text = str(body.get("text") or "").strip()
            if not text:
                raise RuntimeError(
                    "Não foi detectada fala audível neste vídeo (vídeo mudo ou apenas música)."
                )
            return text, model_name

        err_msg = f"HTTP {resp.status_code}"
        try:
            err_msg = resp.json().get("error", {}).get("message") or err_msg
        except Exception:
            pass
        last_error = f"OpenAI ({model_name}) retornou {err_msg}"
        if resp.status_code in (400, 404) and model_name != TRANSCRIPTION_MODELS[-1]:
            logger.warning("Modelo %s indisponível (%s); tentando fallback whisper-1.", model_name, err_msg)
            continue
        raise RuntimeError(last_error)

    raise RuntimeError(last_error)


def _build_script_prompt(ad: SpySavedAd, transcript_text: str) -> str:
    clean_transcript = transcript_text.strip()[:8000]
    return (
        "Você é um roteirista sênior de anúncios em vídeo de resposta direta (Meta Ads).\n"
        "Abaixo está a transcrição literal do áudio de um anúncio em vídeo.\n"
        "Transforme essa transcrição em um ROTEIRO COMPLETO E ESTRUTURADO sem omitir nenhuma fala importante.\n"
        "Se o vídeo estiver em outro idioma (ex.: espanhol ou inglês), mantenha o roteiro em português do Brasil.\n"
        "Responda EXCLUSIVAMENTE em JSON válido com exatamente estas chaves:\n"
        "{\n"
        '  "detected_language": "Português | Espanhol | Inglês | Outro",\n'
        '  "script_sections": [\n'
        '    {"stage": "Gancho (0-3s)", "text": "Fala exata deste trecho", "notes": "Intenção/ritmo/visual sugerido"}\n'
        "  ],\n"
        '  "full_script_markdown": "Roteiro completo formatado com títulos das etapas ([GANCHO], [DESENVOLVIMENTO], [VIRADA/MECANISMO], [OFERTA], [CTA]) pronto para ler e gravar"\n'
        "}\n\n"
        f"Página anunciante: {ad.page_name}\n"
        f"Headline: {ad.headline or '(não informada)'}\n"
        f"CTA: {ad.cta_text or '(não informado)'}\n"
        f"Transcrição literal do vídeo:\n{clean_transcript}"
    )


def _parse_script_json(raw_text: str, fallback_transcript: str) -> Dict[str, Any]:
    cleaned = (raw_text or "").strip()
    fence = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", cleaned, flags=re.DOTALL)
    if fence:
        cleaned = fence.group(1)
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end != -1 and end > start:
        cleaned = cleaned[start : end + 1]
    data = json.loads(cleaned)
    if not isinstance(data, dict):
        raise ValueError("JSON de roteiro inválido.")

    sections_raw = data.get("script_sections")
    sections: List[Dict[str, str]] = []
    if isinstance(sections_raw, list):
        for item in sections_raw[:12]:
            if isinstance(item, dict) and str(item.get("text") or "").strip():
                sections.append(
                    {
                        "stage": str(item.get("stage") or "Trecho").strip()[:80],
                        "text": str(item.get("text") or "").strip()[:2000],
                        "notes": str(item.get("notes") or "").strip()[:400],
                    }
                )

    full_md = str(data.get("full_script_markdown") or "").strip()
    if not full_md:
        full_md = (
            "\n\n".join(f"[{s['stage']}]\n{s['text']}" for s in sections)
            if sections
            else fallback_transcript
        )

    return {
        "detected_language": str(data.get("detected_language") or "Não identificado").strip()[:40],
        "script_sections": sections,
        "full_script_markdown": full_md[:12000],
    }


async def transcribe_spy_ad_video(
    *,
    user_id: int,
    ad: SpySavedAd,
    cfg: SpyProviderSetting,
    http_client: Optional[httpx.AsyncClient] = None,
) -> Dict[str, Any]:
    """Transcreve o áudio do vídeo do anúncio e gera o roteiro completo estruturado."""
    if ad.media_type != "video":
        raise ValueError("A transcrição está disponível apenas para anúncios em vídeo.")

    api_key = get_effective_openai_api_key()
    if not api_key:
        raise AiConfigError(
            "Chave OPENAI_API_KEY não configurada no arquivo .env do servidor."
        )

    _check_and_acquire_transcribe_slot(user_id)
    try:
        video_bytes, filename, content_type = await _load_video_bytes(ad, http_client=http_client)
        transcript_text, transcription_model = await _call_openai_transcribe(
            api_key=api_key,
            file_bytes=video_bytes,
            filename=filename,
            content_type=content_type,
            http_client=http_client,
        )

        script_model = resolve_ai_model("openai", getattr(cfg, "ai_model", None))
        script_data: Dict[str, Any] = {
            "detected_language": "Não identificado",
            "script_sections": [{"stage": "Transcrição Completa", "text": transcript_text, "notes": ""}],
            "full_script_markdown": transcript_text,
        }
        try:
            prompt = _build_script_prompt(ad, transcript_text)
            raw_script = await _call_openai(api_key, script_model, prompt, http_client=http_client)
            script_data = _parse_script_json(raw_script, transcript_text)
        except Exception as exc:
            logger.warning(
                "Transcrição concluída para anúncio id=%s, mas falha ao estruturar roteiro (%s); usando transcrição literal.",
                ad.id,
                exc,
            )

        result = {
            "full_transcript": transcript_text,
            "detected_language": script_data["detected_language"],
            "script_sections": script_data["script_sections"],
            "full_script_markdown": script_data["full_script_markdown"],
            "transcription_model": transcription_model,
            "script_model": script_model,
            "transcribed_at": now_business().isoformat(),
        }
        logger.info(
            "Transcrição e roteiro concluídos para anúncio id=%s (asr=%s, script=%s, chars=%d).",
            ad.id,
            transcription_model,
            script_model,
            len(transcript_text),
        )
        return result
    finally:
        _release_transcribe_slot(user_id)
