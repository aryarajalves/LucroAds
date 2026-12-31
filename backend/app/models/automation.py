from datetime import datetime
from typing import Any, Dict, Optional

from sqlalchemy import JSON, BigInteger, Boolean, DateTime, Float, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.timezone import now_business
from app.db.session import Base


class AdAutomationRule(Base):
    __tablename__ = "ad_automation_rules"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, index=True)
    scope: Mapped[str] = mapped_column(String(24), nullable=False, default="adset")  # campaign | adset | ad
    date_window: Mapped[str] = mapped_column(String(24), nullable=False, default="today")  # today | last_3d | last_7d
    condition_type: Mapped[str] = mapped_column(
        String(32), nullable=False, default="spend_no_sales"
    )  # spend_no_sales | cpa_above | roas_above
    threshold_spend_cents: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    threshold_cpa_cents: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    threshold_roas: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    min_sales_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    action_type: Mapped[str] = mapped_column(
        String(32), nullable=False, default="notify_only"
    )  # notify_only | pause_and_notify
    webhook_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    cooldown_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=180)
    last_triggered_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_by_user_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_business, nullable=False, index=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_business, onupdate=now_business, nullable=False
    )


class AdAutomationLog(Base):
    __tablename__ = "ad_automation_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    rule_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("ad_automation_rules.id", ondelete="CASCADE"), nullable=False, index=True
    )
    rule_name: Mapped[str] = mapped_column(String(120), nullable=False)
    entity_level: Mapped[str] = mapped_column(String(24), nullable=False)
    entity_id: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    entity_name: Mapped[str] = mapped_column(String(255), nullable=False)
    action_taken: Mapped[str] = mapped_column(
        String(32), nullable=False
    )  # notified | paused_and_notified | simulated | error
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="success")  # success | error
    reason: Mapped[str] = mapped_column(String(500), nullable=False)
    metrics_snapshot: Mapped[Dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    error_message: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_business, nullable=False, index=True
    )
