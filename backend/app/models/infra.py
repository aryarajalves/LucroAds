from datetime import date, datetime
from typing import Optional

from sqlalchemy import Boolean, Date, DateTime, Float, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.timezone import now_business
from app.db.session import Base


class InfraAlertSetting(Base):
    __tablename__ = "infra_alert_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    pool_alert_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    pool_alert_percent: Mapped[int] = mapped_column(Integer, default=75, nullable=False)
    ram_alert_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    ram_alert_percent: Mapped[int] = mapped_column(Integer, default=80, nullable=False)
    cpu_alert_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    cpu_alert_percent: Mapped[int] = mapped_column(Integer, default=85, nullable=False)
    cooldown_minutes: Mapped[int] = mapped_column(Integer, default=15, nullable=False)
    webhook_url: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    notify_normalized: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_business, onupdate=now_business
    )


class InfraMetricPeak(Base):
    __tablename__ = "infra_metric_peaks"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    # Chave horária no Horário de Brasília: YYYY-MM-DD HH:00
    peak_hour: Mapped[str] = mapped_column(String(20), unique=True, index=True, nullable=False)
    peak_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    max_ram_percent: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    max_ram_gb: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    max_ram_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    max_cpu_percent: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    max_cpu_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    max_db_active: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    max_db_occupancy_percent: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    max_db_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_business, onupdate=now_business
    )
