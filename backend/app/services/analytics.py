import math
from datetime import date, timedelta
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
    Expense,
    FinanceSetting,
    Order,
    Product,
)


def _effective_order_net_expr(coproducer_shares_traffic: bool):
    """Retorna expressão SQL de faturamento líquido conforme regra de coprodução."""
    if coproducer_shares_traffic:
        return case(
            (Order.marketplace_fee_cents > 0, Order.gross_amount_cents - Order.marketplace_fee_cents),
            else_=Order.gross_amount_cents,
        )
    return Order.net_amount_cents


def _effective_order_fee_expr(coproducer_shares_traffic: bool):
    """Retorna expressão SQL de taxa da plataforma conforme regra de coprodução."""
    if coproducer_shares_traffic:
        return Order.marketplace_fee_cents
    return Order.platform_fee_cents


def get_dashboard_summary(
    db: Session,
    preset: str = "today",
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    ad_account_id: Optional[int] = None,
    traffic_source: Optional[str] = None,
    platform: Optional[str] = None,
    product_id: Optional[int] = None,
    include_non_sales: bool = False,
) -> Dict[str, Any]:
    """Agrega KPIs do painel Resumo diretamente no banco (COUNT/SUM/GROUP BY)."""
    dt_start, dt_end = resolve_date_range(preset, start_date, end_date)
    settings_fin = db.query(FinanceSetting).first()
    coprod_shares = bool(settings_fin.coproducer_shares_traffic) if settings_fin else False
    eff_net = _effective_order_net_expr(coprod_shares)
    eff_fee = _effective_order_fee_expr(coprod_shares)

    # 1. Pedidos no período
    order_q = db.query(Order).filter(Order.order_date >= dt_start, Order.order_date <= dt_end)
    if ad_account_id:
        order_q = order_q.filter(Order.attributed_account_id == ad_account_id)
    if traffic_source:
        order_q = order_q.filter(func.lower(Order.utm_source) == traffic_source.lower())
    if platform:
        order_q = order_q.filter(func.lower(Order.platform) == platform.lower())
    if product_id:
        order_q = order_q.filter(Order.product_id == product_id)

    agg_orders = order_q.with_entities(
        func.coalesce(
            func.sum(case((Order.status == "approved", eff_net), else_=0)), 0
        ).label("net_rev"),
        func.coalesce(
            func.sum(case((Order.status == "approved", Order.gross_amount_cents), else_=0)), 0
        ).label("gross_rev"),
        func.coalesce(
            func.sum(case((Order.status == "approved", eff_fee), else_=0)), 0
        ).label("platform_fees"),
        func.coalesce(
            func.sum(case((Order.status == "pending", Order.gross_amount_cents), else_=0)), 0
        ).label("pending_rev"),
        func.coalesce(
            func.sum(
                case(
                    (Order.status.in_(["refunded", "chargeback"]), Order.gross_amount_cents),
                    else_=0,
                )
            ),
            0,
        ).label("refunded_rev"),
        func.coalesce(
            func.sum(case((Order.status == "approved", 1), else_=0)), 0
        ).label("approved_count"),
        func.coalesce(
            func.sum(
                case(
                    ((Order.status == "approved") & (Order.is_order_bump.is_(False)), 1),
                    else_=0,
                )
            ),
            0,
        ).label("main_sales_count"),
        func.coalesce(
            func.sum(
                case(
                    (
                        (Order.status == "approved") & (Order.is_order_bump.is_(False)),
                        eff_net,
                    ),
                    else_=0,
                )
            ),
            0,
        ).label("main_revenue_cents"),
        func.coalesce(
            func.sum(
                case(
                    ((Order.status == "approved") & (Order.is_order_bump.is_(True)), 1),
                    else_=0,
                )
            ),
            0,
        ).label("order_bump_count"),
        func.coalesce(
            func.sum(
                case(
                    (
                        (Order.status == "approved") & (Order.is_order_bump.is_(True)),
                        eff_net,
                    ),
                    else_=0,
                )
            ),
            0,
        ).label("order_bump_revenue_cents"),
        func.coalesce(
            func.sum(case((Order.status.in_(["refunded", "chargeback"]), 1), else_=0)), 0
        ).label("refunded_count"),
        func.coalesce(
            func.sum(case((Order.status == "pending", 1), else_=0)), 0
        ).label("pending_count"),
    ).one()

    net_revenue_cents = int(agg_orders.net_rev or 0)
    gross_revenue_cents = int(agg_orders.gross_rev or 0)
    recorded_fees_cents = int(agg_orders.platform_fees or 0)
    pending_sales_cents = int(agg_orders.pending_rev or 0)
    refunded_sales_cents = int(agg_orders.refunded_rev or 0)
    approved_count = int(agg_orders.approved_count or 0)
    main_sales_count = int(agg_orders.main_sales_count or 0)
    main_revenue_cents = int(agg_orders.main_revenue_cents or 0)
    order_bump_count = int(agg_orders.order_bump_count or 0)
    order_bump_revenue_cents = int(agg_orders.order_bump_revenue_cents or 0)
    order_bump_rate_percent = (
        round((order_bump_count / main_sales_count) * 100, 1) if main_sales_count > 0 else 0.0
    )
    refunded_count = int(agg_orders.refunded_count or 0)
    pending_count = int(agg_orders.pending_count or 0)

    # 2. Gastos com anúncios no período (Meta) — separa Vendas puras vs. Conteúdo/Leads/Ocultas
    spend_all_q = db.query(func.coalesce(func.sum(AdMetricDaily.spend_cents), 0)).filter(
        AdMetricDaily.metric_date >= dt_start,
        AdMetricDaily.metric_date <= dt_end,
    )
    if ad_account_id:
        spend_all_q = spend_all_q.filter(AdMetricDaily.ad_account_id == ad_account_id)
    total_spend_all_cents = int(spend_all_q.scalar() or 0)

    spend_sales_q = (
        db.query(func.coalesce(func.sum(AdMetricDaily.spend_cents), 0))
        .join(AdCampaign, AdMetricDaily.campaign_id == AdCampaign.id)
        .filter(
            AdMetricDaily.metric_date >= dt_start,
            AdMetricDaily.metric_date <= dt_end,
            AdCampaign.is_hidden.is_(False),
            AdCampaign.category == "sales",
        )
    )
    if ad_account_id:
        spend_sales_q = spend_sales_q.filter(AdMetricDaily.ad_account_id == ad_account_id)
    sales_spend_cents = int(spend_sales_q.scalar() or 0)

    if include_non_sales:
        ad_spend_cents = total_spend_all_cents
        excluded_spend_cents = 0
    else:
        ad_spend_cents = sales_spend_cents
        excluded_spend_cents = max(0, total_spend_all_cents - sales_spend_cents)

    # 3. Custos de produto (join Order aprovado x Product)
    sales_tax_pct = settings_fin.sales_tax_percent if settings_fin else 0.0
    default_fee_pct = settings_fin.default_gateway_fee_percent if settings_fin else 0.0
    default_prod_cost = settings_fin.default_product_cost_cents if settings_fin else 0

    prod_cost_q = (
        db.query(
            func.coalesce(
                func.sum(func.coalesce(Product.cost_cents, default_prod_cost)),
                0,
            )
        )
        .select_from(Order)
        .outerjoin(Product, Order.product_id == Product.id)
        .filter(
            Order.order_date >= dt_start,
            Order.order_date <= dt_end,
            Order.status == "approved",
        )
    )
    if ad_account_id:
        prod_cost_q = prod_cost_q.filter(Order.attributed_account_id == ad_account_id)
    if traffic_source:
        prod_cost_q = prod_cost_q.filter(func.lower(Order.utm_source) == traffic_source.lower())
    if platform:
        prod_cost_q = prod_cost_q.filter(func.lower(Order.platform) == platform.lower())
    if product_id:
        prod_cost_q = prod_cost_q.filter(Order.product_id == product_id)
    product_costs_cents = int(prod_cost_q.scalar() or 0)

    # 4. Despesas adicionais no período
    expenses_cents = int(
        db.query(func.coalesce(func.sum(Expense.amount_cents), 0))
        .filter(Expense.expense_date >= dt_start, Expense.expense_date <= dt_end)
        .scalar()
        or 0
    )

    # 5. Impostos e taxas
    sales_tax_cents = int(round(net_revenue_cents * (sales_tax_pct / 100.0)))
    platform_fees_cents = (
        recorded_fees_cents
        if recorded_fees_cents > 0
        else int(round(gross_revenue_cents * (default_fee_pct / 100.0)))
    )

    # 6. Lucro, ROAS, ROI, Margem e Taxa de Reembolso
    total_costs_cents = (
        ad_spend_cents + product_costs_cents + expenses_cents + sales_tax_cents
    )
    # Se o valor líquido já descontou a taxa da plataforma, não desconta duas vezes
    if recorded_fees_cents == 0 and platform_fees_cents > 0:
        total_costs_cents += platform_fees_cents

    profit_cents = net_revenue_cents - total_costs_cents

    roas: Optional[float] = (
        round(net_revenue_cents / ad_spend_cents, 2) if ad_spend_cents > 0 else None
    )
    roi: Optional[float] = (
        round((profit_cents / ad_spend_cents) * 100, 1) if ad_spend_cents > 0 else None
    )
    margin_percent: Optional[float] = (
        round((profit_cents / net_revenue_cents) * 100, 1) if net_revenue_cents > 0 else None
    )
    total_closed = approved_count + refunded_count
    refund_rate_percent = round((refunded_count / total_closed) * 100, 1) if total_closed > 0 else 0.0

    # 7. Vendas por Produto — Principal vs Order Bumps separados (Top 20 cada)
    by_prod_rows = (
        order_q.filter(Order.status == "approved", Order.is_order_bump.is_(False))
        .with_entities(
            Order.product_id,
            Order.product_name,
            func.count(Order.id).label("orders_count"),
            func.coalesce(func.sum(eff_net), 0).label("net_rev"),
        )
        .group_by(Order.product_id, Order.product_name)
        .order_by(func.sum(eff_net).desc(), Order.product_name.asc())
        .limit(20)
        .all()
    )
    sales_by_product = [
        {
            "product_id": row.product_id,
            "product_name": row.product_name,
            "orders_count": int(row.orders_count or 0),
            "net_revenue_cents": int(row.net_rev or 0),
        }
        for row in by_prod_rows
    ]

    ob_prod_rows = (
        order_q.filter(Order.status == "approved", Order.is_order_bump.is_(True))
        .with_entities(
            Order.product_id,
            Order.product_name,
            func.count(Order.id).label("orders_count"),
            func.coalesce(func.sum(eff_net), 0).label("net_rev"),
            func.coalesce(func.sum(Order.gross_amount_cents), 0).label("gross_rev"),
        )
        .group_by(Order.product_id, Order.product_name)
        .order_by(func.sum(eff_net).desc(), Order.product_name.asc())
        .limit(20)
        .all()
    )
    order_bumps_by_product = [
        {
            "product_id": row.product_id,
            "product_name": row.product_name,
            "orders_count": int(row.orders_count or 0),
            "net_revenue_cents": int(row.net_rev or 0),
            "gross_revenue_cents": int(row.gross_rev or 0),
        }
        for row in ob_prod_rows
    ]

    # 8. Série diária (Gastos x Faturamento x Lucro) agregada no banco
    daily_spend_q = db.query(
        AdMetricDaily.metric_date.label("d"),
        func.coalesce(func.sum(AdMetricDaily.spend_cents), 0).label("spend"),
    )
    if not include_non_sales:
        daily_spend_q = daily_spend_q.join(
            AdCampaign, AdMetricDaily.campaign_id == AdCampaign.id
        ).filter(
            AdCampaign.is_hidden.is_(False),
            AdCampaign.category == "sales",
        )
    daily_spend_q = daily_spend_q.filter(
        AdMetricDaily.metric_date >= dt_start,
        AdMetricDaily.metric_date <= dt_end,
    )
    if ad_account_id:
        daily_spend_q = daily_spend_q.filter(AdMetricDaily.ad_account_id == ad_account_id)
    spend_by_day = {
        r.d: int(r.spend or 0)
        for r in daily_spend_q.group_by(AdMetricDaily.metric_date).all()
    }

    rev_by_day = {
        r.d: int(r.rev or 0)
        for r in order_q.filter(Order.status == "approved")
        .with_entities(
            Order.order_date.label("d"),
            func.coalesce(func.sum(eff_net), 0).label("rev"),
        )
        .group_by(Order.order_date)
        .all()
    }

    exp_by_day = {
        r.d: int(r.exp or 0)
        for r in db.query(
            Expense.expense_date.label("d"),
            func.coalesce(func.sum(Expense.amount_cents), 0).label("exp"),
        )
        .filter(Expense.expense_date >= dt_start, Expense.expense_date <= dt_end)
        .group_by(Expense.expense_date)
        .all()
    }

    span_days = (dt_end - dt_start).days + 1
    if span_days <= 90:
        dates_list = [dt_start + timedelta(days=i) for i in range(max(span_days, 1))]
    else:
        dates_list = sorted(set(spend_by_day.keys()) | set(rev_by_day.keys()) | set(exp_by_day.keys()))
        if not dates_list:
            dates_list = [dt_end]

    daily_series = []
    for day in dates_list:
        s_day = spend_by_day.get(day, 0)
        r_day = rev_by_day.get(day, 0)
        e_day = exp_by_day.get(day, 0)
        tax_day = int(round(r_day * (sales_tax_pct / 100.0)))
        p_day = r_day - s_day - e_day - tax_day
        daily_series.append(
            {
                "date": day.isoformat(),
                "label": day.strftime("%d/%m"),
                "spend_cents": s_day,
                "revenue_cents": r_day,
                "profit_cents": p_day,
            }
        )

    return {
        "period": {
            "preset": preset,
            "start_date": dt_start.isoformat(),
            "end_date": dt_end.isoformat(),
        },
        "kpis": {
            "net_revenue_cents": net_revenue_cents,
            "gross_revenue_cents": gross_revenue_cents,
            "ad_spend_cents": ad_spend_cents,
            "roas": roas,
            "profit_cents": profit_cents,
            "pending_sales_cents": pending_sales_cents,
            "roi": roi,
            "product_costs_cents": product_costs_cents,
            "refunded_sales_cents": refunded_sales_cents,
            "margin_percent": margin_percent,
            "additional_expenses_cents": expenses_cents,
            "sales_tax_cents": sales_tax_cents,
            "refund_rate_percent": refund_rate_percent,
            "platform_fees_cents": platform_fees_cents,
            "approved_orders_count": approved_count,
            "main_sales_count": main_sales_count,
            "main_revenue_cents": main_revenue_cents,
            "order_bump_count": order_bump_count,
            "order_bump_revenue_cents": order_bump_revenue_cents,
            "order_bump_rate_percent": order_bump_rate_percent,
            "pending_orders_count": pending_count,
            "refunded_orders_count": refunded_count,
        },
        "sales_by_product": sales_by_product,
        "order_bumps_by_product": order_bumps_by_product,
        "daily_series": daily_series,
        "excluded_spend_cents": excluded_spend_cents,
        "include_non_sales": include_non_sales,
    }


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
            func.coalesce(func.sum(AdMetricDaily.clicks), 0).label("clicks"),
            func.coalesce(func.sum(AdMetricDaily.link_clicks), 0).label("link_clicks"),
            func.coalesce(func.sum(AdMetricDaily.landing_page_views), 0).label(
                "landing_page_views"
            ),
            func.coalesce(func.sum(AdMetricDaily.initiate_checkout), 0).label(
                "initiate_checkout"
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
            func.sum(case((Order.is_order_bump.is_(False), 1), else_=0)), 0
        ).label("sales_count"),
        func.coalesce(
            func.sum(case((Order.is_order_bump.is_(True), 1), else_=0)), 0
        ).label("order_bump_count"),
        func.coalesce(
            func.sum(case((Order.is_order_bump.is_(True), eff_net_meta), else_=0)), 0
        ).label("order_bump_revenue"),
        func.coalesce(func.sum(eff_net_meta), 0).label("revenue"),
    ).filter(
        Order.order_date >= dt_start,
        Order.order_date <= dt_end,
        Order.status == "approved",
        order_fk.isnot(None),
    )
    if product_id:
        order_subq_base = order_subq_base.filter(Order.product_id == product_id)
    sales_subq = order_subq_base.group_by(order_fk).subquery()

    spend_col = func.coalesce(spend_subq.c.spend, 0)
    impressions_col = func.coalesce(spend_subq.c.impressions, 0)
    clicks_col = func.coalesce(spend_subq.c.clicks, 0)
    link_clicks_col = func.coalesce(spend_subq.c.link_clicks, 0)
    lpv_col = func.coalesce(spend_subq.c.landing_page_views, 0)
    ic_col = func.coalesce(spend_subq.c.initiate_checkout, 0)
    eff_clicks_col = case((link_clicks_col > 0, link_clicks_col), else_=clicks_col)
    sales_col = func.coalesce(sales_subq.c.sales_count, 0)
    ob_count_col = func.coalesce(sales_subq.c.order_bump_count, 0)
    ob_rev_col = func.coalesce(sales_subq.c.order_bump_revenue, 0)
    revenue_col = func.coalesce(sales_subq.c.revenue, 0)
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
            clicks_col.label("clicks"),
            link_clicks_col.label("link_clicks"),
            lpv_col.label("landing_page_views"),
            ic_col.label("initiate_checkout"),
            sales_col.label("sales_count"),
            ob_count_col.label("order_bump_count"),
            ob_rev_col.label("order_bump_revenue_cents"),
            revenue_col.label("revenue_cents"),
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
        func.coalesce(func.sum(spend_col), 0).label("t_spend"),
        func.coalesce(func.sum(revenue_col), 0).label("t_revenue"),
        func.coalesce(func.sum(impressions_col), 0).label("t_impressions"),
        func.coalesce(func.sum(clicks_col), 0).label("t_clicks"),
        func.coalesce(func.sum(link_clicks_col), 0).label("t_link_clicks"),
        func.coalesce(func.sum(lpv_col), 0).label("t_lpv"),
        func.coalesce(func.sum(ic_col), 0).label("t_ic"),
    ).one()

    totals_budget = int(sum_row.t_budget or 0)
    totals_sales = int(sum_row.t_sales or 0)
    totals_ob_count = int(sum_row.t_ob_count or 0)
    totals_ob_rev = int(sum_row.t_ob_rev or 0)
    totals_spend = int(sum_row.t_spend or 0)
    totals_revenue = int(sum_row.t_revenue or 0)
    totals_profit = totals_revenue - totals_spend
    totals_impressions = int(sum_row.t_impressions or 0)
    totals_clicks = int(sum_row.t_clicks or 0)
    totals_link_clicks = int(sum_row.t_link_clicks or 0)
    totals_eff_clicks = totals_link_clicks if totals_link_clicks > 0 else totals_clicks
    totals_lpv = int(sum_row.t_lpv or 0)
    totals_ic = int(sum_row.t_ic or 0)

    # Whitelist estrita de colunas de ordenação (sem SQL dinâmico inseguro)
    sort_expr_map = {
        "spend": spend_col,
        "status": active_rank,
        "name": entity_model.name,
        "budget": budget_col,
        "sales": sales_col,
        "order_bumps": ob_count_col,
        "order_bump_revenue": ob_rev_col,
        "revenue": revenue_col,
        "profit": profit_col,
        "roas": case((spend_col > 0, (revenue_col * 1.0) / spend_col), else_=-1.0),
        "cpc": case((eff_clicks_col > 0, (spend_col * 1.0) / eff_clicks_col), else_=-1.0),
        "ctr": case((impressions_col > 0, (eff_clicks_col * 100.0) / impressions_col), else_=-1.0),
        "cpm": case((impressions_col > 0, (spend_col * 1000.0) / impressions_col), else_=-1.0),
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
        impressions_v = int(row.impressions or 0)
        clicks_v = int(row.clicks or 0)
        link_clicks_v = int(row.link_clicks or 0)
        eff_clicks_v = link_clicks_v if link_clicks_v > 0 else clicks_v
        lpv_v = int(row.landing_page_views or 0)
        ic_v = int(row.initiate_checkout or 0)

        profit_c = rev_c - spend_c
        cpa_c = int(round(spend_c / sales_c)) if sales_c > 0 else None
        roas = round(rev_c / spend_c, 2) if spend_c > 0 else None
        cpc_c = int(round(spend_c / eff_clicks_v)) if eff_clicks_v > 0 else None
        ctr_pct = round((eff_clicks_v / impressions_v) * 100, 2) if impressions_v > 0 else None
        cpm_c = int(round((spend_c * 1000) / impressions_v)) if impressions_v > 0 else None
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
                "order_bump_count": ob_c,
                "order_bump_revenue_cents": ob_rev_c,
                "cpa_cents": cpa_c,
                "spend_cents": spend_c,
                "revenue_cents": rev_c,
                "profit_cents": profit_c,
                "roas": roas,
                "impressions": impressions_v,
                "clicks": clicks_v,
                "link_clicks": link_clicks_v,
                "cpc_cents": cpc_c,
                "ctr_percent": ctr_pct,
                "cpm_cents": cpm_c,
                "landing_page_views": lpv_v,
                "cost_per_view_cents": cost_per_view_c,
                "initiate_checkout": ic_v,
                "cost_per_ic_cents": cost_per_ic_c,
            }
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
            "order_bump_count": totals_ob_count,
            "order_bump_revenue_cents": totals_ob_rev,
            "cpa_cents": int(round(totals_spend / totals_sales)) if totals_sales > 0 else None,
            "spend_cents": totals_spend,
            "revenue_cents": totals_revenue,
            "profit_cents": totals_profit,
            "roas": round(totals_revenue / totals_spend, 2) if totals_spend > 0 else None,
            "impressions": totals_impressions,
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
        },
    }
