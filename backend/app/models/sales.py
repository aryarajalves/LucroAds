from datetime import date, datetime
from typing import Optional

from sqlalchemy import (
    BigInteger,
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.timezone import now_business
from app.db.session import Base


class Product(Base):
    __tablename__ = "products"
    __table_args__ = (
        UniqueConstraint("platform", "external_id", name="uq_product_platform_ext"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    platform: Mapped[str] = mapped_column(String(32), default="hotmart", index=True, nullable=False)
    external_id: Mapped[str] = mapped_column(String(128), index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(255), index=True, nullable=False)
    cost_cents: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_business)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_business, onupdate=now_business
    )


class Order(Base):
    __tablename__ = "orders"
    __table_args__ = (
        UniqueConstraint("platform", "external_transaction_id", name="uq_order_platform_tx"),
        Index("ix_orders_date_status", "order_date", "status"),
        Index("ix_orders_date_campaign", "order_date", "attributed_campaign_id"),
        Index("ix_orders_date_product", "order_date", "product_id"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    platform: Mapped[str] = mapped_column(String(32), default="hotmart", index=True, nullable=False)
    external_transaction_id: Mapped[str] = mapped_column(String(128), index=True, nullable=False)
    product_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("products.id", ondelete="SET NULL"), nullable=True
    )
    product_name: Mapped[str] = mapped_column(String(255), default="Produto", nullable=False)
    buyer_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    buyer_email: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    # approved | pending | refunded | chargeback | canceled
    status: Mapped[str] = mapped_column(String(32), default="pending", index=True, nullable=False)
    gross_amount_cents: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    net_amount_cents: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    platform_fee_cents: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    marketplace_fee_cents: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    currency: Mapped[str] = mapped_column(String(10), default="BRL", nullable=False)
    is_order_bump: Mapped[bool] = mapped_column(Boolean, default=False, index=True, nullable=False)
    parent_transaction_id: Mapped[Optional[str]] = mapped_column(
        String(128), index=True, nullable=True
    )

    # UTMs e parâmetros de rastreamento Hotmart (sck / src)
    utm_source: Mapped[Optional[str]] = mapped_column(String(255), index=True, nullable=True)
    utm_medium: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    utm_campaign: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    utm_content: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    utm_term: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    sck: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    src: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)

    # Atribuição vinculada às entidades de anúncio
    attributed_account_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("ad_accounts.id", ondelete="SET NULL"), index=True, nullable=True
    )
    attributed_campaign_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("ad_campaigns.id", ondelete="SET NULL"), index=True, nullable=True
    )
    attributed_ad_set_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("ad_sets.id", ondelete="SET NULL"), index=True, nullable=True
    )
    attributed_ad_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("ad_creatives.id", ondelete="SET NULL"), index=True, nullable=True
    )

    order_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    ordered_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_business)
    approved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    refunded_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    raw_event_type: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_business)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_business, onupdate=now_business
    )


class FinanceSetting(Base):
    __tablename__ = "finance_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    sales_tax_percent: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    default_gateway_fee_percent: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    default_product_cost_cents: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    coproducer_shares_traffic: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_business, onupdate=now_business
    )


class Expense(Base):
    __tablename__ = "expenses"
    __table_args__ = (Index("ix_expenses_date_category", "expense_date", "category"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    description: Mapped[str] = mapped_column(String(255), nullable=False)
    category: Mapped[str] = mapped_column(String(64), default="Geral", index=True, nullable=False)
    amount_cents: Mapped[int] = mapped_column(BigInteger, nullable=False)
    expense_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_by: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_business)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_business, onupdate=now_business
    )
