import logging
from typing import Any, Dict, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import require_super_admin
from app.core.timezone import now_business
from app.db.session import get_db
from app.models import User
from app.services.docker_logs import fetch_container_logs
from app.services.infra_monitor import (
    collect_infra_snapshot,
    get_or_create_alert_settings,
    validate_safe_webhook_url,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/infra", tags=["Infraestrutura & Recursos"])


class InfraAlertUpdate(BaseModel):
    pool_alert_enabled: bool = True
    pool_alert_percent: int = Field(default=75, ge=20, le=95)
    ram_alert_enabled: bool = True
    ram_alert_percent: int = Field(default=80, ge=50, le=95)
    cpu_alert_enabled: bool = True
    cpu_alert_percent: int = Field(default=85, ge=50, le=95)
    cooldown_minutes: int = Field(default=15, ge=1, le=1440)
    webhook_url: Optional[str] = Field(default=None, max_length=512)
    notify_normalized: bool = True


class TestWebhookRequest(BaseModel):
    webhook_url: str = Field(..., min_length=8, max_length=512)


@router.get("/metrics")
def get_infra_metrics(
    db: Session = Depends(get_db),
    _admin: User = Depends(require_super_admin),
) -> Dict[str, Any]:
    return collect_infra_snapshot(db)


@router.put("/alerts")
def update_infra_alerts(
    payload: InfraAlertUpdate,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_super_admin),
) -> Dict[str, Any]:
    try:
        safe_url = validate_safe_webhook_url(payload.webhook_url)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))

    cfg = get_or_create_alert_settings(db)
    cfg.pool_alert_enabled = payload.pool_alert_enabled
    cfg.pool_alert_percent = payload.pool_alert_percent
    cfg.ram_alert_enabled = payload.ram_alert_enabled
    cfg.ram_alert_percent = payload.ram_alert_percent
    cfg.cpu_alert_enabled = payload.cpu_alert_enabled
    cfg.cpu_alert_percent = payload.cpu_alert_percent
    cfg.cooldown_minutes = payload.cooldown_minutes
    cfg.webhook_url = safe_url
    cfg.notify_normalized = payload.notify_normalized
    db.commit()
    db.refresh(cfg)

    return {
        "pool_alert_enabled": cfg.pool_alert_enabled,
        "pool_alert_percent": cfg.pool_alert_percent,
        "ram_alert_enabled": cfg.ram_alert_enabled,
        "ram_alert_percent": cfg.ram_alert_percent,
        "cpu_alert_enabled": cfg.cpu_alert_enabled,
        "cpu_alert_percent": cfg.cpu_alert_percent,
        "cooldown_minutes": cfg.cooldown_minutes,
        "webhook_url": cfg.webhook_url or "",
        "notify_normalized": cfg.notify_normalized,
        "is_active": bool(
            cfg.webhook_url
            and (cfg.pool_alert_enabled or cfg.ram_alert_enabled or cfg.cpu_alert_enabled)
        ),
    }


@router.post("/alerts/test-webhook")
async def test_infra_webhook(
    payload: TestWebhookRequest,
    _admin: User = Depends(require_super_admin),
) -> Dict[str, Any]:
    try:
        safe_url = validate_safe_webhook_url(payload.webhook_url)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))

    if not safe_url:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Informe uma URL de webhook válida para testar.",
        )

    body = {
        "source": "UTMFY",
        "event": "INFRA_WEBHOOK_TEST",
        "message": "Teste de notificação de Infraestrutura & Recursos (UTMFY).",
        "timestamp_brasilia": now_business().strftime("%d/%m/%Y %H:%M:%S (Horário de Brasília)"),
    }
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.post(safe_url, json=body)
        if resp.status_code >= 400:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Webhook respondeu com status HTTP {resp.status_code}.",
            )
        return {"status": "ok", "http_status": resp.status_code}
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("Erro ao testar webhook de infraestrutura: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Não foi possível alcançar o webhook: {exc}",
        )


@router.get("/logs")
def get_container_logs(
    service: str = Query(default="backend", max_length=32),
    tail: int = Query(default=100, ge=10, le=1000),
    search: Optional[str] = Query(default=None, max_length=255),
    log_type: str = Query(default="all", max_length=16),
    date_str: Optional[str] = Query(default=None, alias="date", max_length=10),
    time_from: Optional[str] = Query(default=None, max_length=5),
    time_to: Optional[str] = Query(default=None, max_length=5),
    _admin: User = Depends(require_super_admin),
) -> Dict[str, Any]:
    try:
        return fetch_container_logs(
            service_key=service,
            tail=tail,
            search=search,
            log_type=log_type,
            date_str=date_str,
            time_from=time_from,
            time_to=time_to,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
