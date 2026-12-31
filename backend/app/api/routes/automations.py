import logging
from typing import Any, Dict, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import require_admin
from app.db.session import get_db
from app.models import AdAutomationRule, User
from app.services.automation_rules import (
    evaluate_all_active_rules,
    evaluate_rule,
    list_logs_paginated,
    list_rules_paginated,
    serialize_rule,
)
from app.services.infra_monitor import validate_safe_webhook_url

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/automations", tags=["Regras Automáticas"])


class AutomationRulePayload(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    is_active: bool = True
    scope: Literal["campaign", "adset", "ad"] = "adset"
    date_window: Literal["today", "last_3d", "last_7d"] = "today"
    condition_type: Literal["spend_no_sales", "cpa_above", "roas_above"] = "spend_no_sales"
    threshold_spend_cents: int = Field(default=0, ge=0, le=100_000_000)
    threshold_cpa_cents: int = Field(default=0, ge=0, le=100_000_000)
    threshold_roas: float = Field(default=0.0, ge=0.0, le=1000.0)
    min_sales_count: int = Field(default=0, ge=0, le=100_000)
    action_type: Literal["notify_only", "pause_and_notify"] = "notify_only"
    webhook_url: Optional[str] = Field(default=None, max_length=500)
    cooldown_minutes: int = Field(default=180, ge=5, le=10_080)


def _validate_rule_payload(payload: AutomationRulePayload) -> Optional[str]:
    if payload.condition_type == "spend_no_sales" and payload.threshold_spend_cents <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Informe o limite de gasto (maior que R$ 0,00) para a regra Stop-Loss.",
        )
    if payload.condition_type == "cpa_above" and payload.threshold_cpa_cents <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Informe o CPA limite (maior que R$ 0,00) para a regra.",
        )
    if payload.condition_type == "roas_above" and payload.threshold_roas <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Informe o ROAS mínimo (maior que 0) para a regra de escala.",
        )
    try:
        return validate_safe_webhook_url(payload.webhook_url)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("/rules")
def list_automation_rules(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
) -> Dict[str, Any]:
    return list_rules_paginated(db=db, page=page, limit=limit)


@router.post("/rules", status_code=status.HTTP_201_CREATED)
def create_automation_rule(
    payload: AutomationRulePayload,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
) -> Dict[str, Any]:
    safe_webhook = _validate_rule_payload(payload)
    rule = AdAutomationRule(
        name=payload.name.strip(),
        is_active=payload.is_active,
        scope=payload.scope,
        date_window=payload.date_window,
        condition_type=payload.condition_type,
        threshold_spend_cents=payload.threshold_spend_cents,
        threshold_cpa_cents=payload.threshold_cpa_cents,
        threshold_roas=payload.threshold_roas,
        min_sales_count=payload.min_sales_count,
        action_type=payload.action_type,
        webhook_url=safe_webhook,
        cooldown_minutes=payload.cooldown_minutes,
        created_by_user_id=current_admin.id,
    )
    db.add(rule)
    db.commit()
    db.refresh(rule)
    logger.info("Regra automática criada: id=%s nome=%s", rule.id, rule.name)
    return {"item": serialize_rule(rule)}


@router.put("/rules/{rule_id}")
def update_automation_rule(
    rule_id: int,
    payload: AutomationRulePayload,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
) -> Dict[str, Any]:
    rule = db.query(AdAutomationRule).filter(AdAutomationRule.id == rule_id).first()
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Regra não encontrada.")
    safe_webhook = _validate_rule_payload(payload)

    rule.name = payload.name.strip()
    rule.is_active = payload.is_active
    rule.scope = payload.scope
    rule.date_window = payload.date_window
    rule.condition_type = payload.condition_type
    rule.threshold_spend_cents = payload.threshold_spend_cents
    rule.threshold_cpa_cents = payload.threshold_cpa_cents
    rule.threshold_roas = payload.threshold_roas
    rule.min_sales_count = payload.min_sales_count
    rule.action_type = payload.action_type
    rule.webhook_url = safe_webhook
    rule.cooldown_minutes = payload.cooldown_minutes
    db.commit()
    db.refresh(rule)
    logger.info("Regra automática atualizada: id=%s nome=%s", rule.id, rule.name)
    return {"item": serialize_rule(rule)}


@router.patch("/rules/{rule_id}/toggle")
def toggle_automation_rule(
    rule_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
) -> Dict[str, Any]:
    rule = db.query(AdAutomationRule).filter(AdAutomationRule.id == rule_id).first()
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Regra não encontrada.")
    rule.is_active = not bool(rule.is_active)
    db.commit()
    db.refresh(rule)
    return {"item": serialize_rule(rule)}


@router.delete("/rules/{rule_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_automation_rule(
    rule_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
) -> Response:
    rule = db.query(AdAutomationRule).filter(AdAutomationRule.id == rule_id).first()
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Regra não encontrada.")
    db.delete(rule)
    db.commit()
    logger.info("Regra automática excluída: id=%s", rule_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/rules/{rule_id}/simulate")
async def simulate_automation_rule(
    rule_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
) -> Dict[str, Any]:
    """Dry-run seguro: mostra o que a regra atingiria agora sem pausar nem disparar webhook."""
    rule = db.query(AdAutomationRule).filter(AdAutomationRule.id == rule_id).first()
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Regra não encontrada.")
    return await evaluate_rule(db=db, rule=rule, dry_run=True)


@router.post("/run-now")
async def run_automation_rules_now(
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
) -> Dict[str, Any]:
    """Avalia todas as regras ativas imediatamente."""
    return await evaluate_all_active_rules(db=db)


@router.get("/logs")
def list_automation_logs(
    rule_id: Optional[int] = Query(default=None),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
) -> Dict[str, Any]:
    return list_logs_paginated(db=db, rule_id=rule_id, page=page, limit=limit)
