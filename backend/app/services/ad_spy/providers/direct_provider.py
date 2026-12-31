import json
import logging
import re
from typing import Any, Dict, List, Optional

import httpx

from app.services.ad_spy.providers.base import (
    ProviderBlockedError,
    build_meta_library_url,
    normalize_spy_result,
    parse_started_date,
)

logger = logging.getLogger(__name__)

# Padrões comuns de bloqueio/verificação da Meta (nunca burlamos CAPTCHA/login)
BLOCK_MARKERS = (
    "captcha",
    "checkpoint",
    "login_form",
    "you must log in",
    "você precisa entrar",
    "verify you are human",
)


def _extract_embedded_ads(html_or_json: str, limit: int) -> List[Dict[str, Any]]:
    """Tenta extrair objetos de anúncios públicos presentes na resposta da Biblioteca da Meta."""
    results: List[Dict[str, Any]] = []
    seen_ids: set[str] = set()

    # Caso venha JSON direto (ou prefixado com for (;;);)
    cleaned = html_or_json.strip()
    if cleaned.startswith("for (;;);"):
        cleaned = cleaned[len("for (;;);"):].strip()
    if cleaned.startswith("{"):
        try:
            payload = json.loads(cleaned)
            raw_list = (
                payload.get("payload", {}).get("results")
                or payload.get("results")
                or payload.get("ads")
                or []
            )
            flat: list[dict] = []
            for entry in raw_list:
                if isinstance(entry, list):
                    flat.extend([x for x in entry if isinstance(x, dict)])
                elif isinstance(entry, dict):
                    flat.append(entry)
            for item in flat:
                parsed = _parse_meta_item(item)
                if parsed and parsed.get("external_ad_id") not in seen_ids:
                    if parsed.get("external_ad_id"):
                        seen_ids.add(parsed["external_ad_id"])
                    results.append(parsed)
                    if len(results) >= limit:
                        return results
        except Exception:
            pass

    # Fallback: procurar blocos "ad_archive_id" embutidos em scripts JSON no HTML público
    for match in re.finditer(r'"ad_archive_id"\s*:\s*"(\d{5,30})"', html_or_json):
        ad_id = match.group(1)
        if ad_id in seen_ids:
            continue
        window = html_or_json[max(0, match.start() - 400): match.end() + 1800]
        page_m = re.search(r'"page_name"\s*:\s*"([^"\\]{1,160})"', window)
        body_m = re.search(r'"body"\s*:\s*\{\s*"text"\s*:\s*"([^"\\]{1,1500})"', window)
        title_m = re.search(r'"title"\s*:\s*"([^"\\]{1,200})"', window)
        link_m = re.search(r'"link_url"\s*:\s*"(https?:\\?/\\?/[^"]+)"', window)
        video_m = re.search(r'"video_hd_url"\s*:\s*"(https?:\\?/\\?/[^"]+)"', window) or re.search(
            r'"video_sd_url"\s*:\s*"(https?:\\?/\\?/[^"]+)"', window
        )
        img_m = re.search(r'"original_image_url"\s*:\s*"(https?:\\?/\\?/[^"]+)"', window)
        start_m = re.search(r'"start_date"\s*:\s*(\d{9,13})', window)
        coll_m = re.search(r'"collation_count"\s*:\s*(\d+)', window)

        def _unescape(m: Optional[re.Match[str]]) -> Optional[str]:
            if not m:
                return None
            return m.group(1).replace("\\/", "/").replace("\\n", "\n")

        media_url = _unescape(video_m) or _unescape(img_m)
        media_type = "video" if video_m else ("image" if img_m else "unknown")

        seen_ids.add(ad_id)
        results.append(
            normalize_spy_result(
                source_provider="direct",
                external_ad_id=ad_id,
                page_name=_unescape(page_m) or f"Anúncio #{ad_id}",
                media_type=media_type,
                original_media_url=media_url,
                thumbnail_url=_unescape(img_m),
                ad_copy=_unescape(body_m),
                headline=_unescape(title_m),
                destination_url=_unescape(link_m),
                started_at=parse_started_date(start_m.group(1)) if start_m else None,
                variations_count=int(coll_m.group(1)) if coll_m else 1,
            )
        )
        if len(results) >= limit:
            break

    return results


def _parse_meta_item(item: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    snap = item.get("snapshot") if isinstance(item.get("snapshot"), dict) else {}
    ad_id = item.get("adArchiveID") or item.get("ad_archive_id") or item.get("id")
    page_name = item.get("pageName") or item.get("page_name") or snap.get("page_name")
    if not ad_id and not page_name:
        return None

    videos = snap.get("videos") if isinstance(snap.get("videos"), list) else []
    images = snap.get("images") if isinstance(snap.get("images"), list) else []
    video_url = None
    thumb_url = None
    if videos and isinstance(videos[0], dict):
        video_url = videos[0].get("video_hd_url") or videos[0].get("video_sd_url")
        thumb_url = videos[0].get("video_preview_image_url")
    img_url = None
    if images and isinstance(images[0], dict):
        img_url = images[0].get("original_image_url") or images[0].get("resized_image_url")

    body = snap.get("body")
    ad_copy = body.get("text") if isinstance(body, dict) else (str(body) if body else None)

    return normalize_spy_result(
        source_provider="direct",
        external_ad_id=str(ad_id) if ad_id else None,
        page_name=str(page_name or f"Anúncio #{ad_id}"),
        page_url=snap.get("page_profile_uri"),
        media_type="video" if video_url else ("image" if img_url else "unknown"),
        original_media_url=video_url or img_url,
        thumbnail_url=thumb_url or img_url,
        ad_copy=ad_copy,
        headline=snap.get("title"),
        cta_text=snap.get("cta_text"),
        destination_url=snap.get("link_url"),
        started_at=parse_started_date(item.get("startDate") or item.get("start_date")),
        variations_count=int(item.get("collationCount") or item.get("collation_count") or 1),
    )


async def search_direct_meta_library(
    *,
    query: str,
    country: str = "BR",
    media_type: str = "all",
    active_only: bool = True,
    language: str = "pt",
    limit: int = 20,
    http_client: Optional[httpx.AsyncClient] = None,
) -> List[Dict[str, Any]]:
    """Consulta pública direta da Meta Ad Library sem API paga (respeitando bloqueios anti-bot)."""
    url = build_meta_library_url(
        query, country=country, active_only=active_only, media_type=media_type, language=language
    )
    headers = {
        "User-Agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
        ),
        "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
    }

    if http_client is not None:
        resp = await http_client.get(url, headers=headers, timeout=15.0)
    else:
        async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
            resp = await client.get(url, headers=headers)

    if resp.status_code in (401, 403, 429):
        raise ProviderBlockedError(
            "A Meta limitou a consulta direta deste servidor (HTTP "
            f"{resp.status_code}). Configure Apify (US$ 5 grátis/mês) ou SearchApi.io nos Provedores."
        )
    if resp.status_code >= 400:
        raise ProviderBlockedError(
            f"A Biblioteca da Meta respondeu HTTP {resp.status_code} na consulta direta."
        )

    body = resp.text or ""
    low = body.lower()
    items = _extract_embedded_ads(body, limit=limit)
    if items:
        return items

    if any(marker in low for marker in BLOCK_MARKERS):
        raise ProviderBlockedError(
            "A Meta exigiu verificação/login na consulta direta deste servidor. "
            "Configure Apify (US$ 5 grátis/mês) ou SearchApi.io, ou abra a Biblioteca da Meta no navegador."
        )

    raise ProviderBlockedError(
        "A Meta renderizou a página apenas via JavaScript no servidor (sem dados públicos no HTML). "
        "Configure Apify (US$ 5 grátis/mês) ou SearchApi.io nos Provedores para busca automática completa."
    )
