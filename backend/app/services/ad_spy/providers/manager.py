import logging
from typing import Any, Dict, List, Optional

import httpx
from sqlalchemy.orm import Session

from app.core.timezone import now_business
from app.models import SpyBlockedAdvertiser, SpyProviderSetting
from app.services.ad_spy.ai_analyzer import (
    AI_MODEL_BY_ID,
    AI_MODELS_CATALOG,
    get_effective_openai_api_key,
    resolve_ai_model,
)
from app.services.ad_spy.providers.apify_provider import (
    DEFAULT_APIFY_ACTOR,
    search_apify_meta_library,
)
from app.services.ad_spy.providers.base import (
    ProviderBlockedError,
    ProviderConfigError,
    build_meta_library_url,
)
from app.services.ad_spy.providers.direct_provider import search_direct_meta_library
from app.services.ad_spy.providers.searchapi_provider import search_searchapi_meta_library

logger = logging.getLogger(__name__)


def _mask_secret(value: Optional[str]) -> Optional[str]:
    if not value or not value.strip():
        return None
    clean = value.strip()
    if len(clean) <= 8:
        return "****"
    return f"{clean[:4]}****{clean[-4:]}"


def get_or_create_spy_settings(db: Session) -> SpyProviderSetting:
    cfg = db.query(SpyProviderSetting).first()
    if not cfg:
        cfg = SpyProviderSetting(
            preferred_provider="direct",
            apify_actor_id=DEFAULT_APIFY_ACTOR,
        )
        db.add(cfg)
        db.commit()
        db.refresh(cfg)
    return cfg


def serialize_spy_settings(cfg: SpyProviderSetting) -> Dict[str, Any]:
    ai_mod = resolve_ai_model("openai", getattr(cfg, "ai_model", None))
    env_openai_key = get_effective_openai_api_key()
    return {
        "preferred_provider": cfg.preferred_provider or "direct",
        "apify_actor_id": cfg.apify_actor_id or DEFAULT_APIFY_ACTOR,
        "has_apify_token": bool(cfg.apify_token and cfg.apify_token.strip()),
        "masked_apify_token": _mask_secret(cfg.apify_token),
        "has_searchapi_key": bool(cfg.searchapi_key and cfg.searchapi_key.strip()),
        "masked_searchapi_key": _mask_secret(cfg.searchapi_key),
        "ai_provider": "openai",
        "ai_model": ai_mod,
        "has_ai_api_key": bool(env_openai_key),
        "masked_ai_api_key": _mask_secret(env_openai_key),
        "ai_models_catalog": AI_MODELS_CATALOG,
        "updated_at": cfg.updated_at.isoformat() if cfg.updated_at else None,
    }


def update_spy_settings(
    db: Session,
    *,
    preferred_provider: Optional[str] = None,
    apify_token: Optional[str] = None,
    clear_apify_token: bool = False,
    apify_actor_id: Optional[str] = None,
    searchapi_key: Optional[str] = None,
    clear_searchapi_key: bool = False,
    ai_provider: Optional[str] = None,
    ai_model: Optional[str] = None,
    ai_api_key: Optional[str] = None,
    clear_ai_api_key: bool = False,
) -> SpyProviderSetting:
    cfg = get_or_create_spy_settings(db)
    if preferred_provider in ("direct", "apify", "searchapi"):
        cfg.preferred_provider = preferred_provider
    if clear_apify_token:
        cfg.apify_token = None
    elif apify_token is not None and apify_token.strip():
        cfg.apify_token = apify_token.strip()
    if apify_actor_id is not None:
        cfg.apify_actor_id = apify_actor_id.strip() or DEFAULT_APIFY_ACTOR
    if clear_searchapi_key:
        cfg.searchapi_key = None
    elif searchapi_key is not None and searchapi_key.strip():
        cfg.searchapi_key = searchapi_key.strip()
    if ai_model and ai_model in AI_MODEL_BY_ID:
        cfg.ai_model = ai_model
        cfg.ai_provider = AI_MODEL_BY_ID[ai_model]["provider"]
    elif ai_provider in ("gemini", "openai"):
        cfg.ai_provider = ai_provider
        cfg.ai_model = resolve_ai_model(ai_provider, cfg.ai_model)
    if clear_ai_api_key:
        cfg.ai_api_key = None
    elif ai_api_key is not None and ai_api_key.strip():
        cfg.ai_api_key = ai_api_key.strip()
    cfg.updated_at = now_business()
    db.commit()
    db.refresh(cfg)
    return cfg


async def _call_single_provider(
    provider: str,
    cfg: SpyProviderSetting,
    *,
    query: str,
    country: str,
    media_type: str,
    active_only: bool,
    language: str,
    limit: int,
    http_client: Optional[httpx.AsyncClient] = None,
) -> List[Dict[str, Any]]:
    if provider == "direct":
        return await search_direct_meta_library(
            query=query,
            country=country,
            media_type=media_type,
            active_only=active_only,
            language=language,
            limit=limit,
            http_client=http_client,
        )
    if provider == "apify":
        return await search_apify_meta_library(
            token=cfg.apify_token or "",
            actor_id=cfg.apify_actor_id,
            query=query,
            country=country,
            media_type=media_type,
            active_only=active_only,
            language=language,
            limit=limit,
            http_client=http_client,
        )
    if provider == "searchapi":
        return await search_searchapi_meta_library(
            api_key=cfg.searchapi_key or "",
            query=query,
            country=country,
            media_type=media_type,
            active_only=active_only,
            language=language,
            limit=limit,
            http_client=http_client,
        )
    raise ProviderConfigError(f"Provedor desconhecido: {provider}")


async def search_ads_multi_provider(
    db: Session,
    *,
    query: str,
    country: str = "BR",
    media_type: str = "all",
    active_only: bool = True,
    only_scaling: bool = False,
    min_active_days: int = 0,
    language: str = "pt",
    offer_category: str = "all",
    provider_override: str = "auto",
    limit: int = 20,
    http_client: Optional[httpx.AsyncClient] = None,
) -> Dict[str, Any]:
    """Busca anúncios na Meta Ad Library usando o provedor escolhido com fallback automático."""
    cfg = get_or_create_spy_settings(db)
    meta_library_url = build_meta_library_url(
        query,
        country=country,
        active_only=active_only,
        media_type=media_type,
        language=language,
    )

    if provider_override in ("direct", "apify", "searchapi"):
        candidates = [provider_override]
    else:
        pref = cfg.preferred_provider or "direct"
        candidates = [pref]
        for fb in ("searchapi", "apify", "direct"):
            if fb in candidates:
                continue
            if fb == "searchapi" and not (cfg.searchapi_key and cfg.searchapi_key.strip()):
                continue
            if fb == "apify" and not (cfg.apify_token and cfg.apify_token.strip()):
                continue
            candidates.append(fb)

    blocked_rows = db.query(
        SpyBlockedAdvertiser.normalized_name,
        SpyBlockedAdvertiser.page_id,
    ).all()
    blocked_names = {r[0] for r in blocked_rows if r[0]}
    blocked_page_ids = {r[1] for r in blocked_rows if r[1]}

    has_post_filters = (
        only_scaling
        or min_active_days > 0
        or bool(blocked_names or blocked_page_ids)
        or (language and language != "all")
        or (offer_category and offer_category != "all")
    )
    fetch_limit = min(50, max(limit, 40)) if has_post_filters else limit

    fallback_notice: Optional[str] = None
    last_error: Optional[str] = None

    for idx, prov in enumerate(candidates):
        try:
            items = await _call_single_provider(
                prov,
                cfg,
                query=query,
                country=country,
                media_type=media_type,
                active_only=active_only,
                language=language,
                limit=fetch_limit,
                http_client=http_client,
            )
            total_raw = len(items)
            blocked_filtered_count = 0
            if blocked_names or blocked_page_ids:
                kept = []
                for it in items:
                    norm_name = (it.get("page_name") or "").strip().lower()
                    pid = (it.get("page_id") or "").strip()
                    if (norm_name and norm_name in blocked_names) or (pid and pid in blocked_page_ids):
                        blocked_filtered_count += 1
                        continue
                    kept.append(it)
                items = kept
            if language and language != "all":
                lang_low = language.lower()
                items = [
                    it
                    for it in items
                    if it.get("detected_language") in (lang_low, "unknown", None)
                ]
            if min_active_days > 0:
                filtered_days = []
                for it in items:
                    if int(it.get("active_days") or 0) >= min_active_days:
                        it["scale_status"] = "scaling"
                        filtered_days.append(it)
                items = filtered_days
            elif only_scaling:
                items = [it for it in items if it.get("scale_status") == "scaling"]
            if offer_category and offer_category != "all":
                items = [it for it in items if it.get("offer_category") == offer_category]
            items = items[:limit]
            return {
                "items": items,
                "total": len(items),
                "total_before_filters": total_raw,
                "blocked_filtered_count": blocked_filtered_count,
                "provider_used": prov,
                "fallback_notice": fallback_notice if idx > 0 else None,
                "blocked_reason": None,
                "meta_library_url": meta_library_url,
            }
        except (ProviderBlockedError, ProviderConfigError, Exception) as exc:
            last_error = str(exc)
            logger.info("Provedor Espião '%s' não retornou resultados: %s", prov, exc)
            if idx == 0 and len(candidates) > 1:
                fallback_notice = (
                    f"Provedor '{prov}' indisponível ({exc}). Fallback automático aplicado."
                )

    return {
        "items": [],
        "total": 0,
        "provider_used": candidates[-1] if candidates else "direct",
        "fallback_notice": fallback_notice,
        "blocked_reason": last_error or "Não foi possível obter resultados da Biblioteca da Meta.",
        "meta_library_url": meta_library_url,
    }
