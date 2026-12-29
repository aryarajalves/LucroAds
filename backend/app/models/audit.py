from datetime import datetime
from typing import Any, Dict, List, Optional

from sqlalchemy import DateTime, Float, ForeignKey, Integer, JSON, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.timezone import now_business
from app.db.session import Base


class SystemHealthAudit(Base):
    __tablename__ = "system_health_audits"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    trigger_type: Mapped[str] = mapped_column(String(24), default="manual", nullable=False)
    # ok | warning | critical
    status: Mapped[str] = mapped_column(String(24), default="ok", index=True, nullable=False)
    triggered_by_user_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    duration_ms: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    error_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    warning_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    avg_db_query_ms: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    max_db_query_ms: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    total_sql_queries: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    issues_json: Mapped[List[Dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    perf_metrics_json: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_business, index=True, nullable=False
    )
