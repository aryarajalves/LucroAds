import logging
import math
from datetime import date
from typing import Any, Dict, List, Optional

from sqlalchemy import case, func
from sqlalchemy.orm import Session

from app.core.timezone import resolve_date_range
from app.models import (
    AdAccount,
    AdCampaign,
    AdCreative,
    AdMetricDaily,
    AdSet,
    FinanceSetting,
    Order,
)
from app.services.analytics.expressions import _effective_order_net_expr

logger = logging.getLogger(__name__)


def list_meta_level_paginated(
    db: Session,
    level: str,
    preset: str = "today",
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    search: Optional[str] = None,
    status_filter: Optional[str] = None,
    category: Optional[str] = None,
    include_hidden: bool = False,
    only_with_sales: bool = False,
    ad_account_id: Optional[int] = None,
    campaign_id: Optional[int] = None,
    ad_set_id: Optional[int] = None,
    product_id: Optional[int] = None,
    sort_by: str = "spend",
    sort_dir: str = "desc",
    page: int = 1,
    limit: int = 20,
    include_rule_alerts: bool = True,
) -> Dict[str, Any]:
    """Retorna tabela hierárquica da Meta paginada, com ordenação SQL e drill-down."""
    dt_start, dt_end = resolve_date_range(preset, start_date, end_date)
    limit = max(1, min(limit, 100))
    page = max(1, page)

    model_map = {
        "accounts": (AdAccount, AdMetricDaily.ad_account_id, Order.attributed_account_id),
        "campaigns": (AdCampaign, AdMetricDaily.campaign_id, Order.attributed_campaign_id),
        "adsets": (AdSet, AdMetricDaily.ad_set_id, Order.attributed_ad_set_id),
        "ads": (AdCreative, AdMetricDaily.ad_id, Order.attributed_ad_id),
    }
    entity_model, metric_fk, order_fk = model_map[level]

    # Subqueries agregadas no banco para ordenação real + paginação determinística
    spend_subq = (
        db.query(
            metric_fk.label("eid"),
            func.coalesce(func.sum(AdMetricDaily.spend_cents), 0).label("spend"),
            func.coalesce(func.sum(AdMetricDaily.impressions), 0).label("impressions"),
            func.coalesce(func.sum(AdMetricDaily.reach), 0).label("reach"),
            func.coalesce(func.sum(AdMetricDaily.clicks), 0).label("clicks"),
            func.coalesce(func.sum(AdMetricDaily.link_clicks), 0).label("link_clicks"),
            func.coalesce(func.sum(AdMetricDaily.landing_page_views), 0).label(
                "landing_page_views"
            ),
            func.coalesce(func.sum(AdMetricDaily.initiate_checkout), 0).label(
                "initiate_checkout"
            ),
            func.coalesce(func.sum(AdMetricDaily.video_3s_views), 0).label(
                "video_3s_views"
            ),
            func.coalesce(func.sum(AdMetricDaily.video_thruplay), 0).label(
                "video_thruplay"
            ),
        )
        .filter(
            AdMetricDaily.metric_date >= dt_start,
            AdMetricDaily.metric_date <= dt_end,
        )
        .group_by(metric_fk)
        .subquery()
    )

    settings_fin_meta = db.query(FinanceSetting).first()
    coprod_shares_meta = (
        bool(settings_fin_meta.coproducer_shares_traffic) if settings_fin_meta else False
    )
    eff_net_meta = _effective_order_net_expr(coprod_shares_meta)

    order_subq_base = db.query(
        order_fk.label("eid"),
        func.coalesce(
            func.sum(
                case(((Order.status == "approved") & (Order.is_order_bump.is_(False)), 1), else_=0)
            ),
            0,
        ).label("sales_count"),
        func.coalesce(
            func.sum(
                case(((Order.status == "approved") & (Order.is_order_bump.is_(True)), 1), else_=0)
            ),
            0,
        ).label("order_bump_count"),
        func.coalesce(
            func.sum(
                case(
                    ((Order.status == "approved") & (Order.is_order_bump.is_(True)), eff_net_meta),
                    else_=0,
                )
            ),
            0,
        ).label("order_bump_revenue"),
        func.coalesce(
            func.sum(case((Order.status == "approved", eff_net_meta), else_=0)), 0
        ).label("revenue"),
        func.coalesce(
            func.sum(
                case(((Order.status == "pending") & (Order.is_order_bump.is_(False)), 1), else_=0)
            ),
            0,
        ).label("pending_sales_count"),
        func.coalesce(
            func.sum(case((Order.status == "pending", Order.gross_amount_cents), else_=0)), 0
        ).label("pending_revenue_cents"),
    ).filter(
        Order.order_date >= dt_start,
        Order.order_date <= dt_end,
        Order.status.in_(["approved", "pending"]),
        order_fk.isnot(None),
    )
    if product_id:
        order_subq_base = order_subq_base.filter(Order.product_id == product_id)
    sales_subq = order_subq_base.group_by(order_fk).subquery()

    spend_col = func.coalesce(spend_subq.c.spend, 0)
    impressions_col = func.coalesce(spend_subq.c.impressions, 0)
    reach_col = func.coalesce(spend_subq.c.reach, 0)
    clicks_col = func.coalesce(spend_subq.c.clicks, 0)
    link_clicks_col = func.coalesce(spend_subq.c.link_clicks, 0)
    lpv_col = func.coalesce(spend_subq.c.landing_page_views, 0)
    ic_col = func.coalesce(spend_subq.c.initiate_checkout, 0)
    v3s_col = func.coalesce(spend_subq.c.video_3s_views, 0)
    thruplay_col = func.coalesce(spend_subq.c.video_thruplay, 0)
    eff_clicks_col = case((link_clicks_col > 0, link_clicks_col), else_=clicks_col)
    sales_col = func.coalesce(sales_subq.c.sales_count, 0)
    ob_count_col = func.coalesce(sales_subq.c.order_bump_count, 0)
    ob_rev_col = func.coalesce(sales_subq.c.order_bump_revenue, 0)
    revenue_col = func.coalesce(sales_subq.c.revenue, 0)
    pending_sales_col = func.coalesce(sales_subq.c.pending_sales_count, 0)
    pending_rev_col = func.coalesce(sales_subq.c.pending_revenue_cents, 0)
    profit_col = revenue_col - spend_col
    active_rank = case((entity_model.status == "ACTIVE", 0), else_=1)

    if hasattr(entity_model, "daily_budget_cents"):
        budget_col = case(
            (entity_model.daily_budget_cents > 0, entity_model.daily_budget_cents),
            else_=entity_model.lifetime_budget_cents,
        )
    else:
        budget_col = func.coalesce(0, 0)

    base_q = (
        db.query(
            entity_model,
            spend_col.label("spend_cents"),
            impressions_col.label("impressions"),
            reach_col.label("reach"),
            clicks_col.label("clicks"),
            link_clicks_col.label("link_clicks"),
            lpv_col.label("landing_page_views"),
            ic_col.label("initiate_checkout"),
            v3s_col.label("video_3s_views"),
            thruplay_col.label("video_thruplay"),
            sales_col.label("sales_count"),
            ob_count_col.label("order_bump_count"),
            ob_rev_col.label("order_bump_revenue_cents"),
            revenue_col.label("revenue_cents"),
            pending_sales_col.label("pending_sales_count"),
            pending_rev_col.label("pending_revenue_cents"),
        )
        .outerjoin(spend_subq, entity_model.id == spend_subq.c.eid)
        .outerjoin(sales_subq, entity_model.id == sales_subq.c.eid)
        .filter(entity_model.platform == "meta")
    )

    if search and search.strip():
        base_q = base_q.filter(entity_model.name.ilike(f"%{search.strip()}%"))
    if status_filter and status_filter.upper() != "ALL":
        normalized_status = status_filter.upper()
        if normalized_status == "INACTIVE":
            base_q = base_q.filter(entity_model.status != "ACTIVE")
        else:
            base_q = base_q.filter(entity_model.status == normalized_status)
    if level == "campaigns":
        if not include_hidden:
            base_q = base_q.filter(AdCampaign.is_hidden.is_(False))
        if category and category.upper() != "ALL":
            base_q = base_q.filter(AdCampaign.category == category.lower())
    elif level in ("adsets", "ads") and (
        not include_hidden or (category and category.upper() != "ALL")
    ):
        base_q = base_q.join(AdCampaign, entity_model.campaign_id == AdCampaign.id)
        if not include_hidden:
            base_q = base_q.filter(AdCampaign.is_hidden.is_(False))
        if category and category.upper() != "ALL":
            base_q = base_q.filter(AdCampaign.category == category.lower())
    if ad_account_id:
        if level == "accounts":
            base_q = base_q.filter(AdAccount.id == ad_account_id)
        else:
            base_q = base_q.filter(entity_model.ad_account_id == ad_account_id)
    if campaign_id and level in ("adsets", "ads"):
        base_q = base_q.filter(entity_model.campaign_id == campaign_id)
    if ad_set_id and level == "ads":
        base_q = base_q.filter(entity_model.ad_set_id == ad_set_id)
    if only_with_sales:
        base_q = base_q.filter((sales_col > 0) | (ob_count_col > 0))

    total = base_q.count()
    total_pages = max(1, math.ceil(total / limit)) if total > 0 else 1

    # Totais globais de todos os itens filtrados (não apenas da página atual)
    sum_row = base_q.with_entities(
        func.coalesce(func.sum(budget_col), 0).label("t_budget"),
        func.coalesce(func.sum(sales_col), 0).label("t_sales"),
        func.coalesce(func.sum(ob_count_col), 0).label("t_ob_count"),
        func.coalesce(func.sum(ob_rev_col), 0).label("t_ob_rev"),
        func.coalesce(func.sum(pending_sales_col), 0).label("t_pending_sales"),
        func.coalesce(func.sum(pending_rev_col), 0).label("t_pending_rev"),
        func.coalesce(func.sum(spend_col), 0).label("t_spend"),
        func.coalesce(func.sum(revenue_col), 0).label("t_revenue"),
        func.coalesce(func.sum(impressions_col), 0).label("t_impressions"),
        func.coalesce(func.sum(reach_col), 0).label("t_reach"),
        func.coalesce(func.sum(clicks_col), 0).label("t_clicks"),
        func.coalesce(func.sum(link_clicks_col), 0).label("t_link_clicks"),
        func.coalesce(func.sum(lpv_col), 0).label("t_lpv"),
        func.coalesce(func.sum(ic_col), 0).label("t_ic"),
        func.coalesce(func.sum(v3s_col), 0).label("t_v3s"),
        func.coalesce(func.sum(thruplay_col), 0).label("t_thruplay"),
    ).one()

    totals_budget = int(sum_row.t_budget or 0)
    totals_sales = int(sum_row.t_sales or 0)
    totals_ob_count = int(sum_row.t_ob_count or 0)
    totals_ob_rev = int(sum_row.t_ob_rev or 0)
    totals_pending_sales = int(sum_row.t_pending_sales or 0)
    totals_pending_rev = int(sum_row.t_pending_rev or 0)
    totals_spend = int(sum_row.t_spend or 0)
    totals_revenue = int(sum_row.t_revenue or 0)
    totals_profit = totals_revenue - totals_spend
    totals_impressions = int(sum_row.t_impressions or 0)
    totals_reach = int(sum_row.t_reach or 0)
    totals_clicks = int(sum_row.t_clicks or 0)
    totals_link_clicks = int(sum_row.t_link_clicks or 0)
    totals_eff_clicks = totals_link_clicks if totals_link_clicks > 0 else totals_clicks
    totals_lpv = int(sum_row.t_lpv or 0)
    totals_ic = int(sum_row.t_ic or 0)
    totals_v3s = int(sum_row.t_v3s or 0)
    totals_thruplay = int(sum_row.t_thruplay or 0)

    # Whitelist estrita de colunas de ordenação (sem SQL dinâmico inseguro)
    sort_expr_map = {
        "spend": spend_col,
        "status": active_rank,
        "name": entity_model.name,
        "budget": budget_col,
        "sales": sales_col,
        "pending_sales": pending_sales_col,
        "order_bumps": ob_count_col,
        "order_bump_revenue": ob_rev_col,
        "revenue": revenue_col,
        "profit": profit_col,
        "roas": case((spend_col > 0, (revenue_col * 1.0) / spend_col), else_=-1.0),
        "cpc": case((eff_clicks_col > 0, (spend_col * 1.0) / eff_clicks_col), else_=-1.0),
        "ctr": case((impressions_col > 0, (eff_clicks_col * 100.0) / impressions_col), else_=-1.0),
        "cpm": case((impressions_col > 0, (spend_col * 1000.0) / impressions_col), else_=-1.0),
        "frequency": case((reach_col > 0, (impressions_col * 1.0) / reach_col), else_=-1.0),
        "hook_rate": case((impressions_col > 0, (v3s_col * 100.0) / impressions_col), else_=-1.0),
        "hold_rate": case((v3s_col > 0, (thruplay_col * 100.0) / v3s_col), else_=-1.0),
        "landing_page_views": lpv_col,
        "initiate_checkout": ic_col,
        "cost_per_view": case((lpv_col > 0, (spend_col * 1.0) / lpv_col), else_=-1.0),
        "cost_per_ic": case((ic_col > 0, (spend_col * 1.0) / ic_col), else_=-1.0),
    }
    primary_expr = sort_expr_map.get(sort_by, spend_col)
    is_asc = sort_dir.lower() == "asc"

    if sort_by == "status":
        order_clauses = (
            active_rank.asc() if is_asc else active_rank.desc(),
            spend_col.desc(),
            entity_model.id.asc(),
        )
    else:
        order_clauses = (
            primary_expr.asc() if is_asc else primary_expr.desc(),
            active_rank.asc(),
            entity_model.name.asc(),
            entity_model.id.asc(),
        )

    rows = base_q.order_by(*order_clauses).offset((page - 1) * limit).limit(limit).all()

    items: List[Dict[str, Any]] = []
    for row in rows:
        ent = row[0]
        spend_c = int(row.spend_cents or 0)
        rev_c = int(row.revenue_cents or 0)
        sales_c = int(row.sales_count or 0)
        ob_c = int(row.order_bump_count or 0)
        ob_rev_c = int(row.order_bump_revenue_cents or 0)
        pending_sales_c = int(row.pending_sales_count or 0)
        pending_rev_c = int(row.pending_revenue_cents or 0)
        impressions_v = int(row.impressions or 0)
        reach_v = int(row.reach or 0)
        clicks_v = int(row.clicks or 0)
        link_clicks_v = int(row.link_clicks or 0)
        eff_clicks_v = link_clicks_v if link_clicks_v > 0 else clicks_v
        lpv_v = int(row.landing_page_views or 0)
        ic_v = int(row.initiate_checkout or 0)
        v3s_v = int(row.video_3s_views or 0)
        thruplay_v = int(row.video_thruplay or 0)

        profit_c = rev_c - spend_c
        cpa_c = int(round(spend_c / sales_c)) if sales_c > 0 else None
        roas = round(rev_c / spend_c, 2) if spend_c > 0 else None
        cpc_c = int(round(spend_c / eff_clicks_v)) if eff_clicks_v > 0 else None
        ctr_pct = round((eff_clicks_v / impressions_v) * 100, 2) if impressions_v > 0 else None
        cpm_c = int(round((spend_c * 1000) / impressions_v)) if impressions_v > 0 else None
        frequency_v = round(impressions_v / reach_v, 2) if reach_v > 0 else None
        hook_rate_pct = round((v3s_v / impressions_v) * 100, 2) if impressions_v > 0 else None
        hold_rate_pct = round((thruplay_v / v3s_v) * 100, 2) if v3s_v > 0 else None
        cost_per_view_c = int(round(spend_c / lpv_v)) if lpv_v > 0 else None
        cost_per_ic_c = int(round(spend_c / ic_v)) if ic_v > 0 else None
        budget_c = getattr(ent, "daily_budget_cents", 0) or getattr(ent, "lifetime_budget_cents", 0) or 0

        items.append(
            {
                "id": ent.id,
                "external_id": ent.external_id,
                "name": ent.name,
                "status": ent.status,
                "category": getattr(ent, "category", None),
                "objective": getattr(ent, "objective", None),
                "is_hidden": bool(getattr(ent, "is_hidden", False)),
                "budget_cents": budget_c,
                "last_sync_at": ent.last_sync_at.isoformat() if ent.last_sync_at else None,
                "sales_count": sales_c,
                "pending_sales_count": pending_sales_c,
                "pending_revenue_cents": pending_rev_c,
                "order_bump_count": ob_c,
                "order_bump_revenue_cents": ob_rev_c,
                "cpa_cents": cpa_c,
                "spend_cents": spend_c,
                "revenue_cents": rev_c,
                "profit_cents": profit_c,
                "roas": roas,
                "impressions": impressions_v,
                "reach": reach_v,
                "frequency": frequency_v,
                "clicks": clicks_v,
                "link_clicks": link_clicks_v,
                "cpc_cents": cpc_c,
                "ctr_percent": ctr_pct,
                "cpm_cents": cpm_c,
                "landing_page_views": lpv_v,
                "cost_per_view_cents": cost_per_view_c,
                "initiate_checkout": ic_v,
                "cost_per_ic_cents": cost_per_ic_c,
                "video_3s_views": v3s_v,
                "video_thruplay": thruplay_v,
                "hook_rate_percent": hook_rate_pct,
                "hold_rate_percent": hold_rate_pct,
                "rule_alerts": [],
            }
        )

    if include_rule_alerts and level in ("campaigns", "adsets", "ads") and items:
        active_ids = [
            it["id"] for it in items if it["status"] == "ACTIVE" and not it.get("is_hidden")
        ]
        if active_ids:
            try:
                from app.services.automation_rules import get_active_rule_alerts_for_entities

                alerts_map = get_active_rule_alerts_for_entities(db, level, active_ids)
                for it in items:
                    if it["id"] in alerts_map:
                        it["rule_alerts"] = alerts_map[it["id"]]
            except Exception as exc:
                logger.warning(
                    "Falha ao calcular destaques de regras automáticas (level=%s): %s",
                    level,
                    exc,
                )

    return {
        "items": items,
        "total": total,
        "page": page,
        "limit": limit,
        "total_pages": total_pages,
        "summary": {
            "budget_cents": totals_budget,
            "sales_count": totals_sales,
            "pending_sales_count": totals_pending_sales,
            "pending_revenue_cents": totals_pending_rev,
            "order_bump_count": totals_ob_count,
            "order_bump_revenue_cents": totals_ob_rev,
            "cpa_cents": int(round(totals_spend / totals_sales)) if totals_sales > 0 else None,
            "spend_cents": totals_spend,
            "revenue_cents": totals_revenue,
            "profit_cents": totals_profit,
            "roas": round(totals_revenue / totals_spend, 2) if totals_spend > 0 else None,
            "impressions": totals_impressions,
            "reach": totals_reach,
            "frequency": (
                round(totals_impressions / totals_reach, 2) if totals_reach > 0 else None
            ),
            "clicks": totals_clicks,
            "link_clicks": totals_link_clicks,
            "cpc_cents": (
                int(round(totals_spend / totals_eff_clicks)) if totals_eff_clicks > 0 else None
            ),
            "ctr_percent": (
                round((totals_eff_clicks / totals_impressions) * 100, 2)
                if totals_impressions > 0
                else None
            ),
            "cpm_cents": (
                int(round((totals_spend * 1000) / totals_impressions))
                if totals_impressions > 0
                else None
            ),
            "landing_page_views": totals_lpv,
            "cost_per_view_cents": (
                int(round(totals_spend / totals_lpv)) if totals_lpv > 0 else None
            ),
            "initiate_checkout": totals_ic,
            "cost_per_ic_cents": (
                int(round(totals_spend / totals_ic)) if totals_ic > 0 else None
            ),
            "video_3s_views": totals_v3s,
            "video_thruplay": totals_thruplay,
            "hook_rate_percent": (
                round((totals_v3s / totals_impressions) * 100, 2)
                if totals_impressions > 0
                else None
            ),
            "hold_rate_percent": (
                round((totals_thruplay / totals_v3s) * 100, 2)
                if totals_v3s > 0
                else None
            ),
        },
    }
