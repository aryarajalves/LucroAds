import re
from datetime import date, datetime
from typing import Any, Dict, Optional
from urllib.parse import quote_plus, urlparse

from app.core.timezone import get_business_tz
from app.services.ad_spy.interpreter import (
    compute_scale_metrics,
    detect_ad_language,
    detect_funnel_type,
    detect_offer_category,
)


class ProviderBlockedError(RuntimeError):
    """Levantada quando a Meta bloqueia ou exige verificação/CAPTCHA no modo direto."""


class ProviderConfigError(ValueError):
    """Levantada quando o provedor escolhido não possui credenciais configuradas."""


def build_meta_library_url(
    query: str,
    country: str = "BR",
    active_only: bool = True,
    media_type: str = "all",
    language: str = "pt",
) -> str:
    active_status = "active" if active_only else "all"
    mtype = media_type if media_type in ("video", "image", "all") else "all"
    c = (country or "BR").upper()
    lang_part = ""
    if language and language.lower() in ("pt", "es", "en"):
        lang_part = f"&content_languages[0]={language.lower()}"
    return (
        f"https://www.facebook.com/ads/library/?active_status={active_status}"
        f"&ad_type=all&country={quote_plus(c)}&q={quote_plus(query.strip())}"
        f"&search_type=keyword_unordered&media_type={mtype}{lang_part}"
    )


def parse_started_date(raw_val: Any) -> Optional[date]:
    if raw_val is None or raw_val == "":
        return None
    if isinstance(raw_val, date) and not isinstance(raw_val, datetime):
        return raw_val
    if isinstance(raw_val, (int, float)):
        ts = float(raw_val)
        if ts > 1e12:
            ts = ts / 1000.0
        if ts > 1_000_000_000:
            return datetime.fromtimestamp(ts, tz=get_business_tz()).date()
        return None
    text = str(raw_val).strip()
    if text.isdigit():
        return parse_started_date(int(text))
    for fmt in ("%Y-%m-%d", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%dT%H:%M:%SZ"):
        try:
            return datetime.strptime(text[:19], fmt).date()
        except ValueError:
            continue
    try:
        return datetime.fromisoformat(text.replace("Z", "+00:00")).date()
    except ValueError:
        return None


def _resolve_instagram_url(
    instagram_url: Optional[str],
    instagram_handle: Optional[str],
    destination_url: Optional[str],
) -> Optional[str]:
    if instagram_url and instagram_url.strip().lower().startswith(("http://", "https://")):
        return instagram_url.strip()[:500]
    if instagram_handle:
        handle = instagram_handle.strip().lstrip("@").strip("/")
        if handle and re.fullmatch(r"[A-Za-z0-9._]{1,60}", handle):
            return f"https://www.instagram.com/{handle}/"
    if destination_url:
        parsed = urlparse(destination_url.strip())
        host = (parsed.hostname or "").lower()
        if "instagram.com" in host:
            parts = [p for p in parsed.path.split("/") if p]
            if parts and parts[0].lower() not in ("p", "reel", "reels", "stories", "explore", "accounts"):
                if re.fullmatch(r"[A-Za-z0-9._]{1,60}", parts[0]):
                    return f"https://www.instagram.com/{parts[0]}/"
    return None


def normalize_spy_result(
    *,
    source_provider: str,
    external_ad_id: Optional[str],
    page_name: str,
    page_id: Optional[str] = None,
    page_url: Optional[str] = None,
    instagram_handle: Optional[str] = None,
    instagram_url: Optional[str] = None,
    ad_library_url: Optional[str] = None,
    media_type: str = "unknown",
    original_media_url: Optional[str] = None,
    thumbnail_url: Optional[str] = None,
    ad_copy: Optional[str] = None,
    headline: Optional[str] = None,
    cta_text: Optional[str] = None,
    destination_url: Optional[str] = None,
    started_at: Optional[date] = None,
    variations_count: int = 1,
) -> Dict[str, Any]:
    """Padroniza qualquer anúncio vindo dos provedores já com interpretação de escala e funil."""
    clean_id = str(external_ad_id).strip() if external_ad_id else None
    clean_page_id = str(page_id).strip()[:80] if page_id else None
    resolved_page_url = (page_url or "").strip() or (
        f"https://www.facebook.com/{clean_page_id}" if clean_page_id else None
    )
    resolved_ig_url = _resolve_instagram_url(instagram_url, instagram_handle, destination_url)
    lib_url = ad_library_url or (
        f"https://www.facebook.com/ads/library/?id={clean_id}" if clean_id else None
    )
    active_days, scale_status = compute_scale_metrics(
        started_at=started_at,
        variations_count=variations_count,
    )
    funnel_type = detect_funnel_type(destination_url, ad_copy)
    detected_language = detect_ad_language(headline, ad_copy)
    offer_category = detect_offer_category(
        destination_url,
        ad_copy=ad_copy,
        headline=headline,
        cta_text=cta_text,
        funnel_type=funnel_type,
    )

    return {
        "external_ad_id": clean_id,
        "source_provider": source_provider,
        "page_name": (page_name or "Anunciante Meta").strip()[:180],
        "page_id": clean_page_id,
        "page_url": resolved_page_url,
        "instagram_url": resolved_ig_url,
        "ad_library_url": lib_url,
        "media_type": media_type if media_type in ("video", "image") else "unknown",
        "original_media_url": original_media_url,
        "thumbnail_url": thumbnail_url,
        "ad_copy": (ad_copy or "").strip()[:4000] or None,
        "headline": (headline or "").strip()[:255] or None,
        "cta_text": (cta_text or "").strip()[:80] or None,
        "destination_url": destination_url,
        "funnel_type": funnel_type,
        "offer_category": offer_category,
        "detected_language": detected_language,
        "started_at": started_at.isoformat() if started_at else None,
        "active_days": active_days,
        "variations_count": max(1, int(variations_count or 1)),
        "scale_status": scale_status,
    }
