import logging
from typing import Any, Dict, List, Optional

import httpx

from app.services.ad_spy.providers.base import (
    ProviderConfigError,
    normalize_spy_result,
    parse_started_date,
)

logger = logging.getLogger(__name__)


def _parse_searchapi_item(raw: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    snap = raw.get("snapshot") if isinstance(raw.get("snapshot"), dict) else {}
    ad_id = raw.get("ad_archive_id") or raw.get("id")
    page_name = raw.get("page_name") or snap.get("page_name")
    if not ad_id and not page_name:
        return None

    videos = snap.get("videos") if isinstance(snap.get("videos"), list) else []
    images = snap.get("images") if isinstance(snap.get("images"), list) else []
    video_url = None
    thumb_url = None
    img_url = None
    if videos and isinstance(videos[0], dict):
        video_url = videos[0].get("video_hd_url") or videos[0].get("video_sd_url")
        thumb_url = videos[0].get("video_preview_image_url")
    if images and isinstance(images[0], dict):
        img_url = images[0].get("original_image_url") or images[0].get("resized_image_url")

    body_obj = snap.get("body")
    ad_copy = body_obj.get("text") if isinstance(body_obj, dict) else (str(body_obj) if body_obj else None)

    page_id = raw.get("page_id") or snap.get("page_id")
    ig_handle = snap.get("instagram_actor_name") or raw.get("instagram_actor_name")

    return normalize_spy_result(
        source_provider="searchapi",
        external_ad_id=str(ad_id) if ad_id else None,
        page_name=str(page_name or f"Anúncio #{ad_id}"),
        page_id=str(page_id) if page_id else None,
        page_url=snap.get("page_profile_uri"),
        instagram_handle=str(ig_handle) if ig_handle else None,
        media_type="video" if video_url else ("image" if img_url else "unknown"),
        original_media_url=video_url or img_url,
        thumbnail_url=thumb_url or img_url,
        ad_copy=ad_copy,
        headline=snap.get("title"),
        cta_text=snap.get("cta_text"),
        destination_url=snap.get("link_url"),
        started_at=parse_started_date(raw.get("start_date")),
        variations_count=int(raw.get("collation_count") or 1),
    )


async def search_searchapi_meta_library(
    *,
    api_key: str,
    query: str,
    country: str = "BR",
    media_type: str = "all",
    active_only: bool = True,
    language: str = "pt",
    limit: int = 20,
    http_client: Optional[httpx.AsyncClient] = None,
) -> List[Dict[str, Any]]:
    """Consulta rápida (2-4s) na SearchApi.io (engine=meta_ad_library)."""
    clean_key = (api_key or "").strip()
    if not clean_key:
        raise ProviderConfigError("Chave da SearchApi.io não configurada.")

    params = {
        "engine": "meta_ad_library",
        "q": query.strip(),
        "country": (country or "BR").upper(),
        "active_status": "active" if active_only else "all",
        "media_type": media_type if media_type in ("video", "image", "all") else "all",
    }
    if language and language.lower() in ("pt", "es", "en"):
        params["content_languages"] = language.lower()
    headers = {"Authorization": f"Bearer {clean_key}"}

    if http_client is not None:
        resp = await http_client.get(
            "https://www.searchapi.io/api/v1/search",
            params=params,
            headers=headers,
            timeout=20.0,
        )
    else:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.get(
                "https://www.searchapi.io/api/v1/search",
                params=params,
                headers=headers,
            )

    if resp.status_code == 401:
        raise ProviderConfigError("API Key da SearchApi.io inválida ou expirada.")
    if resp.status_code >= 400:
        raise RuntimeError(f"SearchApi.io retornou HTTP {resp.status_code}.")

    data = resp.json()
    raw_ads = data.get("ads") or []
    results: List[Dict[str, Any]] = []
    for raw in raw_ads:
        if not isinstance(raw, dict):
            continue
        parsed = _parse_searchapi_item(raw)
        if parsed:
            results.append(parsed)
        if len(results) >= limit:
            break
    return results
