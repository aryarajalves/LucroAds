import math
from datetime import date
from typing import Any, Dict, Optional

from sqlalchemy import case, func, or_
from sqlalchemy.orm import Session

from app.core.timezone import resolve_date_range
from app.models import FinanceSetting, Order
from app.services.analytics.expressions import (
    _effective_order_net_expr,
    _organic_source_label_expr,
)


def list_organic_orders_paginated(
    db: Session,
    preset: str = "today",
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    product_id: Optional[int] = None,
    search: Optional[str] = None,
    page: int = 1,
    limit: int = 20,
) -> Dict[str, Any]:
    """Lista vendas orgânicas (sem campanha atribuída) paginadas no banco + resumo por origem."""
    dt_start, dt_end = resolve_date_range(preset, start_date, end_date)
    settings_fin = db.query(FinanceSetting).first()
    coprod_shares = bool(settings_fin.coproducer_shares_traffic) if settings_fin else False
    eff_net = _effective_order_net_expr(coprod_shares)
    source_expr = _organic_source_label_expr()

    page = max(1, page)
    limit = min(max(1, limit), 100)

    q = db.query(Order).filter(
        Order.order_date >= dt_start,
        Order.order_date <= dt_end,
        Order.status == "approved",
        Order.attributed_campaign_id.is_(None),
    )
    if product_id:
        q = q.filter(Order.product_id == product_id)
    if search and search.strip():
        like_term = f"%{search.strip()}%"
        q = q.filter(
            or_(
                Order.product_name.ilike(like_term),
                Order.buyer_name.ilike(like_term),
                Order.sck.ilike(like_term),
                Order.utm_source.ilike(like_term),
                Order.src.ilike(like_term),
                Order.external_transaction_id.ilike(like_term),
            )
        )

    agg = q.with_entities(
        func.count(Order.id).label("total_orders"),
        func.coalesce(
            func.sum(case((Order.is_order_bump.is_(False), 1), else_=0)), 0
        ).label("main_sales_count"),
        func.coalesce(
            func.sum(case((Order.is_order_bump.is_(True), 1), else_=0)), 0
        ).label("order_bump_count"),
        func.coalesce(func.sum(eff_net), 0).label("net_revenue_cents"),
        func.coalesce(func.sum(Order.gross_amount_cents), 0).label("gross_revenue_cents"),
    ).one()

    total = int(agg.total_orders or 0)
    total_pages = max(1, math.ceil(total / limit)) if total > 0 else 1

    by_source_rows = (
        q.with_entities(
            source_expr.label("source_label"),
            func.coalesce(
                func.sum(case((Order.is_order_bump.is_(False), 1), else_=0)), 0
            ).label("main_sales_count"),
            func.coalesce(
                func.sum(case((Order.is_order_bump.is_(True), 1), else_=0)), 0
            ).label("order_bump_count"),
            func.coalesce(func.sum(eff_net), 0).label("net_revenue_cents"),
        )
        .group_by(source_expr)
        .order_by(func.sum(eff_net).desc(), source_expr.asc())
        .limit(20)
        .all()
    )
    by_source = [
        {
            "source_label": row.source_label,
            "main_sales_count": int(row.main_sales_count or 0),
            "order_bump_count": int(row.order_bump_count or 0),
            "net_revenue_cents": int(row.net_revenue_cents or 0),
        }
        for row in by_source_rows
    ]

    rows = (
        q.with_entities(
            Order.id,
            Order.external_transaction_id,
            Order.product_name,
            Order.buyer_name,
            Order.is_order_bump,
            source_expr.label("source_label"),
            Order.gross_amount_cents,
            eff_net.label("effective_net_cents"),
            Order.ordered_at,
        )
        .order_by(Order.ordered_at.desc(), Order.id.desc())
        .offset((page - 1) * limit)
        .limit(limit)
        .all()
    )

    items = [
        {
            "id": r.id,
            "external_transaction_id": r.external_transaction_id,
            "product_name": r.product_name,
            "buyer_name": r.buyer_name,
            "is_order_bump": bool(r.is_order_bump),
            "source_label": r.source_label,
            "gross_amount_cents": int(r.gross_amount_cents or 0),
            "net_amount_cents": int(r.effective_net_cents or 0),
            "ordered_at": r.ordered_at.isoformat() if r.ordered_at else None,
        }
        for r in rows
    ]

    return {
        "period": {
            "preset": preset,
            "start_date": dt_start.isoformat(),
            "end_date": dt_end.isoformat(),
        },
        "summary": {
            "total_orders": total,
            "main_sales_count": int(agg.main_sales_count or 0),
            "order_bump_count": int(agg.order_bump_count or 0),
            "net_revenue_cents": int(agg.net_revenue_cents or 0),
            "gross_revenue_cents": int(agg.gross_revenue_cents or 0),
        },
        "by_source": by_source,
        "items": items,
        "total": total,
        "page": page,
        "limit": limit,
        "total_pages": total_pages,
    }
