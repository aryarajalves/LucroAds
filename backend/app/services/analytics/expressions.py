from sqlalchemy import case, func

from app.models import Order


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


def _organic_source_label_expr():
    """Resolve a etiqueta de origem de vendas orgânicas/não atribuídas (PostgreSQL e SQLite)."""
    return func.coalesce(
        func.nullif(func.trim(Order.sck), ""),
        func.nullif(func.trim(Order.utm_source), ""),
        func.nullif(func.trim(Order.src), ""),
        "Direto / Sem UTM",
    )
