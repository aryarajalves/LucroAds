import logging
import math
from datetime import date
from typing import Any, Dict, List, Literal, Optional
from urllib.parse import urlparse

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_admin
from app.core.security import decode_access_token
from app.core.timezone import now_business
from app.db.session import get_db
from app.models import SpyCollection, SpyCompetitor, SpySavedAd, User
from app.services.ad_spy import (
    compute_scale_metrics,
    delete_stored_media,
    detect_funnel_type,
    extract_ad_id_from_library_url,
    read_stored_media,
    store_remote_media,
)
from app.services.ad_spy.ai_analyzer import (
    AiConfigError,
    AiRateLimitError,
    analyze_spy_ad_with_ai,
)
from app.services.ad_spy.competitor_radar import check_competitor_now, serialize_competitor
from app.services.ad_spy.funnel_capture import capture_funnel_snapshot
from app.services.ad_spy.transcriber import transcribe_spy_ad_video
from app.services.ad_spy.providers import (
    get_or_create_spy_settings,
    search_ads_multi_provider,
    serialize_spy_settings,
    update_spy_settings,
)
from app.services.backup_service import is_b2_configured
from app.services.infra_monitor import validate_safe_webhook_url

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/spy", tags=["Espião de Anúncios"])

VALID_COLORS = {"blue", "emerald", "purple", "amber", "rose", "slate"}


def _clean_http_url(value: Optional[str]) -> Optional[str]:
    if not value or not value.strip():
        return None
    v = value.strip()
    if not v.lower().startswith(("http://", "https://")):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="URLs devem iniciar com http:// ou https://.",
        )
    return v[:4000]


def _serialize_collection(col: SpyCollection, ads_count: int = 0) -> Dict[str, Any]:
    return {
        "id": col.id,
        "name": col.name,
        "description": col.description,
        "color": col.color,
        "ads_count": ads_count,
        "created_at": col.created_at.isoformat() if col.created_at else None,
    }


def _serialize_ad(ad: SpySavedAd, collection_name: Optional[str] = None) -> Dict[str, Any]:
    return {
        "id": ad.id,
        "collection_id": ad.collection_id,
        "collection_name": collection_name,
        "external_ad_id": ad.external_ad_id,
        "source_provider": ad.source_provider,
        "page_name": ad.page_name,
        "page_url": ad.page_url,
        "ad_library_url": ad.ad_library_url,
        "media_type": ad.media_type,
        "original_media_url": ad.original_media_url,
        "storage_backend": ad.storage_backend,
        "has_stored_media": bool(ad.stored_media_key and ad.storage_backend != "none"),
        "stored_media_endpoint": (
            f"/api/spy/ads/{ad.id}/media"
            if ad.stored_media_key and ad.storage_backend != "none"
            else None
        ),
        "thumbnail_url": ad.thumbnail_url,
        "ad_copy": ad.ad_copy,
        "headline": ad.headline,
        "cta_text": ad.cta_text,
        "destination_url": ad.destination_url,
        "funnel_type": ad.funnel_type,
        "started_at": ad.started_at.isoformat() if ad.started_at else None,
        "active_days": int(ad.active_days or 0),
        "variations_count": int(ad.variations_count or 1),
        "scale_status": ad.scale_status,
        "notes": ad.notes,
        "tags": list(ad.tags_json or []),
        "has_ai_analysis": bool(ad.ai_analysis_json),
        "ai_analysis": ad.ai_analysis_json,
        "has_funnel_snapshot": bool(ad.funnel_snapshot_json),
        "funnel_snapshot": ad.funnel_snapshot_json,
        "has_transcript": bool(ad.transcript_json),
        "transcript": ad.transcript_json,
        "created_at": ad.created_at.isoformat() if ad.created_at else None,
    }


class SpyCollectionPayload(BaseModel):
    name: str = Field(..., min_length=2, max_length=80)
    description: Optional[str] = Field(None, max_length=255)
    color: str = Field("blue", max_length=20)


class SpySaveAdPayload(BaseModel):
    collection_id: Optional[int] = None
    source_provider: Literal["manual", "direct", "apify", "searchapi"] = "manual"
    external_ad_id: Optional[str] = Field(None, max_length=120)
    page_name: str = Field(..., min_length=1, max_length=180)
    page_url: Optional[str] = Field(None, max_length=2000)
    ad_library_url: Optional[str] = Field(None, max_length=2000)
    media_type: Literal["video", "image", "unknown"] = "video"
    original_media_url: Optional[str] = Field(None, max_length=4000)
    thumbnail_url: Optional[str] = Field(None, max_length=4000)
    ad_copy: Optional[str] = Field(None, max_length=6000)
    headline: Optional[str] = Field(None, max_length=500)
    cta_text: Optional[str] = Field(None, max_length=120)
    destination_url: Optional[str] = Field(None, max_length=4000)
    started_at: Optional[date] = None
    variations_count: int = Field(1, ge=1, le=5000)
    notes: Optional[str] = Field(None, max_length=2000)
    tags: List[str] = Field(default_factory=list, max_length=12)
    download_media: bool = True
    capture_funnel: bool = True


class SpyUpdateAdPayload(BaseModel):
    collection_id: Optional[int] = None
    page_name: Optional[str] = Field(None, min_length=1, max_length=180)
    ad_copy: Optional[str] = Field(None, max_length=4000)
    headline: Optional[str] = Field(None, max_length=255)
    destination_url: Optional[str] = Field(None, max_length=1000)
    started_at: Optional[date] = None
    variations_count: Optional[int] = Field(None, ge=1, le=5000)
    notes: Optional[str] = Field(None, max_length=2000)
    tags: Optional[List[str]] = Field(None, max_length=12)


@router.get("/collections")
def list_spy_collections(
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    q = db.query(SpyCollection)
    total = q.count()
    total_pages = max(1, math.ceil(total / limit)) if total > 0 else 1
    rows = (
        q.order_by(SpyCollection.name.asc(), SpyCollection.id.asc())
        .offset((page - 1) * limit)
        .limit(limit)
        .all()
    )
    counts_raw = (
        db.query(SpySavedAd.collection_id, func.count(SpySavedAd.id))
        .group_by(SpySavedAd.collection_id)
        .all()
    )
    counts = {cid: int(cnt) for cid, cnt in counts_raw if cid is not None}
    return {
        "items": [_serialize_collection(c, counts.get(c.id, 0)) for c in rows],
        "total": total,
        "page": page,
        "limit": limit,
        "total_pages": total_pages,
    }


@router.post("/collections", status_code=status.HTTP_201_CREATED)
def create_spy_collection(
    payload: SpyCollectionPayload,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    color = payload.color if payload.color in VALID_COLORS else "blue"
    col = SpyCollection(
        name=payload.name.strip(),
        description=(payload.description or "").strip() or None,
        color=color,
    )
    db.add(col)
    db.commit()
    db.refresh(col)
    logger.info("Pasta do Espião criada: id=%s nome='%s'", col.id, col.name)
    return {"item": _serialize_collection(col, 0)}


@router.delete("/collections/{collection_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_spy_collection(
    collection_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> None:
    col = db.query(SpyCollection).filter(SpyCollection.id == collection_id).first()
    if not col:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pasta não encontrada.")
    # Desvincula anúncios em vez de apagá-los
    db.query(SpySavedAd).filter(SpySavedAd.collection_id == collection_id).update(
        {"collection_id": None}
    )
    db.delete(col)
    db.commit()
    logger.info("Pasta do Espião excluída: id=%s", collection_id)


@router.get("/ads")
def list_spy_ads(
    collection_id: Optional[int] = Query(None),
    search: Optional[str] = Query(None, max_length=120),
    media_type: Optional[str] = Query(None, max_length=20),
    scale_status: Optional[str] = Query(None, max_length=20),
    funnel_type: Optional[str] = Query(None, max_length=30),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    q = db.query(SpySavedAd)
    if collection_id is not None:
        q = q.filter(SpySavedAd.collection_id == collection_id)
    if search and search.strip():
        like = f"%{search.strip()}%"
        q = q.filter(
            SpySavedAd.page_name.ilike(like)
            | SpySavedAd.ad_copy.ilike(like)
            | SpySavedAd.headline.ilike(like)
            | SpySavedAd.notes.ilike(like)
        )
    if media_type and media_type.lower() != "all":
        q = q.filter(SpySavedAd.media_type == media_type.lower())
    if scale_status and scale_status.lower() != "all":
        q = q.filter(SpySavedAd.scale_status == scale_status.lower())
    if funnel_type and funnel_type.lower() != "all":
        q = q.filter(SpySavedAd.funnel_type == funnel_type.lower())

    total = q.count()
    total_pages = max(1, math.ceil(total / limit)) if total > 0 else 1
    rows = (
        q.order_by(SpySavedAd.created_at.desc(), SpySavedAd.id.desc())
        .offset((page - 1) * limit)
        .limit(limit)
        .all()
    )

    col_ids = {r.collection_id for r in rows if r.collection_id is not None}
    col_names: Dict[int, str] = {}
    if col_ids:
        for cid, cname in (
            db.query(SpyCollection.id, SpyCollection.name)
            .filter(SpyCollection.id.in_(col_ids))
            .all()
        ):
            col_names[cid] = cname

    scaling_count = db.query(func.count(SpySavedAd.id)).filter(SpySavedAd.scale_status == "scaling").scalar() or 0
    total_all = db.query(func.count(SpySavedAd.id)).scalar() or 0

    return {
        "items": [_serialize_ad(r, col_names.get(r.collection_id) if r.collection_id else None) for r in rows],
        "total": total,
        "page": page,
        "limit": limit,
        "total_pages": total_pages,
        "summary": {
            "total_saved": int(total_all),
            "scaling_count": int(scaling_count),
            "b2_configured": is_b2_configured(),
        },
    }


@router.post("/ads", status_code=status.HTTP_201_CREATED)
async def create_spy_ad(
    payload: SpySaveAdPayload,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    if payload.collection_id is not None:
        col = db.query(SpyCollection).filter(SpyCollection.id == payload.collection_id).first()
        if not col:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pasta selecionada não encontrada.")

    page_url = _clean_http_url(payload.page_url)
    ad_library_url = _clean_http_url(payload.ad_library_url)
    original_media_url = _clean_http_url(payload.original_media_url)
    thumbnail_url = _clean_http_url(payload.thumbnail_url)
    destination_url = _clean_http_url(payload.destination_url)

    external_id = (payload.external_ad_id or "").strip() or extract_ad_id_from_library_url(ad_library_url)
    funnel_type = detect_funnel_type(destination_url, payload.ad_copy)
    active_days, scale_status = compute_scale_metrics(
        started_at=payload.started_at,
        variations_count=payload.variations_count,
    )

    storage_backend = "none"
    stored_media_key: Optional[str] = None
    media_type = payload.media_type
    media_warning: Optional[str] = None

    if payload.download_media and original_media_url:
        try:
            storage_backend, stored_media_key, detected_type = await store_remote_media(original_media_url)
            if detected_type in ("video", "image"):
                media_type = detected_type
        except Exception as exc:
            media_warning = str(exc)
            logger.warning("Anúncio salvo sem backup de mídia (%s): %s", payload.page_name, exc)

    funnel_snapshot: Optional[Dict[str, Any]] = None
    funnel_warning: Optional[str] = None
    if payload.capture_funnel and destination_url:
        try:
            funnel_snapshot = await capture_funnel_snapshot(destination_url)
        except Exception as exc:
            funnel_warning = str(exc)
            logger.warning("Anúncio salvo sem snapshot do funil (%s): %s", payload.page_name, exc)

    clean_tags = [t.strip()[:30] for t in payload.tags if t and t.strip()][:12]

    ad = SpySavedAd(
        collection_id=payload.collection_id,
        external_ad_id=external_id,
        source_provider=payload.source_provider,
        page_name=payload.page_name.strip(),
        page_url=page_url,
        ad_library_url=ad_library_url,
        media_type=media_type,
        original_media_url=original_media_url,
        stored_media_key=stored_media_key,
        storage_backend=storage_backend,
        thumbnail_url=thumbnail_url,
        ad_copy=(payload.ad_copy or "").strip() or None,
        headline=(payload.headline or "").strip() or None,
        cta_text=(payload.cta_text or "").strip() or None,
        destination_url=destination_url,
        funnel_type=funnel_type,
        started_at=payload.started_at,
        active_days=active_days,
        variations_count=payload.variations_count,
        scale_status=scale_status,
        notes=(payload.notes or "").strip() or None,
        tags_json=clean_tags,
        funnel_snapshot_json=funnel_snapshot,
    )
    db.add(ad)
    db.commit()
    db.refresh(ad)

    col_name = None
    if ad.collection_id:
        col_obj = db.query(SpyCollection).filter(SpyCollection.id == ad.collection_id).first()
        col_name = col_obj.name if col_obj else None

    logger.info(
        "Anúncio salvo no Espião: id=%s page='%s' scale=%s funnel=%s storage=%s",
        ad.id,
        ad.page_name,
        ad.scale_status,
        ad.funnel_type,
        ad.storage_backend,
    )
    return {
        "item": _serialize_ad(ad, col_name),
        "media_warning": media_warning,
        "funnel_warning": funnel_warning,
    }


@router.patch("/ads/{ad_id}")
def update_spy_ad(
    ad_id: int,
    payload: SpyUpdateAdPayload,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    ad = db.query(SpySavedAd).filter(SpySavedAd.id == ad_id).first()
    if not ad:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Anúncio não encontrado.")

    data = payload.model_dump(exclude_unset=True)
    if "collection_id" in data:
        if data["collection_id"] is not None:
            exists = db.query(SpyCollection).filter(SpyCollection.id == data["collection_id"]).first()
            if not exists:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pasta não encontrada.")
        ad.collection_id = data["collection_id"]
    if "page_name" in data and data["page_name"]:
        ad.page_name = data["page_name"].strip()
    if "ad_copy" in data:
        ad.ad_copy = (data["ad_copy"] or "").strip() or None
    if "headline" in data:
        ad.headline = (data["headline"] or "").strip() or None
    if "destination_url" in data:
        ad.destination_url = _clean_http_url(data["destination_url"])
    if "started_at" in data:
        ad.started_at = data["started_at"]
    if "variations_count" in data and data["variations_count"] is not None:
        ad.variations_count = int(data["variations_count"])
    if "notes" in data:
        ad.notes = (data["notes"] or "").strip() or None
    if "tags" in data and data["tags"] is not None:
        ad.tags_json = [t.strip()[:30] for t in data["tags"] if t and t.strip()][:12]

    ad.funnel_type = detect_funnel_type(ad.destination_url, ad.ad_copy)
    ad.active_days, ad.scale_status = compute_scale_metrics(
        started_at=ad.started_at,
        variations_count=ad.variations_count,
    )
    ad.updated_at = now_business()
    db.commit()
    db.refresh(ad)

    col_name = None
    if ad.collection_id:
        col_obj = db.query(SpyCollection).filter(SpyCollection.id == ad.collection_id).first()
        col_name = col_obj.name if col_obj else None
    return {"item": _serialize_ad(ad, col_name)}


@router.delete("/ads/{ad_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_spy_ad(
    ad_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> None:
    ad = db.query(SpySavedAd).filter(SpySavedAd.id == ad_id).first()
    if not ad:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Anúncio não encontrado.")
    delete_stored_media(ad.storage_backend, ad.stored_media_key)
    db.delete(ad)
    db.commit()
    logger.info("Anúncio removido do Espião: id=%s", ad_id)


@router.get("/ads/{ad_id}/media")
def get_spy_ad_media(
    ad_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Response:
    ad = db.query(SpySavedAd).filter(SpySavedAd.id == ad_id).first()
    if not ad or not ad.stored_media_key or ad.storage_backend == "none":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Mídia não encontrada.")
    try:
        content, content_type = read_stored_media(ad.storage_backend, ad.stored_media_key)
    except FileNotFoundError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Arquivo de mídia indisponível.")
    except Exception as exc:
        logger.error("Erro ao ler mídia do Espião id=%s: %s", ad_id, exc)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Erro ao carregar mídia.")
    return Response(
        content=content,
        media_type=content_type,
        headers={"Cache-Control": "private, max-age=3600"},
    )


class SpySearchPayload(BaseModel):
    query: str = Field(..., min_length=2, max_length=120)
    country: str = Field("BR", min_length=2, max_length=4)
    media_type: Literal["all", "video", "image"] = "all"
    active_only: bool = True
    only_scaling: bool = False
    min_active_days: int = Field(0, ge=0, le=3650)
    language: Literal["all", "pt", "es", "en"] = "pt"
    offer_category: Literal["all", "infoproduto", "ecommerce", "app", "instagram", "whatsapp", "outro"] = "all"
    provider: Literal["auto", "direct", "apify", "searchapi"] = "auto"
    limit: int = Field(20, ge=1, le=50)


class SpyProviderSettingsPayload(BaseModel):
    preferred_provider: Optional[Literal["direct", "apify", "searchapi"]] = None
    apify_token: Optional[str] = Field(None, max_length=255)
    clear_apify_token: bool = False
    apify_actor_id: Optional[str] = Field(None, max_length=180)
    searchapi_key: Optional[str] = Field(None, max_length=255)
    clear_searchapi_key: bool = False
    ai_provider: Optional[Literal["gemini", "openai"]] = None
    ai_model: Optional[str] = Field(None, max_length=80)
    ai_api_key: Optional[str] = Field(None, max_length=255)
    clear_ai_api_key: bool = False


class SpyAiAnalyzePayload(BaseModel):
    product_context: Optional[str] = Field(None, max_length=300)
    force_refresh: bool = False


@router.get("/settings")
def get_spy_provider_settings(
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
) -> Dict[str, Any]:
    cfg = get_or_create_spy_settings(db)
    return {"settings": serialize_spy_settings(cfg)}


@router.put("/settings")
def put_spy_provider_settings(
    payload: SpyProviderSettingsPayload,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
) -> Dict[str, Any]:
    cfg = update_spy_settings(
        db,
        preferred_provider=payload.preferred_provider,
        apify_token=payload.apify_token,
        clear_apify_token=payload.clear_apify_token,
        apify_actor_id=payload.apify_actor_id,
        searchapi_key=payload.searchapi_key,
        clear_searchapi_key=payload.clear_searchapi_key,
        ai_provider=payload.ai_provider,
        ai_model=payload.ai_model,
        ai_api_key=payload.ai_api_key,
        clear_ai_api_key=payload.clear_ai_api_key,
    )
    logger.info("Configurações de provedores do Espião atualizadas: preferred=%s", cfg.preferred_provider)
    return {"settings": serialize_spy_settings(cfg)}


@router.post("/search")
async def search_spy_ads(
    payload: SpySearchPayload,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    return await search_ads_multi_provider(
        db,
        query=payload.query,
        country=payload.country,
        media_type=payload.media_type,
        active_only=payload.active_only,
        only_scaling=payload.only_scaling,
        min_active_days=payload.min_active_days,
        language=payload.language,
        offer_category=payload.offer_category,
        provider_override=payload.provider,
        limit=payload.limit,
    )


@router.post("/ads/{ad_id}/analyze")
async def analyze_spy_ad(
    ad_id: int,
    payload: SpyAiAnalyzePayload,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    ad = db.query(SpySavedAd).filter(SpySavedAd.id == ad_id).first()
    if not ad:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Anúncio não encontrado.")

    if ad.ai_analysis_json and not payload.force_refresh:
        return {"analysis": ad.ai_analysis_json, "from_cache": True}

    cfg = get_or_create_spy_settings(db)
    try:
        result = await analyze_spy_ad_with_ai(
            user_id=current_user.id,
            ad=ad,
            cfg=cfg,
            product_context=payload.product_context,
        )
    except AiConfigError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except AiRateLimitError as exc:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=str(exc))
    except Exception as exc:
        logger.error("Erro ao analisar criativo id=%s com IA: %s", ad_id, exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Falha ao consultar a IA: {exc}",
        )

    ad.ai_analysis_json = result
    ad.updated_at = now_business()
    db.commit()
    db.refresh(ad)
    return {"analysis": result, "from_cache": False}


class SpyCompetitorPayload(BaseModel):
    name: str = Field(..., min_length=2, max_length=160)
    search_query: Optional[str] = Field(None, max_length=160)
    page_id: Optional[str] = Field(None, max_length=80)
    page_url: Optional[str] = Field(None, max_length=500)
    country: str = Field("BR", min_length=2, max_length=4)
    notes: Optional[str] = Field(None, max_length=500)


@router.get("/competitors")
def list_spy_competitors(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    q = db.query(SpyCompetitor)
    total = q.count()
    total_pages = max(1, math.ceil(total / limit)) if total > 0 else 1
    rows = (
        q.order_by(SpyCompetitor.is_active.desc(), SpyCompetitor.created_at.desc(), SpyCompetitor.id.desc())
        .offset((page - 1) * limit)
        .limit(limit)
        .all()
    )
    return {
        "items": [serialize_competitor(r) for r in rows],
        "total": total,
        "page": page,
        "limit": limit,
        "total_pages": total_pages,
    }


@router.post("/competitors", status_code=status.HTTP_201_CREATED)
def create_spy_competitor(
    payload: SpyCompetitorPayload,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    page_url = _clean_http_url(payload.page_url)
    comp = SpyCompetitor(
        name=payload.name.strip(),
        search_query=(payload.search_query or payload.name).strip(),
        page_id=(payload.page_id or "").strip() or None,
        page_url=page_url,
        country=payload.country.strip().upper(),
        notes=(payload.notes or "").strip() or None,
        is_active=True,
    )
    db.add(comp)
    db.commit()
    db.refresh(comp)
    logger.info("Concorrente adicionado ao Radar: id=%s nome='%s'", comp.id, comp.name)
    return {"item": serialize_competitor(comp)}


@router.patch("/competitors/{competitor_id}/toggle")
def toggle_spy_competitor(
    competitor_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    comp = db.query(SpyCompetitor).filter(SpyCompetitor.id == competitor_id).first()
    if not comp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Concorrente não encontrado.")
    comp.is_active = not bool(comp.is_active)
    comp.updated_at = now_business()
    db.commit()
    db.refresh(comp)
    return {"item": serialize_competitor(comp)}


@router.post("/competitors/{competitor_id}/check")
async def check_spy_competitor(
    competitor_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    comp = db.query(SpyCompetitor).filter(SpyCompetitor.id == competitor_id).first()
    if not comp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Concorrente não encontrado.")
    return await check_competitor_now(db, comp)


@router.delete("/competitors/{competitor_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_spy_competitor(
    competitor_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> None:
    comp = db.query(SpyCompetitor).filter(SpyCompetitor.id == competitor_id).first()
    if not comp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Concorrente não encontrado.")
    db.delete(comp)
    db.commit()
    logger.info("Concorrente removido do Radar: id=%s", competitor_id)


ALLOWED_MEDIA_PROXY_SUFFIXES = (
    ".fbcdn.net",
    ".fbsbx.com",
    ".cdninstagram.com",
    ".facebook.com",
)


def _is_allowed_meta_cdn_host(url: str) -> bool:
    host = (urlparse(url).hostname or "").strip().lower()
    return any(host == s.lstrip(".") or host.endswith(s) for s in ALLOWED_MEDIA_PROXY_SUFFIXES)


@router.get("/media-proxy")
async def proxy_meta_cdn_media(
    request: Request,
    url: str = Query(..., min_length=10, max_length=4000),
    token: str = Query(..., min_length=10, max_length=2000),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    """Proxy autenticado e restrito à CDN da Meta (fbcdn/cdninstagram) para reproduzir vídeos no player."""
    payload = decode_access_token(token)
    if not payload or not payload.get("sub"):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token inválido.")
    user = db.query(User).filter(User.id == int(payload["sub"]), User.is_active.is_(True)).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Usuário não autorizado.")

    try:
        safe_url = validate_safe_webhook_url(url)
    except ValueError:
        safe_url = None
    if not safe_url or not _is_allowed_meta_cdn_host(safe_url):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="URL de mídia não permitida pelo proxy seguro.",
        )

    req_headers: Dict[str, str] = {
        "User-Agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
        )
    }
    range_header = request.headers.get("range")
    if range_header:
        req_headers["Range"] = range_header

    proxy_timeout = httpx.Timeout(connect=8.0, read=20.0, write=10.0, pool=8.0)
    client = httpx.AsyncClient(timeout=proxy_timeout, follow_redirects=True)
    try:
        upstream_req = client.build_request("GET", safe_url, headers=req_headers)
        upstream_resp = await client.send(upstream_req, stream=True)
    except Exception as exc:
        await client.aclose()
        logger.warning(
            "Erro ao conectar na CDN da Meta para streaming (%s): %s",
            type(exc).__name__,
            str(exc) or repr(exc),
        )
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Erro ao carregar vídeo.")

    if upstream_resp.status_code >= 400:
        code = upstream_resp.status_code
        await upstream_resp.aclose()
        await client.aclose()
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"CDN retornou HTTP {code}.")

    content_type = upstream_resp.headers.get("content-type", "video/mp4")
    resp_headers: Dict[str, str] = {
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, max-age=1800",
    }
    for h in ("content-length", "content-range"):
        if h in upstream_resp.headers:
            resp_headers[h.title()] = upstream_resp.headers[h]

    async def _stream_chunks():
        try:
            async for chunk in upstream_resp.aiter_bytes(65536):
                yield chunk
        finally:
            await upstream_resp.aclose()
            await client.aclose()

    return StreamingResponse(
        _stream_chunks(),
        status_code=upstream_resp.status_code,
        media_type=content_type,
        headers=resp_headers,
    )


class FunnelStepPayload(BaseModel):
    label: str = Field(..., min_length=1, max_length=80)
    url: Optional[str] = Field(None, max_length=1000)
    notes: Optional[str] = Field(None, max_length=400)


class SpyFunnelStepsUpdatePayload(BaseModel):
    steps: List[FunnelStepPayload] = Field(default_factory=list, max_length=20)


@router.post("/ads/{ad_id}/capture-funnel")
async def capture_spy_ad_funnel(
    ad_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    ad = db.query(SpySavedAd).filter(SpySavedAd.id == ad_id).first()
    if not ad:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Anúncio não encontrado.")
    if not ad.destination_url:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Este anúncio não possui URL de destino cadastrada para capturar o funil.",
        )

    existing_steps = (ad.funnel_snapshot_json or {}).get("custom_steps") or []
    try:
        snapshot = await capture_funnel_snapshot(
            ad.destination_url,
            existing_custom_steps=existing_steps,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except Exception as exc:
        logger.warning("Erro ao capturar funil do anúncio id=%s: %s", ad_id, exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Não foi possível capturar a página do funil: {exc}",
        )

    ad.funnel_snapshot_json = snapshot
    ad.updated_at = now_business()
    db.commit()
    db.refresh(ad)
    return {"funnel_snapshot": snapshot}


@router.put("/ads/{ad_id}/funnel-steps")
def update_spy_ad_funnel_steps(
    ad_id: int,
    payload: SpyFunnelStepsUpdatePayload,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    ad = db.query(SpySavedAd).filter(SpySavedAd.id == ad_id).first()
    if not ad:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Anúncio não encontrado.")

    cleaned_steps: List[Dict[str, Optional[str]]] = []
    for step in payload.steps:
        cleaned_steps.append(
            {
                "label": step.label.strip(),
                "url": _clean_http_url(step.url),
                "notes": (step.notes or "").strip() or None,
            }
        )

    current = dict(ad.funnel_snapshot_json or {})
    current["custom_steps"] = cleaned_steps
    if "original_url" not in current and ad.destination_url:
        current["original_url"] = ad.destination_url
    ad.funnel_snapshot_json = current
    ad.updated_at = now_business()
    db.commit()
    db.refresh(ad)
    return {"funnel_snapshot": ad.funnel_snapshot_json}


class SpyTranscribePayload(BaseModel):
    force_refresh: bool = False


@router.post("/ads/{ad_id}/transcribe")
async def transcribe_spy_ad(
    ad_id: int,
    payload: SpyTranscribePayload,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    ad = db.query(SpySavedAd).filter(SpySavedAd.id == ad_id).first()
    if not ad:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Anúncio não encontrado.")

    if ad.transcript_json and not payload.force_refresh:
        return {"transcript": ad.transcript_json, "from_cache": True}

    cfg = get_or_create_spy_settings(db)
    try:
        result = await transcribe_spy_ad_video(
            user_id=current_user.id,
            ad=ad,
            cfg=cfg,
        )
    except (AiConfigError, ValueError) as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except AiRateLimitError as exc:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=str(exc))
    except Exception as exc:
        logger.error("Erro ao transcrever vídeo do anúncio id=%s: %s", ad_id, exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Falha ao transcrever vídeo: {exc}",
        )

    ad.transcript_json = result
    ad.updated_at = now_business()
    db.commit()
    db.refresh(ad)
    return {"transcript": result, "from_cache": False}
