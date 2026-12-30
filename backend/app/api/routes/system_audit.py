import math
from datetime import datetime
from typing import Any, Dict, List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.api.deps import require_super_admin
from app.db.session import get_db
from app.models import SystemHealthAudit, User
from app.schemas.schemas import PaginatedResponse
from app.services.system_health_audit_service import (
    attach_ui_audit_report,
    run_system_health_audit,
)

router = APIRouter(prefix="/system-audit", tags=["Auditoria da Plataforma"])


class AuditRunRequest(BaseModel):
    simulate_db_write: bool = True


class UiAuditSectionPayload(BaseModel):
    section_id: str = Field(..., min_length=1, max_length=120)
    label: str = Field(..., min_length=1, max_length=180)
    buttons_tested: int = Field(default=0, ge=0, le=5000)
    duration_ms: float = Field(default=0.0, ge=0.0)
    status: Literal["ok", "error"] = "ok"
    errors: List[str] = Field(default_factory=list, max_length=200)


class UiAuditReportPayload(BaseModel):
    total_sections: int = Field(default=0, ge=0, le=500)
    ok_sections: int = Field(default=0, ge=0, le=500)
    total_buttons_tested: int = Field(default=0, ge=0, le=50000)
    duration_ms: float = Field(default=0.0, ge=0.0)
    sections: List[UiAuditSectionPayload] = Field(default_factory=list, max_length=200)


class SystemAuditOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    trigger_type: str
    status: str
    triggered_by_user_id: Optional[int] = None
    duration_ms: float
    error_count: int
    warning_count: int
    avg_db_query_ms: float
    max_db_query_ms: float
    total_sql_queries: int
    issues_json: List[Dict[str, Any]]
    perf_metrics_json: Dict[str, Any]
    created_at: datetime


@router.post("/run", response_model=SystemAuditOut, status_code=status.HTTP_201_CREATED)
def run_audit(
    payload: AuditRunRequest = AuditRunRequest(),
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_super_admin),
) -> SystemAuditOut:
    audit = run_system_health_audit(
        db=db,
        triggered_by_user_id=current_admin.id,
        simulate_db_write=payload.simulate_db_write,
        trigger_type="manual",
    )
    return SystemAuditOut.model_validate(audit)


@router.patch("/history/{audit_id}/ui-audit", response_model=SystemAuditOut)
def patch_ui_audit(
    audit_id: int,
    payload: UiAuditReportPayload,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_super_admin),
) -> SystemAuditOut:
    audit = attach_ui_audit_report(db, audit_id, payload.model_dump())
    if not audit:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Registro de auditoria não encontrado.",
        )
    return SystemAuditOut.model_validate(audit)


@router.get("/history", response_model=PaginatedResponse[SystemAuditOut])
def list_audit_history(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=10, ge=1, le=100),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_super_admin),
) -> PaginatedResponse[SystemAuditOut]:
    q = db.query(SystemHealthAudit)
    total = q.count()
    items = (
        q.order_by(SystemHealthAudit.created_at.desc(), SystemHealthAudit.id.desc())
        .offset((page - 1) * limit)
        .limit(limit)
        .all()
    )
    return PaginatedResponse(
        items=[SystemAuditOut.model_validate(i) for i in items],
        total=total,
        page=page,
        limit=limit,
        total_pages=max(1, math.ceil(total / limit)) if total > 0 else 1,
    )


@router.delete("/history/{audit_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_audit_history(
    audit_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_super_admin),
) -> None:
    audit = db.query(SystemHealthAudit).filter(SystemHealthAudit.id == audit_id).first()
    if not audit:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Registro de auditoria não encontrado.",
        )
    db.delete(audit)
    db.commit()
