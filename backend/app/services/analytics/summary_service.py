from datetime import date, timedelta
from typing import Any, Dict, Optional

from sqlalchemy import case, func
from sqlalchemy.orm import Session

from app.core.timezone import resolve_date_range
from app.models import (
    AdCampaign,
    AdMetricDaily,
    Expense,
    FinanceSetting,
    Order,
    Product,
)
from app.services.analytics.expressions import (
    _effective_order_fee_expr,
    _effective_order_net_expr,
)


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
    origin_type: str = "all",
) -> Dict[str, Any]:
    """Agrega KPIs do painel Resumo diretamente no banco (COUNT/SUM/GROUP BY)."""
    dt_start, dt_end = resolve_date_range(preset, start_date, end_date)
    settings_fin = db.query(FinanceSetting).first()
    coprod_shares = bool(settings_fin.coproducer_shares_traffic) if settings_fin else False
    eff_net = _effective_order_net_expr(coprod_shares)
    eff_fee = _effective_order_fee_expr(coprod_shares)
    origin_norm = origin_type if origin_type in ("all", "paid", "organic") else "all"

    # 1. Pedidos no período
    base_order_q = db.query(Order).filter(Order.order_date >= dt_start, Order.order_date <= dt_end)
    if ad_account_id and origin_norm != "organic":
        base_order_q = base_order_q.filter(Order.attributed_account_id == ad_account_id)
    if traffic_source:
        base_order_q = base_order_q.filter(func.lower(Order.utm_source) == traffic_source.lower())
    if platform:
        base_order_q = base_order_q.filter(func.lower(Order.platform) == platform.lower())
    if product_id:
        base_order_q = base_order_q.filter(Order.product_id == product_id)

    # Resumo global de vendas orgânicas no período (para badge/indicador no Resumo)
    organic_base_q = db.query(Order).filter(
        Order.order_date >= dt_start,
        Order.order_date <= dt_end,
        Order.status == "approved",
        Order.attributed_campaign_id.is_(None),
    )
    if platform:
        organic_base_q = organic_base_q.filter(func.lower(Order.platform) == platform.lower())
    if product_id:
        organic_base_q = organic_base_q.filter(Order.product_id == product_id)

    org_agg = organic_base_q.with_entities(
        func.coalesce(
            func.sum(case((Order.is_order_bump.is_(False), 1), else_=0)), 0
        ).label("org_main_count"),
        func.coalesce(
            func.sum(case((Order.is_order_bump.is_(True), 1), else_=0)), 0
        ).label("org_ob_count"),
        func.coalesce(func.sum(eff_net), 0).label("org_net_rev"),
        func.coalesce(func.sum(Order.gross_amount_cents), 0).label("org_gross_rev"),
    ).one()

    total_approved_all_rev = int(
        db.query(func.coalesce(func.sum(eff_net), 0))
        .filter(
            Order.order_date >= dt_start,
            Order.order_date <= dt_end,
            Order.status == "approved",
        )
        .scalar()
        or 0
    )
    org_net_rev_cents = int(org_agg.org_net_rev or 0)
    organic_summary = {
        "main_sales_count": int(org_agg.org_main_count or 0),
        "order_bump_count": int(org_agg.org_ob_count or 0),
        "net_revenue_cents": org_net_rev_cents,
        "gross_revenue_cents": int(org_agg.org_gross_rev or 0),
        "share_of_total_percent": (
            round((org_net_rev_cents / total_approved_all_rev) * 100, 1)
            if total_approved_all_rev > 0
            else 0.0
        ),
    }

    order_q = base_order_q
    if origin_norm == "paid":
        order_q = order_q.filter(Order.attributed_campaign_id.isnot(None))
    elif origin_norm == "organic":
        order_q = order_q.filter(Order.attributed_campaign_id.is_(None))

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

    if origin_norm == "organic":
        ad_spend_cents = 0
        excluded_spend_cents = 0
    elif include_non_sales:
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
    if ad_account_id and origin_norm != "organic":
        prod_cost_q = prod_cost_q.filter(Order.attributed_account_id == ad_account_id)
    if origin_norm == "paid":
        prod_cost_q = prod_cost_q.filter(Order.attributed_campaign_id.isnot(None))
    elif origin_norm == "organic":
        prod_cost_q = prod_cost_q.filter(Order.attributed_campaign_id.is_(None))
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
    if origin_norm == "organic":
        spend_by_day: Dict[date, int] = {}
    else:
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
        "origin_type": origin_norm,
        "organic_summary": organic_summary,
    }
