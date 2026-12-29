import gzip
import logging
import os
import re
import subprocess
import tempfile
import uuid
from datetime import timedelta
from pathlib import Path
from typing import Any, Dict, Optional, Tuple
from urllib.parse import urlparse

import boto3
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.timezone import now_business
from app.models import BackupRecord, BackupSetting

logger = logging.getLogger(__name__)

ALLOWED_EXTENSIONS = (".dump.gz", ".dump", ".sql")
MAX_IMPORT_SIZE_BYTES = 200 * 1024 * 1024  # 200 MB
SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9._-]")


def is_b2_configured() -> bool:
    s = get_settings()
    return bool(
        s.b2_endpoint_url.strip()
        and s.b2_key_id.strip()
        and s.b2_application_key.strip()
        and s.b2_bucket_name.strip()
    )


def _get_s3_client():
    s = get_settings()
    return boto3.client(
        "s3",
        endpoint_url=s.b2_endpoint_url.strip(),
        region_name=s.b2_region.strip() or "us-west-004",
        aws_access_key_id=s.b2_key_id.strip(),
        aws_secret_access_key=s.b2_application_key.strip(),
    )


def _get_local_backup_dir() -> Path:
    base = Path(get_settings().backup_local_dir).resolve()
    base.mkdir(parents=True, exist_ok=True)
    return base


def _safe_local_path(storage_key: str) -> Path:
    base = _get_local_backup_dir()
    candidate = (base / Path(storage_key).name).resolve()
    if not candidate.is_relative_to(base):
        raise ValueError("Caminho de arquivo de backup inválido.")
    return candidate


def _normalize_prefix(prefix: str) -> str:
    cleaned = (prefix or "utmfy/backups/").strip().lstrip("/")
    if cleaned and not cleaned.endswith("/"):
        cleaned += "/"
    return cleaned or "utmfy/backups/"


def extract_allowed_extension(filename: str) -> Optional[str]:
    lower = (filename or "").strip().lower()
    for ext in ALLOWED_EXTENSIONS:
        if lower.endswith(ext):
            return ext
    return None


def sanitize_display_filename(name: str, fallback_ext: str = ".dump.gz") -> str:
    base = Path(name or "").name.strip()
    cleaned = SAFE_FILENAME_RE.sub("_", base)
    if not cleaned:
        cleaned = f"utmfy_backup_{uuid.uuid4().hex[:8]}{fallback_ext}"
    if not extract_allowed_extension(cleaned):
        cleaned = f"{cleaned}{fallback_ext}"
    return cleaned[:200]


def get_or_create_backup_settings(db: Session) -> BackupSetting:
    cfg = db.query(BackupSetting).first()
    if not cfg:
        now_sp = now_business()
        cfg = BackupSetting(
            enabled=True,
            interval_hours=6,
            s3_prefix=_normalize_prefix(get_settings().b2_backup_prefix),
            max_retention=30,
            next_backup_at=now_sp + timedelta(hours=6),
        )
        db.add(cfg)
        db.commit()
        db.refresh(cfg)
    return cfg


def _generate_dump_gzip_bytes(db: Session) -> bytes:
    """Executa pg_dump (PostgreSQL) ou gera snapshot compactado em ambiente SQLite de testes."""
    settings = get_settings()
    url = settings.database_url

    if url.startswith("postgresql"):
        parsed = urlparse(url.replace("postgresql+psycopg://", "postgresql://"))
        env = os.environ.copy()
        if parsed.password:
            env["PGPASSWORD"] = parsed.password

        cmd = [
            "pg_dump",
            "-h",
            parsed.hostname or "postgres",
            "-p",
            str(parsed.port or 5432),
            "-U",
            parsed.username or "postgres",
            "-d",
            (parsed.path or "/postgres").lstrip("/"),
            "-F",
            "c",
        ]
        result = subprocess.run(cmd, env=env, capture_output=True, check=False, timeout=180)
        if result.returncode != 0:
            err_msg = result.stderr.decode("utf-8", errors="replace").strip()
            raise RuntimeError(f"Falha no pg_dump: {err_msg or 'erro desconhecido'}")
        return gzip.compress(result.stdout)

    # Fallback para testes em SQLite
    ts = now_business().isoformat()
    sample_sql = f"-- UTMFY SQLite Snapshot {ts}\nSELECT 1;\n".encode("utf-8")
    return gzip.compress(sample_sql)


def _store_bytes(prefix: str, safe_key_name: str, data: bytes) -> Tuple[str, str]:
    """Armazena no Backblaze B2 (S3) quando configurado, ou no volume local."""
    if is_b2_configured():
        s = get_settings()
        key = f"{_normalize_prefix(prefix)}{safe_key_name}"
        client = _get_s3_client()
        client.put_object(Bucket=s.b2_bucket_name.strip(), Key=key, Body=data)
        return key, "b2"

    local_path = _safe_local_path(safe_key_name)
    local_path.write_bytes(data)
    return local_path.name, "local"


def _delete_stored_object(record: BackupRecord) -> None:
    if record.storage_backend == "b2" and is_b2_configured():
        try:
            s = get_settings()
            _get_s3_client().delete_object(
                Bucket=s.b2_bucket_name.strip(), Key=record.storage_key
            )
        except Exception as exc:
            logger.error("Erro ao remover objeto %s do Backblaze B2: %s", record.storage_key, exc)
    else:
        try:
            path = _safe_local_path(record.storage_key)
            if path.exists():
                path.unlink()
        except Exception as exc:
            logger.error("Erro ao remover arquivo local %s: %s", record.storage_key, exc)


def read_backup_bytes(record: BackupRecord) -> bytes:
    if record.storage_backend == "b2" and is_b2_configured():
        s = get_settings()
        obj = _get_s3_client().get_object(
            Bucket=s.b2_bucket_name.strip(), Key=record.storage_key
        )
        return obj["Body"].read()

    path = _safe_local_path(record.storage_key)
    if not path.exists():
        raise FileNotFoundError("Arquivo de backup não encontrado no armazenamento.")
    return path.read_bytes()


def apply_retention_policy(db: Session, max_retention: int) -> int:
    """Remove os backups mais antigos caso ultrapasse max_retention."""
    max_keep = max(1, max_retention)
    records = (
        db.query(BackupRecord)
        .order_by(BackupRecord.created_at.desc(), BackupRecord.id.desc())
        .all()
    )
    if len(records) <= max_keep:
        return 0

    removed = 0
    for old in records[max_keep:]:
        _delete_stored_object(old)
        db.delete(old)
        removed += 1
    db.commit()
    if removed:
        logger.info("Política de retenção removeu %s backup(s) antigo(s).", removed)
    return removed


def run_backup_now(db: Session, backup_type: str = "manual") -> BackupRecord:
    cfg = get_or_create_backup_settings(db)
    now_sp = now_business()
    filename = f"utmfy_backup_{now_sp.strftime('%Y_%m_%d_%H_%M_%S')}.dump.gz"
    safe_key_name = f"{uuid.uuid4().hex}_{filename}"

    dump_bytes = _generate_dump_gzip_bytes(db)
    storage_key, backend = _store_bytes(cfg.s3_prefix, safe_key_name, dump_bytes)

    rec = BackupRecord(
        filename=filename,
        storage_key=storage_key,
        storage_backend=backend,
        size_bytes=len(dump_bytes),
        backup_type=backup_type,
        created_at=now_sp,
    )
    db.add(rec)

    cfg.last_backup_at = now_sp
    cfg.next_backup_at = now_sp + timedelta(hours=cfg.interval_hours) if cfg.enabled else None
    db.commit()
    db.refresh(rec)

    apply_retention_policy(db, cfg.max_retention)
    logger.info(
        "Backup criado com sucesso: id=%s arquivo=%s tipo=%s backend=%s bytes=%s",
        rec.id,
        rec.filename,
        rec.backup_type,
        rec.storage_backend,
        rec.size_bytes,
    )
    return rec


def save_imported_backup(db: Session, original_filename: str, content: bytes) -> BackupRecord:
    ext = extract_allowed_extension(original_filename)
    if not ext:
        raise ValueError("Formato inválido. Envie apenas arquivos .dump, .dump.gz ou .sql.")
    if len(content) == 0:
        raise ValueError("O arquivo enviado está vazio.")
    if len(content) > MAX_IMPORT_SIZE_BYTES:
        raise ValueError("Arquivo excede o limite máximo de 200 MB.")

    cfg = get_or_create_backup_settings(db)
    display_name = sanitize_display_filename(original_filename, fallback_ext=ext)
    safe_key_name = f"{uuid.uuid4().hex}{ext}"

    storage_key, backend = _store_bytes(cfg.s3_prefix, safe_key_name, content)
    rec = BackupRecord(
        filename=display_name,
        storage_key=storage_key,
        storage_backend=backend,
        size_bytes=len(content),
        backup_type="importado",
        created_at=now_business(),
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    apply_retention_policy(db, cfg.max_retention)
    return rec


def restore_backup_record(db: Session, record: BackupRecord) -> None:
    """Restaura um backup .dump, .dump.gz ou .sql no PostgreSQL (sem shell=True)."""
    settings = get_settings()
    url = settings.database_url
    raw_bytes = read_backup_bytes(record)

    if not url.startswith("postgresql"):
        # Ambiente SQLite de testes: valida descompressão/leitura sem sobrescrever engine
        if record.filename.lower().endswith(".gz"):
            gzip.decompress(raw_bytes)
        return

    parsed = urlparse(url.replace("postgresql+psycopg://", "postgresql://"))
    env = os.environ.copy()
    if parsed.password:
        env["PGPASSWORD"] = parsed.password

    data_to_restore = gzip.decompress(raw_bytes) if record.filename.lower().endswith(".gz") else raw_bytes
    is_sql = record.filename.lower().endswith(".sql")

    with tempfile.NamedTemporaryFile(delete=False) as tmp:
        tmp.write(data_to_restore)
        tmp_path = tmp.name

    try:
        if is_sql:
            cmd = [
                "psql",
                "-h",
                parsed.hostname or "postgres",
                "-p",
                str(parsed.port or 5432),
                "-U",
                parsed.username or "postgres",
                "-d",
                (parsed.path or "/postgres").lstrip("/"),
                "-f",
                tmp_path,
            ]
        else:
            cmd = [
                "pg_restore",
                "--clean",
                "--if-exists",
                "--no-owner",
                "-h",
                parsed.hostname or "postgres",
                "-p",
                str(parsed.port or 5432),
                "-U",
                parsed.username or "postgres",
                "-d",
                (parsed.path or "/postgres").lstrip("/"),
                tmp_path,
            ]
        res = subprocess.run(cmd, env=env, capture_output=True, check=False, timeout=240)
        if res.returncode != 0:
            err = res.stderr.decode("utf-8", errors="replace").strip()
            raise RuntimeError(f"Erro ao restaurar backup: {err or 'falha no pg_restore/psql'}")
    finally:
        try:
            os.unlink(tmp_path)
        except OSError:
            pass


def get_backup_overview(db: Session) -> Dict[str, Any]:
    cfg = get_or_create_backup_settings(db)
    total_count = db.query(func.count(BackupRecord.id)).scalar() or 0
    total_bytes = db.query(func.coalesce(func.sum(BackupRecord.size_bytes), 0)).scalar() or 0
    latest = (
        db.query(BackupRecord)
        .order_by(BackupRecord.created_at.desc(), BackupRecord.id.desc())
        .first()
    )
    b2_ok = is_b2_configured()

    return {
        "last_backup_at": latest.created_at.isoformat() if latest else None,
        "last_backup_filename": latest.filename if latest else None,
        "next_backup_at": cfg.next_backup_at.isoformat() if (cfg.enabled and cfg.next_backup_at) else None,
        "interval_hours": cfg.interval_hours,
        "total_backups": int(total_count),
        "max_retention": cfg.max_retention,
        "total_size_mb": round(int(total_bytes) / (1024 * 1024), 2),
        "b2_connected": b2_ok,
        "storage_label": "Backblaze B2 (Nuvem)" if b2_ok else "Armazenamento Local (B2 pendente)",
        "settings": {
            "enabled": cfg.enabled,
            "interval_hours": cfg.interval_hours,
            "s3_prefix": cfg.s3_prefix,
            "max_retention": cfg.max_retention,
        },
    }
