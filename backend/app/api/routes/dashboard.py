from datetime import date
from typing import Any, Dict, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models import AdAccount, AdCampaign, IntegrationConfig, Order, Product, User
from app.schemas.schemas import MetaCampaignLocalUpdateRequest, MetaEntityUpdateRequest
from app.services.analytics import (
    get_dashboard_summary,
    list_meta_level_paginated,
    list_organic_orders_paginated,
)
from app.services.meta_sync import MetaAdsSyncService

router = APIRouter(tags=["Dashboard e Meta"])


@router.get("/dashboard/summary")
def dashboard_summary(
    preset: str = Query(default="today"),
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    ad_account_id: Optional[int] = Query(default=None),
    traffic_source: Optional[str] = Query(default=None),
    platform: Optional[str] = Query(default=None),
    product_id: Optional[int] = Query(default=None),
    include_non_sales: bool = Query(default=False),
    origin_type: Literal["all", "paid", "organic"] = Query(default="all"),
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    return get_dashboard_summary(
        db=db,
        preset=preset,
        start_date=start_date,
        end_date=end_date,
        ad_account_id=ad_account_id,
        traffic_source=traffic_source,
        platform=platform,
        product_id=product_id,
        include_non_sales=include_non_sales,
        origin_type=origin_type,
    )


@router.get("/dashboard/organic-orders")
def dashboard_organic_orders(
    preset: str = Query(default="today"),
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    product_id: Optional[int] = Query(default=None),
    search: Optional[str] = Query(default=None, max_length=255),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    return list_organic_orders_paginated(
        db=db,
        preset=preset,
        start_date=start_date,
        end_date=end_date,
        product_id=product_id,
        search=search,
        page=page,
        limit=limit,
    )


@router.get("/dashboard/filters")
def dashboard_filters(
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    accounts = (
        db.query(AdAccount)
        .filter(AdAccount.platform == "meta")
        .order_by(AdAccount.name.asc(), AdAccount.id.asc())
        .all()
    )
    products = db.query(Product).order_by(Product.name.asc(), Product.id.asc()).all()
    sources = [
        r[0]
        for r in db.query(Order.utm_source)
        .filter(Order.utm_source.isnot(None), Order.utm_source != "")
        .distinct()
        .order_by(Order.utm_source.asc())
        .all()
    ]
    meta_cfg = db.query(IntegrationConfig).filter(IntegrationConfig.platform == "meta").first()

    return {
        "ad_accounts": [{"id": a.id, "name": a.name, "external_id": a.external_id} for a in accounts],
        "products": [{"id": p.id, "name": p.name, "platform": p.platform} for p in products],
        "traffic_sources": sources or ["FB"],
        "platforms": ["hotmart"],
        "meta_connected": bool(meta_cfg and meta_cfg.is_connected),
        "meta_last_sync_at": (
            meta_cfg.last_sync_at.isoformat() if meta_cfg and meta_cfg.last_sync_at else None
        ),
    }


@router.get("/meta/{level}")
def meta_hierarchy(
    level: Literal["accounts", "campaigns", "adsets", "ads"],
    preset: str = Query(default="today"),
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    search: Optional[str] = Query(default=None, max_length=255),
    status: Optional[str] = Query(default=None, max_length=32),
    category: Optional[Literal["ALL", "sales", "leads", "content"]] = Query(default="ALL"),
    include_hidden: bool = Query(default=False),
    only_with_sales: bool = Query(default=False),
    ad_account_id: Optional[int] = Query(default=None),
    campaign_id: Optional[int] = Query(default=None),
    ad_set_id: Optional[int] = Query(default=None),
    product_id: Optional[int] = Query(default=None),
    sort_by: Literal[
        "spend",
        "status",
        "name",
        "budget",
        "sales",
        "pending_sales",
        "order_bumps",
        "order_bump_revenue",
        "revenue",
        "profit",
        "roas",
        "cpc",
        "ctr",
        "cpm",
        "frequency",
        "hook_rate",
        "hold_rate",
        "landing_page_views",
        "initiate_checkout",
        "cost_per_view",
        "cost_per_ic",
    ] = Query(default="spend"),
    sort_dir: Literal["asc", "desc"] = Query(default="desc"),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    return list_meta_level_paginated(
        db=db,
        level=level,
        preset=preset,
        start_date=start_date,
        end_date=end_date,
        search=search,
        status_filter=status,
        category=category,
        include_hidden=include_hidden,
        only_with_sales=only_with_sales,
        ad_account_id=ad_account_id,
        campaign_id=campaign_id,
        ad_set_id=ad_set_id,
        product_id=product_id,
        sort_by=sort_by,
        sort_dir=sort_dir,
        page=page,
        limit=limit,
    )


@router.patch("/meta/campaigns/{campaign_id}/local")
def update_meta_campaign_local(
    campaign_id: int,
    payload: MetaCampaignLocalUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    """Atualiza categoria (sales/leads/content) ou ocultação (is_hidden) apenas no UTMFY."""
    perms = current_user.permissions or {}
    if current_user.role not in ("super_admin", "admin") and not perms.get("meta", False):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Sem permissão para classificar campanhas.",
        )

    camp = db.query(AdCampaign).filter(AdCampaign.id == campaign_id).first()
    if not camp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Campanha não encontrada.")

    if payload.category is not None:
        camp.category = payload.category
    if payload.is_hidden is not None:
        camp.is_hidden = payload.is_hidden

    db.commit()
    db.refresh(camp)
    return {
        "item": {
            "id": camp.id,
            "name": camp.name,
            "category": camp.category,
            "is_hidden": bool(camp.is_hidden),
        }
    }


@router.patch("/meta/{level}/{entity_id}")
async def update_meta_entity_route(
    level: Literal["campaigns", "adsets", "ads"],
    entity_id: int,
    payload: MetaEntityUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    perms = current_user.permissions or {}
    if current_user.role not in ("super_admin", "admin") and not perms.get("meta", False):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Sem permissão para editar campanhas na Meta Ads.",
        )

    service = MetaAdsSyncService()
    try:
        updated = await service.update_entity(
            db=db,
            level=level,
            entity_id=entity_id,
            status=payload.status,
            daily_budget_cents=payload.daily_budget_cents,
        )
    except LookupError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except (ValueError, RuntimeError) as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    return {"item": updated}


@router.get("/meta/ads/{ad_id}/preview")
async def get_meta_ad_preview_route(
    ad_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    """Retorna mídia (streaming direto da Meta) e copy do anúncio sob demanda sem salvar arquivos."""
    service = MetaAdsSyncService()
    try:
        return await service.get_ad_creative_preview(db=db, ad_id=ad_id)
    except LookupError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except (ValueError, RuntimeError) as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
