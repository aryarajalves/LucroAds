import logging
from typing import Any, Dict, Optional

import httpx
from sqlalchemy.orm import Session

from app.core.timezone import now_business
from app.models import SpyCompetitor
from app.services.ad_spy.providers.base import build_meta_library_url
from app.services.ad_spy.providers.manager import search_ads_multi_provider

logger = logging.getLogger(__name__)


def serialize_competitor(comp: SpyCompetitor) -> Dict[str, Any]:
    return {
        "id": comp.id,
        "name": comp.name,
        "search_query": comp.search_query,
        "page_id": comp.page_id,
        "page_url": comp.page_url,
        "country": comp.country,
        "notes": comp.notes,
        "is_active": bool(comp.is_active),
        "active_ads_count": int(comp.active_ads_count or 0),
        "scaling_ads_count": int(comp.scaling_ads_count or 0),
        "last_status": comp.last_status or "pending",
        "last_error": comp.last_error,
        "last_checked_at": comp.last_checked_at.isoformat() if comp.last_checked_at else None,
        "meta_library_url": build_meta_library_url(
            comp.search_query or comp.name,
            country=comp.country or "BR",
            active_only=True,
        ),
        "created_at": comp.created_at.isoformat() if comp.created_at else None,
    }


async def check_competitor_now(
    db: Session,
    comp: SpyCompetitor,
    http_client: Optional[httpx.AsyncClient] = None,
) -> Dict[str, Any]:
    """Varre os anúncios ativos de um concorrente usando o motor multi-provedor."""
    search_res = await search_ads_multi_provider(
        db,
        query=comp.search_query or comp.name,
        country=comp.country or "BR",
        media_type="all",
        active_only=True,
        only_scaling=False,
        provider_override="auto",
        limit=25,
        http_client=http_client,
    )
    items = search_res.get("items") or []
    scaling = sum(1 for it in items if it.get("scale_status") == "scaling")

    comp.last_checked_at = now_business()
    if search_res.get("blocked_reason") and not items:
        comp.last_status = "blocked"
        comp.last_error = str(search_res["blocked_reason"])[:500]
    else:
        comp.last_status = "ok"
        comp.last_error = None
        comp.active_ads_count = len(items)
        comp.scaling_ads_count = scaling
    comp.updated_at = now_business()
    db.commit()
    db.refresh(comp)

    logger.info(
        "Radar verificou concorrente id=%s (%s): status=%s ativos=%d escalando=%d",
        comp.id,
        comp.name,
        comp.last_status,
        comp.active_ads_count,
        comp.scaling_ads_count,
    )
    return {
        "competitor": serialize_competitor(comp),
        "search_result": search_res,
    }
