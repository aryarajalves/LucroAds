import json
import logging
import os
import re
import time
from collections import defaultdict, deque
from typing import Any, Deque, Dict, List, Optional

import httpx

from app.core.config import get_settings
from app.core.timezone import now_business
from app.models import SpyProviderSetting, SpySavedAd

logger = logging.getLogger(__name__)

MAX_AI_CALLS_PER_HOUR = 15
AI_RATE_WINDOW_SECONDS = 3600
MAX_COPY_CHARS = 3000
MAX_PRODUCT_CONTEXT_CHARS = 300
MAX_OUTPUT_TOKENS = 3500
MAX_LEGACY_OUTPUT_TOKENS = 900

# Catálogo oficial de modelos ativos na API OpenAI com preço por 1 milhão de tokens (USD)
AI_MODELS_CATALOG: List[Dict[str, Any]] = [
    # OpenAI — Família 6
    {
        "id": "gpt-6-luna",
        "provider": "openai",
        "family": "OpenAI Família 6",
        "label": "GPT-6 Luna (Econômico / Alto Volume)",
        "input_usd_per_1m": 0.10,
        "output_usd_per_1m": 0.50,
    },
    {
        "id": "gpt-6.1-terra",
        "provider": "openai",
        "family": "OpenAI Família 6",
        "label": "GPT-6.1 Terra (Equilibrado)",
        "input_usd_per_1m": 1.00,
        "output_usd_per_1m": 5.00,
    },
    {
        "id": "gpt-6.1-sol",
        "provider": "openai",
        "family": "OpenAI Família 6",
        "label": "GPT-6.1 Sol (Intermediário)",
        "input_usd_per_1m": 2.00,
        "output_usd_per_1m": 10.00,
    },
    {
        "id": "gpt-6.2-sol",
        "provider": "openai",
        "family": "OpenAI Família 6",
        "label": "GPT-6.2 Sol (Intermediário Avançado)",
        "input_usd_per_1m": 2.00,
        "output_usd_per_1m": 10.00,
    },
    {
        "id": "gpt-6.2-astra",
        "provider": "openai",
        "family": "OpenAI Família 6",
        "label": "GPT-6.2 Astra (Alta Inteligência)",
        "input_usd_per_1m": 8.00,
        "output_usd_per_1m": 40.00,
    },
    {
        "id": "gpt-6.3-astra",
        "provider": "openai",
        "family": "OpenAI Família 6",
        "label": "GPT-6.3 Astra (Flagship Máxima Inteligência)",
        "input_usd_per_1m": 10.00,
        "output_usd_per_1m": 50.00,
    },
    # OpenAI — Família 5
    {
        "id": "gpt-5.4-nano",
        "provider": "openai",
        "family": "OpenAI Família 5",
        "label": "GPT-5.4 Nano (Ultra Econômico)",
        "input_usd_per_1m": 0.05,
        "output_usd_per_1m": 0.40,
    },
    {
        "id": "gpt-5.4-mini",
        "provider": "openai",
        "family": "OpenAI Família 5",
        "label": "GPT-5.4 Mini (Custo-Benefício Recomendado)",
        "input_usd_per_1m": 0.25,
        "output_usd_per_1m": 2.00,
    },
    {
        "id": "gpt-5.6-luna",
        "provider": "openai",
        "family": "OpenAI Família 5",
        "label": "GPT-5.6 Luna (Rápido)",
        "input_usd_per_1m": 0.15,
        "output_usd_per_1m": 0.75,
    },
    {
        "id": "gpt-5.1",
        "provider": "openai",
        "family": "OpenAI Família 5",
        "label": "GPT-5.1 (Padrão)",
        "input_usd_per_1m": 1.25,
        "output_usd_per_1m": 10.00,
    },
    {
        "id": "gpt-5.2",
        "provider": "openai",
        "family": "OpenAI Família 5",
        "label": "GPT-5.2 (Avançado)",
        "input_usd_per_1m": 1.75,
        "output_usd_per_1m": 14.00,
    },
    {
        "id": "gpt-5.4",
        "provider": "openai",
        "family": "OpenAI Família 5",
        "label": "GPT-5.4 (Avançado)",
        "input_usd_per_1m": 1.75,
        "output_usd_per_1m": 14.00,
    },
    {
        "id": "gpt-5.5",
        "provider": "openai",
        "family": "OpenAI Família 5",
        "label": "GPT-5.5 (Topo Família 5)",
        "input_usd_per_1m": 2.00,
        "output_usd_per_1m": 15.00,
    },
]

AI_MODEL_BY_ID: Dict[str, Dict[str, Any]] = {m["id"]: m for m in AI_MODELS_CATALOG}


def get_effective_openai_api_key() -> str:
    """Lê a chave da OpenAI exclusivamente das variáveis de ambiente (.env)."""
    return (os.getenv("OPENAI_API_KEY") or get_settings().openai_api_key or "").strip()


def resolve_ai_model(provider: str, requested_model: Optional[str]) -> str:
    """Resolve um modelo válido dentro do catálogo OpenAI (Famílias 5 e 6)."""
    if requested_model and requested_model in AI_MODEL_BY_ID:
        return requested_model
    return "gpt-5.4-mini"

# Controle em memória por user_id: 1 geração simultânea + rate limit deslizante
_ACTIVE_AI_USERS: set[int] = set()
_USER_AI_TIMESTAMPS: Dict[int, Deque[float]] = defaultdict(deque)


class AiRateLimitError(RuntimeError):
    """Levantada quando o usuário excede o limite de gerações por hora ou concorrência."""


class AiConfigError(ValueError):
    """Levantada quando a chave de IA (Gemini/OpenAI) não está configurada."""


def reset_ai_rate_limits_for_tests() -> None:
    """Auxiliar para testes unitários limparem o estado de rate limit."""
    _ACTIVE_AI_USERS.clear()
    _USER_AI_TIMESTAMPS.clear()


def _check_and_acquire_user_slot(user_id: int) -> None:
    if user_id in _ACTIVE_AI_USERS:
        raise AiRateLimitError(
            "Já existe uma análise de IA em andamento para sua conta. Aguarde a conclusão."
        )
    now_ts = time.monotonic()
    bucket = _USER_AI_TIMESTAMPS[user_id]
    while bucket and (now_ts - bucket[0]) > AI_RATE_WINDOW_SECONDS:
        bucket.popleft()
    if len(bucket) >= MAX_AI_CALLS_PER_HOUR:
        raise AiRateLimitError(
            f"Limite de {MAX_AI_CALLS_PER_HOUR} análises de IA por hora atingido. Tente novamente mais tarde."
        )
    _ACTIVE_AI_USERS.add(user_id)
    bucket.append(now_ts)


def _release_user_slot(user_id: int) -> None:
    _ACTIVE_AI_USERS.discard(user_id)


def _build_analysis_prompt(ad: SpySavedAd, product_context: Optional[str]) -> str:
    copy_text = (ad.ad_copy or "").strip()[:MAX_COPY_CHARS] or "(sem texto principal informado)"
    headline = (ad.headline or "").strip()[:255] or "(sem título)"
    notes = (ad.notes or "").strip()[:400] or "(nenhuma)"
    prod_ctx = (product_context or "").strip()[:MAX_PRODUCT_CONTEXT_CHARS]
    transcript_raw = ""
    if isinstance(ad.transcript_json, dict):
        transcript_raw = str(ad.transcript_json.get("full_transcript") or "").strip()[:2500]
    transcript_block = (
        f"\nTranscrição do áudio do vídeo:\n{transcript_raw}\n" if transcript_raw else ""
    )

    extra_ctx = (
        f"\nProduto/nicho do usuário para adaptar as 3 ideias: {prod_ctx}"
        if prod_ctx
        else "\nAdapte as 3 ideias para um infoproduto digital vendido via Meta Ads + Hotmart."
    )

    return (
        "Você é um estrategista sênior de tráfego pago (Meta Ads) e copywriting de resposta direta.\n"
        "Analise o anúncio de referência abaixo e responda EXCLUSIVAMENTE com um JSON válido "
        "(sem markdown, sem comentários extras) contendo exatamente estas chaves:\n"
        '{\n'
        '  "hook": "Resumo do gancho inicial que prende atenção nos 3 primeiros segundos",\n'
        '  "pain_or_desire": "Principal dor ou desejo explorado",\n'
        '  "mechanism": "Ângulo ou mecanismo único apresentado",\n'
        '  "offer_and_cta": "Como a oferta e a chamada para ação são conduzidas",\n'
        '  "strengths": ["Ponto forte 1", "Ponto forte 2", "Ponto forte 3"],\n'
        '  "adaptation_ideas": ["Ideia de roteiro/variação 1", "Ideia 2", "Ideia 3"]\n'
        '}\n\n'
        f"Página anunciante: {ad.page_name}\n"
        f"Formato: {ad.media_type} | Tipo de funil: {ad.funnel_type} | "
        f"Escala: {ad.scale_status} ({ad.active_days}d rodando, {ad.variations_count}x cópias)\n"
        f"Título/Headline: {headline}\n"
        f"CTA: {ad.cta_text or '(não informado)'}\n"
        f"Copy completa:\n{copy_text}\n"
        f"{transcript_block}"
        f"Anotações do gestor: {notes}"
        f"{extra_ctx}"
    )


def _parse_json_response(raw_text: str) -> Dict[str, Any]:
    cleaned = (raw_text or "").strip()
    fence_match = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", cleaned, flags=re.DOTALL)
    if fence_match:
        cleaned = fence_match.group(1)
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end != -1 and end > start:
        cleaned = cleaned[start : end + 1]
    data = json.loads(cleaned)
    if not isinstance(data, dict):
        raise ValueError("Resposta da IA não retornou um objeto JSON válido.")

    def _str_field(key: str) -> str:
        val = data.get(key)
        return str(val).strip()[:1000] if val else "Não identificado"

    def _list_field(key: str) -> List[str]:
        val = data.get(key)
        if isinstance(val, list):
            return [str(x).strip()[:400] for x in val if str(x).strip()][:5]
        return []

    return {
        "hook": _str_field("hook"),
        "pain_or_desire": _str_field("pain_or_desire"),
        "mechanism": _str_field("mechanism"),
        "offer_and_cta": _str_field("offer_and_cta"),
        "strengths": _list_field("strengths"),
        "adaptation_ideas": _list_field("adaptation_ideas"),
    }


async def _call_gemini(
    api_key: str,
    model_id: str,
    prompt: str,
    http_client: Optional[httpx.AsyncClient] = None,
) -> str:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_id}:generateContent"
    headers = {
        "Content-Type": "application/json",
        "x-goog-api-key": api_key,
    }
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "temperature": 0.4,
            "maxOutputTokens": MAX_OUTPUT_TOKENS,
            "responseMimeType": "application/json",
        },
    }
    if http_client is not None:
        resp = await http_client.post(url, json=payload, headers=headers, timeout=30.0)
    else:
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(url, json=payload, headers=headers)

    if resp.status_code in (401, 403):
        raise AiConfigError("Chave da API Gemini inválida ou sem permissão.")
    if resp.status_code >= 400:
        raise RuntimeError(f"Gemini retornou HTTP {resp.status_code}.")

    body = resp.json()
    candidates = body.get("candidates") or []
    parts = (candidates[0].get("content", {}).get("parts") or []) if candidates else []
    text = parts[0].get("text", "") if parts else ""
    if not text:
        raise RuntimeError("Gemini retornou resposta vazia.")
    return str(text)


async def _call_openai(
    api_key: str,
    model_id: str,
    prompt: str,
    http_client: Optional[httpx.AsyncClient] = None,
) -> str:
    url = "https://api.openai.com/v1/chat/completions"
    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {api_key}",
    }
    payload: Dict[str, Any] = {
        "model": model_id,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": "Responda sempre em português do Brasil em JSON válido."},
            {"role": "user", "content": prompt},
        ],
    }
    # Famílias GPT-5 e GPT-6 utilizam max_completion_tokens (inclui tokens de raciocínio)
    is_reasoning_family = model_id.startswith(("gpt-5", "gpt-6"))
    if is_reasoning_family:
        payload["max_completion_tokens"] = MAX_OUTPUT_TOKENS
        payload["reasoning_effort"] = "low"
    else:
        payload["temperature"] = 0.4
        payload["max_tokens"] = MAX_LEGACY_OUTPUT_TOKENS

    async def _post(body_payload: Dict[str, Any]) -> httpx.Response:
        if http_client is not None:
            return await http_client.post(url, json=body_payload, headers=headers, timeout=60.0)
        async with httpx.AsyncClient(timeout=60.0) as client:
            return await client.post(url, json=body_payload, headers=headers)

    resp = await _post(payload)
    # Fallback defensivo caso algum modelo específico não aceite reasoning_effort
    if resp.status_code == 400 and "reasoning_effort" in payload:
        try:
            err_msg = str(resp.json().get("error", {}).get("message") or "").lower()
        except Exception:
            err_msg = ""
        if "reasoning" in err_msg or "unsupported" in err_msg:
            retry_payload = {k: v for k, v in payload.items() if k != "reasoning_effort"}
            resp = await _post(retry_payload)

    if resp.status_code in (401, 403):
        raise AiConfigError("Chave da API OpenAI inválida ou sem permissão.")
    if resp.status_code >= 400:
        err_detail = f"HTTP {resp.status_code}"
        try:
            err_json = resp.json()
            msg = err_json.get("error", {}).get("message")
            if msg:
                err_detail = f"HTTP {resp.status_code}: {msg}"
        except Exception:
            pass
        raise RuntimeError(f"OpenAI retornou {err_detail}.")

    body = resp.json()
    choices = body.get("choices") or []
    text = choices[0].get("message", {}).get("content", "") if choices else ""
    if not text:
        raise RuntimeError("OpenAI retornou resposta vazia.")
    return str(text)


async def analyze_spy_ad_with_ai(
    *,
    user_id: int,
    ad: SpySavedAd,
    cfg: SpyProviderSetting,
    product_context: Optional[str] = None,
    http_client: Optional[httpx.AsyncClient] = None,
) -> Dict[str, Any]:
    """Executa análise estratégica com OpenAI (Famílias 5/6) usando OPENAI_API_KEY do .env."""
    api_key = get_effective_openai_api_key()
    if not api_key:
        raise AiConfigError(
            "Chave OPENAI_API_KEY não configurada no arquivo .env do servidor."
        )

    _check_and_acquire_user_slot(user_id)
    try:
        prompt = _build_analysis_prompt(ad, product_context)
        model_used = resolve_ai_model("openai", getattr(cfg, "ai_model", None))
        raw = await _call_openai(api_key, model_used, prompt, http_client=http_client)

        parsed = _parse_json_response(raw)
        parsed["provider"] = "openai"
        parsed["model"] = model_used
        parsed["analyzed_at"] = now_business().isoformat()
        logger.info(
            "Análise IA concluída para anúncio id=%s (provider=openai, model=%s).",
            ad.id,
            model_used,
        )
        return parsed
    finally:
        _release_user_slot(user_id)
