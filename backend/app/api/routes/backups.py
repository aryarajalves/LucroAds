import logging
import math
from datetime import timedelta
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.api.deps import require_super_admin
from app.core.timezone import now_business
from app.db.session import get_db
from app.models import BackupRecord, User
from app.schemas.schemas import PaginatedResponse
from app.services.backup_service import (
    MAX_IMPORT_SIZE_BYTES,
    _delete_stored_object,
    _normalize_prefix,
    apply_retention_policy,
    get_backup_overview,
    get_or_create_backup_settings,
    read_backup_bytes,
    restore_backup_record,
    run_backup_now,
    sanitize_display_filename,
    save_imported_backup,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/backups", tags=["Backup Automático (S3)"])


class BackupRecordOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    filename: str
    storage_backend: str
    size_bytes: int
    backup_type: str
    created_at: Any


class BackupSettingUpdate(BaseModel):
    enabled: bool = True
    interval_hours: int = Field(default=6, ge=1, le=168)
    s3_prefix: str = Field(default="utmfy/backups/", min_length=1, max_length=255)
    max_retention: int = Field(default=30, ge=1, le=365)


class BackupRenameRequest(BaseModel):
    filename: str = Field(..., min_length=3, max_length=200)


@router.get("/overview")
def backup_overview(
    db: Session = Depends(get_db),
    _admin: User = Depends(require_super_admin),
) -> Dict[str, Any]:
    return get_backup_overview(db)


@router.get("", response_model=PaginatedResponse[BackupRecordOut])
def list_backups(
    backup_type: Optional[str] = Query(default=None, max_length=32),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_super_admin),
) -> PaginatedResponse[BackupRecordOut]:
    q = db.query(BackupRecord)
    if backup_type and backup_type.lower() != "all":
        q = q.filter(BackupRecord.backup_type == backup_type.lower())
    total = q.count()
    items = (
        q.order_by(BackupRecord.created_at.desc(), BackupRecord.id.desc())
        .offset((page - 1) * limit)
        .limit(limit)
        .all()
    )
    return PaginatedResponse(
        items=[BackupRecordOut.model_validate(i) for i in items],
        total=total,
        page=page,
        limit=limit,
        total_pages=max(1, math.ceil(total / limit)) if total > 0 else 1,
    )


@router.post("/run", response_model=BackupRecordOut, status_code=status.HTTP_201_CREATED)
def trigger_manual_backup(
    db: Session = Depends(get_db),
    _admin: User = Depends(require_super_admin),
) -> BackupRecordOut:
    try:
        rec = run_backup_now(db, backup_type="manual")
        return BackupRecordOut.model_validate(rec)
    except Exception as exc:
        logger.error("Erro ao executar backup manual: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Falha ao gerar backup: {exc}",
        )


@router.put("/settings")
def update_backup_settings(
    payload: BackupSettingUpdate,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_super_admin),
) -> Dict[str, Any]:
    cfg = get_or_create_backup_settings(db)
    cfg.enabled = payload.enabled
    cfg.interval_hours = payload.interval_hours
    cfg.s3_prefix = _normalize_prefix(payload.s3_prefix)
    cfg.max_retention = payload.max_retention
    cfg.next_backup_at = (
        now_business() + timedelta(hours=payload.interval_hours) if payload.enabled else None
    )
    db.commit()
    apply_retention_policy(db, cfg.max_retention)
    return get_backup_overview(db)


@router.post("/import", response_model=BackupRecordOut, status_code=status.HTTP_201_CREATED)
async def import_backup_file(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_super_admin),
) -> BackupRecordOut:
    chunks = []
    total_read = 0
    while True:
        chunk = await file.read(1024 * 1024)
        if not chunk:
            break
        total_read += len(chunk)
        if total_read > MAX_IMPORT_SIZE_BYTES:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="Arquivo excede o limite máximo de 200 MB.",
            )
        chunks.append(chunk)

    try:
        rec = save_imported_backup(db, file.filename or "", b"".join(chunks))
        return BackupRecordOut.model_validate(rec)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))


@router.get("/{backup_id}/download")
def download_backup(
    backup_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_super_admin),
) -> Response:
    rec = db.query(BackupRecord).filter(BackupRecord.id == backup_id).first()
    if not rec:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Backup não encontrado.")
    try:
        content = read_backup_bytes(rec)
    except FileNotFoundError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Arquivo físico de backup não encontrado.",
        )
    return Response(
        content=content,
        media_type="application/octet-stream",
        headers={"Content-Disposition": f'attachment; filename="{rec.filename}"'},
    )


@router.patch("/{backup_id}/rename", response_model=BackupRecordOut)
def rename_backup(
    backup_id: int,
    payload: BackupRenameRequest,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_super_admin),
) -> BackupRecordOut:
    rec = db.query(BackupRecord).filter(BackupRecord.id == backup_id).first()
    if not rec:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Backup não encontrado.")
    rec.filename = sanitize_display_filename(payload.filename)
    db.commit()
    db.refresh(rec)
    return BackupRecordOut.model_validate(rec)


@router.post("/{backup_id}/restore")
def restore_backup(
    backup_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_super_admin),
) -> Dict[str, str]:
    rec = db.query(BackupRecord).filter(BackupRecord.id == backup_id).first()
    if not rec:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Backup não encontrado.")
    try:
        restore_backup_record(db, rec)
        return {"status": "restored", "filename": rec.filename}
    except Exception as exc:
        logger.error("Erro ao restaurar backup id=%s: %s", backup_id, exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Erro ao restaurar backup: {exc}",
        )


@router.delete("/{backup_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_backup(
    backup_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_super_admin),
) -> None:
    rec = db.query(BackupRecord).filter(BackupRecord.id == backup_id).first()
    if not rec:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Backup não encontrado.")
    _delete_stored_object(rec)
    db.delete(rec)
    db.commit()
