from datetime import date, datetime
from typing import Optional

from sqlalchemy import (
    BigInteger,
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.timezone import now_business
from app.db.session import Base


class AdAccount(Base):
    __tablename__ = "ad_accounts"
    __table_args__ = (
        UniqueConstraint("platform", "external_id", name="uq_ad_account_platform_ext"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    platform: Mapped[str] = mapped_column(String(32), default="meta", index=True, nullable=False)
    external_id: Mapped[str] = mapped_column(String(128), index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    currency: Mapped[str] = mapped_column(String(10), default="BRL", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="ACTIVE", index=True, nullable=False)
    timezone_name: Mapped[str] = mapped_column(
        String(64), default="America/Sao_Paulo", nullable=False
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    last_sync_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_business)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_business, onupdate=now_business
    )


class AdCampaign(Base):
    __tablename__ = "ad_campaigns"
    __table_args__ = (
        UniqueConstraint("platform", "external_id", name="uq_ad_campaign_platform_ext"),
        Index("ix_ad_campaigns_account_status", "ad_account_id", "status"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    platform: Mapped[str] = mapped_column(String(32), default="meta", index=True, nullable=False)
    ad_account_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("ad_accounts.id", ondelete="CASCADE"), index=True, nullable=False
    )
    external_id: Mapped[str] = mapped_column(String(128), index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(255), index=True, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="ACTIVE", index=True, nullable=False)
    objective: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    category: Mapped[str] = mapped_column(String(24), default="sales", index=True, nullable=False)
    is_hidden: Mapped[bool] = mapped_column(Boolean, default=False, index=True, nullable=False)
    daily_budget_cents: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    lifetime_budget_cents: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    last_sync_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_business, onupdate=now_business
    )


class AdSet(Base):
    __tablename__ = "ad_sets"
    __table_args__ = (
        UniqueConstraint("platform", "external_id", name="uq_ad_set_platform_ext"),
        Index("ix_ad_sets_campaign_status", "campaign_id", "status"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    platform: Mapped[str] = mapped_column(String(32), default="meta", index=True, nullable=False)
    ad_account_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("ad_accounts.id", ondelete="CASCADE"), index=True, nullable=False
    )
    campaign_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("ad_campaigns.id", ondelete="CASCADE"), index=True, nullable=False
    )
    external_id: Mapped[str] = mapped_column(String(128), index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(255), index=True, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="ACTIVE", index=True, nullable=False)
    daily_budget_cents: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    lifetime_budget_cents: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    last_sync_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_business, onupdate=now_business
    )


class AdCreative(Base):
    __tablename__ = "ad_creatives"
    __table_args__ = (
        UniqueConstraint("platform", "external_id", name="uq_ad_creative_platform_ext"),
        Index("ix_ad_creatives_adset_status", "ad_set_id", "status"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    platform: Mapped[str] = mapped_column(String(32), default="meta", index=True, nullable=False)
    ad_account_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("ad_accounts.id", ondelete="CASCADE"), index=True, nullable=False
    )
    campaign_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("ad_campaigns.id", ondelete="CASCADE"), index=True, nullable=False
    )
    ad_set_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("ad_sets.id", ondelete="CASCADE"), index=True, nullable=False
    )
    external_id: Mapped[str] = mapped_column(String(128), index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(255), index=True, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="ACTIVE", index=True, nullable=False)
    last_sync_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_business, onupdate=now_business
    )


class AdMetricDaily(Base):
    __tablename__ = "ad_metrics_daily"
    __table_args__ = (
        UniqueConstraint("platform", "ad_id", "metric_date", name="uq_metric_platform_ad_date"),
        Index("ix_metrics_date_account", "metric_date", "ad_account_id"),
        Index("ix_metrics_date_campaign", "metric_date", "campaign_id"),
        Index("ix_metrics_date_adset", "metric_date", "ad_set_id"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    platform: Mapped[str] = mapped_column(String(32), default="meta", index=True, nullable=False)
    ad_account_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("ad_accounts.id", ondelete="CASCADE"), nullable=False
    )
    campaign_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("ad_campaigns.id", ondelete="CASCADE"), nullable=False
    )
    ad_set_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("ad_sets.id", ondelete="CASCADE"), nullable=False
    )
    ad_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("ad_creatives.id", ondelete="CASCADE"), nullable=False
    )
    metric_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    spend_cents: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    impressions: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    reach: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    clicks: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    link_clicks: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    landing_page_views: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    initiate_checkout: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    video_3s_views: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    video_thruplay: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_business, onupdate=now_business
    )
