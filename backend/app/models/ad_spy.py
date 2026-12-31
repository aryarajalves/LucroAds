from datetime import date, datetime
from typing import Any, List, Optional

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.timezone import now_business
from app.db.session import Base


class SpyCollection(Base):
    """Pasta/coleção para organizar anúncios salvos no Swipe File."""

    __tablename__ = "spy_collections"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    description: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    color: Mapped[str] = mapped_column(String(20), nullable=False, default="blue")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_business, nullable=False
    )


class SpySavedAd(Base):
    """Anúncio de referência salvo no Swipe File com interpretação automática e mídia protegida."""

    __tablename__ = "spy_saved_ads"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    collection_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("spy_collections.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    external_ad_id: Mapped[Optional[str]] = mapped_column(String(120), nullable=True, index=True)
    source_provider: Mapped[str] = mapped_column(String(30), nullable=False, default="manual")
    page_name: Mapped[str] = mapped_column(String(180), nullable=False, index=True)
    page_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    ad_library_url: Mapped[Optional[str]] = mapped_column(String(600), nullable=True)

    media_type: Mapped[str] = mapped_column(String(20), nullable=False, default="video", index=True)
    original_media_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    stored_media_key: Mapped[Optional[str]] = mapped_column(String(300), nullable=True)
    storage_backend: Mapped[str] = mapped_column(String(20), nullable=False, default="none")
    thumbnail_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    ad_copy: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    headline: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    cta_text: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    destination_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    funnel_type: Mapped[str] = mapped_column(String(30), nullable=False, default="other", index=True)
    started_at: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    active_days: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    variations_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    scale_status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="testing", index=True
    )

    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    tags_json: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)
    ai_analysis_json: Mapped[Optional[dict[str, Any]]] = mapped_column(JSON, nullable=True)
    funnel_snapshot_json: Mapped[Optional[dict[str, Any]]] = mapped_column(JSON, nullable=True)
    transcript_json: Mapped[Optional[dict[str, Any]]] = mapped_column(JSON, nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_business, nullable=False, index=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_business, onupdate=now_business, nullable=False
    )


class SpyProviderSetting(Base):
    """Configuração de provedores de busca (Direto / Apify / SearchApi) e IA do Espião."""

    __tablename__ = "spy_provider_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    preferred_provider: Mapped[str] = mapped_column(String(30), nullable=False, default="direct")
    apify_token: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    apify_actor_id: Mapped[Optional[str]] = mapped_column(String(180), nullable=True)
    searchapi_key: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    ai_provider: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    ai_model: Mapped[str] = mapped_column(String(80), nullable=False, default="gpt-5.4-mini")
    ai_api_key: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_business, onupdate=now_business, nullable=False
    )


class SpyCompetitor(Base):
    """Página concorrente monitorada no Radar de Concorrentes do Espião."""

    __tablename__ = "spy_competitors"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False, index=True)
    search_query: Mapped[str] = mapped_column(String(160), nullable=False)
    page_id: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    page_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    country: Mapped[str] = mapped_column(String(8), nullable=False, default="BR")
    notes: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, index=True)
    active_ads_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    scaling_ads_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    last_status: Mapped[str] = mapped_column(String(20), nullable=False, default="pending")
    last_error: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    last_checked_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_business, nullable=False, index=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_business, onupdate=now_business, nullable=False
    )


class SpyBlockedAdvertiser(Base):
    """Anunciante bloqueado (Blacklist) para ser ocultado automaticamente das buscas do Espião."""

    __tablename__ = "spy_blocked_advertisers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    page_name: Mapped[str] = mapped_column(String(180), nullable=False)
    normalized_name: Mapped[str] = mapped_column(String(180), nullable=False, unique=True, index=True)
    page_id: Mapped[Optional[str]] = mapped_column(String(80), nullable=True, index=True)
    reason: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now_business, nullable=False, index=True
    )
