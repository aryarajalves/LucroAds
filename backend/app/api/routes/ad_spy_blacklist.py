import logging
import math
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models import SpyBlockedAdvertiser, SpySavedAd, User
from app.services.ad_spy.ai_analyzer import AiConfigError, AiRateLimitError
from app.services.ad_spy.funnel_map import generate_funnel_map_with_ai, save_funnel_map_to_ad
from app.services.ad_spy.providers import get_or_create_spy_settings

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/spy", tags=["Espião de Anúncios — Blacklist"])


def _serialize_blocked(row: SpyBlockedAdvertiser) -> Dict[str, Any]:
    return {
        "id": row.id,
        "page_name": row.page_name,
        "normalized_name": row.normalized_name,
        "page_id": row.page_id,
        "reason": row.reason,
        "created_at": row.created_at.isoformat() if row.created_at else None,
    }


class SpyBlacklistCreatePayload(BaseModel):
    page_name: str = Field(..., min_length=1, max_length=180)
    page_id: Optional[str] = Field(None, max_length=80)
    reason: Optional[str] = Field(None, max_length=200)


@router.get("/blacklist")
def list_spy_blacklist(
    search: Optional[str] = Query(None, max_length=120),
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    q = db.query(SpyBlockedAdvertiser)
    if search and search.strip():
        like = f"%{search.strip()}%"
        q = q.filter(
            SpyBlockedAdvertiser.page_name.ilike(like)
            | SpyBlockedAdvertiser.reason.ilike(like)
        )
    total = q.count()
    total_pages = max(1, math.ceil(total / limit)) if total > 0 else 1
    rows = (
        q.order_by(SpyBlockedAdvertiser.created_at.desc(), SpyBlockedAdvertiser.id.desc())
        .offset((page - 1) * limit)
        .limit(limit)
        .all()
    )
    return {
        "items": [_serialize_blocked(r) for r in rows],
        "total": total,
        "page": page,
        "limit": limit,
        "total_pages": total_pages,
    }


@router.post("/blacklist", status_code=status.HTTP_201_CREATED)
def add_spy_blacklist(
    payload: SpyBlacklistCreatePayload,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    clean_name = payload.page_name.strip()
    norm = clean_name.lower()
    existing = (
        db.query(SpyBlockedAdvertiser)
        .filter(SpyBlockedAdvertiser.normalized_name == norm)
        .first()
    )
    if existing:
        if payload.reason and payload.reason.strip():
            existing.reason = payload.reason.strip()
        if payload.page_id and payload.page_id.strip() and not existing.page_id:
            existing.page_id = payload.page_id.strip()
        db.commit()
        db.refresh(existing)
        return {"item": _serialize_blocked(existing), "already_blocked": True}

    row = SpyBlockedAdvertiser(
        page_name=clean_name,
        normalized_name=norm,
        page_id=(payload.page_id or "").strip() or None,
        reason=(payload.reason or "").strip() or None,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    logger.info("Anunciante adicionado à Blacklist do Espião: id=%s nome='%s'", row.id, row.page_name)
    return {"item": _serialize_blocked(row), "already_blocked": False}


@router.delete("/blacklist/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_spy_blacklist(
    item_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> None:
    row = db.query(SpyBlockedAdvertiser).filter(SpyBlockedAdvertiser.id == item_id).first()
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Anunciante não encontrado na Blacklist.",
        )
    name = row.page_name
    db.delete(row)
    db.commit()
    logger.info("Anunciante removido da Blacklist do Espião: id=%s nome='%s'", item_id, name)


class SpyFunnelMapImportPayload(BaseModel):
    funnel_map: Dict[str, Any]
    apply_to_advertiser: bool = False


@router.put("/ads/{ad_id}/funnel-map")
def put_spy_ad_funnel_map(
    ad_id: int,
    payload: SpyFunnelMapImportPayload,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    """Salva ou importa um Mapa Mental / Árvore de Decisão do funil para o anúncio (ou anunciante)."""
    try:
        return save_funnel_map_to_ad(
            db=db,
            ad_id=ad_id,
            raw_map=payload.funnel_map,
            apply_to_advertiser=payload.apply_to_advertiser,
        )
    except LookupError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))


class SpyFunnelMapGeneratePayload(BaseModel):
    apply_to_advertiser: bool = True


@router.post("/ads/{ad_id}/generate-funnel-map")
async def post_generate_spy_ad_funnel_map(
    ad_id: int,
    payload: SpyFunnelMapGeneratePayload,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    """Gera automaticamente a Árvore de Decisão / Mapa Mental do funil em 1 clique via OpenAI."""
    ad = db.query(SpySavedAd).filter(SpySavedAd.id == ad_id).first()
    if not ad:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Anúncio não encontrado.")
    cfg = get_or_create_spy_settings(db)
    try:
        return await generate_funnel_map_with_ai(
            db,
            user_id=current_user.id,
            ad=ad,
            cfg=cfg,
            apply_to_advertiser=payload.apply_to_advertiser,
        )
    except (AiConfigError, ValueError) as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except AiRateLimitError as exc:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=str(exc))
    except Exception as exc:
        logger.error("Erro ao gerar Mapa do Funil automático id=%s: %s", ad_id, exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Falha ao gerar Mapa do Funil com IA: {exc}",
        )
