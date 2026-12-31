import logging
from typing import Any, Dict, List, Optional

import httpx

from app.services.ad_spy.providers.base import (
    ProviderConfigError,
    build_meta_library_url,
    normalize_spy_result,
    parse_started_date,
)

logger = logging.getLogger(__name__)

DEFAULT_APIFY_ACTOR = "curious_coder~facebook-ads-library-scraper"


def _parse_apify_item(raw: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    snap = raw.get("snapshot") if isinstance(raw.get("snapshot"), dict) else {}
    ad_id = raw.get("ad_archive_id") or raw.get("adArchiveID") or raw.get("id")
    page_name = raw.get("page_name") or raw.get("pageName") or snap.get("page_name")
    if not ad_id and not page_name:
        return None

    videos = snap.get("videos") if isinstance(snap.get("videos"), list) else []
    images = snap.get("images") if isinstance(snap.get("images"), list) else []
    cards = snap.get("cards") if isinstance(snap.get("cards"), list) else []

    video_url = None
    thumb_url = None
    img_url = None

    if videos and isinstance(videos[0], dict):
        video_url = videos[0].get("video_hd_url") or videos[0].get("video_sd_url")
        thumb_url = videos[0].get("video_preview_image_url")
    if images and isinstance(images[0], dict):
        img_url = images[0].get("original_image_url") or images[0].get("resized_image_url")
    if not video_url and not img_url and cards and isinstance(cards[0], dict):
        video_url = cards[0].get("video_hd_url") or cards[0].get("video_sd_url")
        img_url = cards[0].get("original_image_url") or cards[0].get("resized_image_url")
        thumb_url = thumb_url or cards[0].get("video_preview_image_url")

    body_obj = snap.get("body")
    ad_copy = (
        body_obj.get("text")
        if isinstance(body_obj, dict)
        else (str(body_obj) if body_obj else raw.get("ad_creative_body"))
    )
    headline = snap.get("title") or (cards[0].get("title") if cards and isinstance(cards[0], dict) else None)
    cta = snap.get("cta_text") or (cards[0].get("cta_text") if cards and isinstance(cards[0], dict) else None)
    dest_url = snap.get("link_url") or (cards[0].get("link_url") if cards and isinstance(cards[0], dict) else None)
    page_id = raw.get("page_id") or raw.get("pageID") or snap.get("page_id")
    advertiser = raw.get("advertiser") if isinstance(raw.get("advertiser"), dict) else {}
    ad_lib_info = advertiser.get("ad_library_page_info") if isinstance(advertiser.get("ad_library_page_info"), dict) else {}
    page_info = ad_lib_info.get("page_info") if isinstance(ad_lib_info.get("page_info"), dict) else {}
    ig_handle = (
        snap.get("instagram_actor_name")
        or raw.get("instagram_actor_name")
        or page_info.get("ig_username")
    )

    return normalize_spy_result(
        source_provider="apify",
        external_ad_id=str(ad_id) if ad_id else None,
        page_name=str(page_name or f"Anúncio #{ad_id}"),
        page_id=str(page_id) if page_id else None,
        page_url=snap.get("page_profile_uri") or page_info.get("page_profile_uri"),
        instagram_handle=str(ig_handle) if ig_handle else None,
        media_type="video" if video_url else ("image" if img_url else "unknown"),
        original_media_url=video_url or img_url,
        thumbnail_url=thumb_url or img_url,
        ad_copy=ad_copy,
        headline=headline,
        cta_text=cta,
        destination_url=dest_url,
        started_at=parse_started_date(raw.get("start_date") or raw.get("startDate")),
        variations_count=int(raw.get("collation_count") or raw.get("collationCount") or 1),
    )


async def search_apify_meta_library(
    *,
    token: str,
    actor_id: Optional[str],
    query: str,
    country: str = "BR",
    media_type: str = "all",
    active_only: bool = True,
    language: str = "pt",
    limit: int = 20,
    http_client: Optional[httpx.AsyncClient] = None,
) -> List[Dict[str, Any]]:
    """Executa o Actor da Apify para coletar anúncios da Biblioteca da Meta em JSON limpo."""
    clean_token = (token or "").strip()
    if not clean_token:
        raise ProviderConfigError("Token da Apify não configurado.")

    actor = (actor_id or DEFAULT_APIFY_ACTOR).strip().replace("/", "~")
    lib_url = build_meta_library_url(
        query,
        country=country,
        active_only=active_only,
        media_type=media_type,
        language=language,
    )
    endpoint = f"https://api.apify.com/v2/acts/{actor}/run-sync-get-dataset-items"
    payload = {
        "urls": [{"url": lib_url}],
        "count": max(1, min(limit, 50)),
        "scrapeAdDetails": True,
    }
    headers = {
        "Authorization": f"Bearer {clean_token}",
        "Content-Type": "application/json",
    }

    if http_client is not None:
        resp = await http_client.post(endpoint, json=payload, headers=headers, timeout=60.0)
    else:
        async with httpx.AsyncClient(timeout=65.0) as client:
            resp = await client.post(endpoint, json=payload, headers=headers)

    if resp.status_code == 401:
        raise ProviderConfigError("Token da Apify inválido ou expirado.")
    if resp.status_code >= 400:
        raise RuntimeError(f"Apify retornou HTTP {resp.status_code}.")

    data = resp.json()
    raw_items = data if isinstance(data, list) else (data.get("items") or [])
    results: List[Dict[str, Any]] = []
    for raw in raw_items:
        if not isinstance(raw, dict):
            continue
        parsed = _parse_apify_item(raw)
        if parsed:
            results.append(parsed)
        if len(results) >= limit:
            break
    return results
