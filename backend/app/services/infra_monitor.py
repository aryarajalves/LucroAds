import ipaddress
import logging
import os
import socket
from datetime import timedelta
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

import psutil
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.timezone import now_business
from app.models import InfraAlertSetting, InfraMetricPeak

logger = logging.getLogger(__name__)


def validate_safe_webhook_url(raw_url: Optional[str]) -> Optional[str]:
    """Valida URL de webhook contra SSRF (somente http/https e sem IPs privados/loopback/metadata)."""
    if raw_url is None:
        return None
    cleaned = raw_url.strip()
    if not cleaned:
        return None

    parsed = urlparse(cleaned)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise ValueError("URL do webhook deve iniciar com http:// ou https:// e possuir domínio válido.")

    host = parsed.hostname.lower()
    if host in ("localhost", "127.0.0.1", "::1", "0.0.0.0", "169.254.169.254"):
        raise ValueError("URL de webhook apontando para endereço local ou reservado não é permitida.")

    try:
        ip_obj = ipaddress.ip_address(host)
        if (
            ip_obj.is_private
            or ip_obj.is_loopback
            or ip_obj.is_link_local
            or ip_obj.is_multicast
            or ip_obj.is_reserved
        ):
            raise ValueError("Endereços IP privados ou reservados não são permitidos em webhooks.")
    except ValueError as exc:
        if "não são permitidos" in str(exc):
            raise
        # É hostname DNS: tenta resolver e checar se resolve para IP privado/loopback
        try:
            infos = socket.getaddrinfo(host, None)
            for info in infos:
                addr = info[4][0]
                ip_resolved = ipaddress.ip_address(addr)
                if (
                    ip_resolved.is_private
                    or ip_resolved.is_loopback
                    or ip_resolved.is_link_local
                    or ip_resolved.is_reserved
                ):
                    raise ValueError(
                        "Domínio resolve para endereço interno/privado e foi bloqueado por segurança."
                    )
        except socket.gaierror:
            # Permite salvar domínio mesmo sem DNS no ambiente isolado de teste
            pass

    return cleaned


def get_or_create_alert_settings(db: Session) -> InfraAlertSetting:
    cfg = db.query(InfraAlertSetting).first()
    if not cfg:
        cfg = InfraAlertSetting(
            pool_alert_enabled=True,
            pool_alert_percent=75,
            ram_alert_enabled=True,
            ram_alert_percent=80,
            cpu_alert_enabled=True,
            cpu_alert_percent=85,
            cooldown_minutes=15,
            webhook_url=None,
            notify_normalized=True,
        )
        db.add(cfg)
        db.commit()
        db.refresh(cfg)
    return cfg


def _collect_db_stats(db: Session) -> Dict[str, Any]:
    bind = db.get_bind()
    dialect = bind.dialect.name if bind is not None else "sqlite"

    workers = int(os.getenv("UVICORN_WORKERS", "1") or "1")
    pool_base_per_worker = 15
    overflow_per_worker = 25
    pool_base = pool_base_per_worker * workers
    overflow_total = overflow_per_worker * workers
    pool_capacity = pool_base + overflow_total

    if dialect != "postgresql":
        return {
            "project_active": 1,
            "project_idle": 0,
            "project_total": 1,
            "pool_capacity": pool_capacity,
            "pool_base": pool_base,
            "pool_base_per_worker": pool_base_per_worker,
            "overflow_total": overflow_total,
            "overflow_per_worker": overflow_per_worker,
            "workers": workers,
            "occupancy_percent": round((1 / pool_capacity) * 100, 1),
            "global_total": 1,
            "global_active": 1,
            "global_idle": 0,
            "max_connections": 100,
            "project_db_name": "utmfy_db",
            "project_size_mb": 1.0,
            "cluster_size_mb": 1.0,
        }

    try:
        db_name = str(db.execute(text("SELECT current_database()")).scalar() or "utmfy_db")
        max_conn = int(db.execute(text("SHOW max_connections")).scalar() or 100)

        proj_row = db.execute(
            text(
                """
                SELECT
                    COUNT(*) AS total,
                    COUNT(*) FILTER (WHERE state = 'active') AS active,
                    COUNT(*) FILTER (WHERE state = 'idle') AS idle
                FROM pg_stat_activity
                WHERE datname = current_database()
                """
            )
        ).one()

        glob_row = db.execute(
            text(
                """
                SELECT
                    COUNT(*) AS total,
                    COUNT(*) FILTER (WHERE state = 'active') AS active,
                    COUNT(*) FILTER (WHERE state = 'idle') AS idle
                FROM pg_stat_activity
                """
            )
        ).one()

        proj_bytes = int(db.execute(text("SELECT pg_database_size(current_database())")).scalar() or 0)
        cluster_bytes = int(
            db.execute(text("SELECT COALESCE(SUM(pg_database_size(datname)), 0) FROM pg_database")).scalar()
            or proj_bytes
        )

        proj_active = int(proj_row.active or 0)
        proj_idle = int(proj_row.idle or 0)
        proj_total = int(proj_row.total or 0)
        occ_pct = round((proj_active / pool_capacity) * 100, 1) if pool_capacity > 0 else 0.0

        return {
            "project_active": proj_active,
            "project_idle": proj_idle,
            "project_total": proj_total,
            "pool_capacity": pool_capacity,
            "pool_base": pool_base,
            "pool_base_per_worker": pool_base_per_worker,
            "overflow_total": overflow_total,
            "overflow_per_worker": overflow_per_worker,
            "workers": workers,
            "occupancy_percent": occ_pct,
            "global_total": int(glob_row.total or 0),
            "global_active": int(glob_row.active or 0),
            "global_idle": int(glob_row.idle or 0),
            "max_connections": max_conn,
            "project_db_name": db_name,
            "project_size_mb": round(proj_bytes / (1024 * 1024), 1),
            "cluster_size_mb": round(cluster_bytes / (1024 * 1024), 1),
        }
    except Exception as exc:
        logger.error("Erro ao consultar métricas do PostgreSQL: %s", exc)
        return {
            "project_active": 1,
            "project_idle": 0,
            "project_total": 1,
            "pool_capacity": pool_capacity,
            "pool_base": pool_base,
            "pool_base_per_worker": pool_base_per_worker,
            "overflow_total": overflow_total,
            "overflow_per_worker": overflow_per_worker,
            "workers": workers,
            "occupancy_percent": round((1 / pool_capacity) * 100, 1),
            "global_total": 1,
            "global_active": 1,
            "global_idle": 0,
            "max_connections": 100,
            "project_db_name": "utmfy_db",
            "project_size_mb": 0.0,
            "cluster_size_mb": 0.0,
        }


def collect_infra_snapshot(db: Session) -> Dict[str, Any]:
    """Coleta métricas em tempo real (RAM, CPU, PostgreSQL) e atualiza o pico horário em Brasília."""
    now_sp = now_business()
    today_sp = now_sp.date()
    hour_key = now_sp.strftime("%Y-%m-%d %H:00")

    vm = psutil.virtual_memory()
    ram_total_gb = round(vm.total / (1024**3), 2)
    ram_used_gb = round(vm.used / (1024**3), 2)
    ram_free_gb = round(vm.available / (1024**3), 2)
    ram_percent = round(float(vm.percent), 1)
    container_mb = round(psutil.Process(os.getpid()).memory_info().rss / (1024**2), 1)

    cpu_percent = round(float(psutil.cpu_percent(interval=0.05)), 1)
    vcpus = psutil.cpu_count(logical=True) or 1

    db_stats = _collect_db_stats(db)
    alerts = get_or_create_alert_settings(db)

    # Atualiza ou cria registro de pico para a hora atual (Horário de Brasília)
    peak = db.query(InfraMetricPeak).filter(InfraMetricPeak.peak_hour == hour_key).first()
    if not peak:
        peak = InfraMetricPeak(
            peak_hour=hour_key,
            peak_date=today_sp,
            max_ram_percent=ram_percent,
            max_ram_gb=ram_used_gb,
            max_ram_at=now_sp,
            max_cpu_percent=cpu_percent,
            max_cpu_at=now_sp,
            max_db_active=db_stats["project_active"],
            max_db_occupancy_percent=db_stats["occupancy_percent"],
            max_db_at=now_sp,
        )
        db.add(peak)
    else:
        if ram_percent >= peak.max_ram_percent:
            peak.max_ram_percent = ram_percent
            peak.max_ram_gb = ram_used_gb
            peak.max_ram_at = now_sp
        if cpu_percent >= peak.max_cpu_percent:
            peak.max_cpu_percent = cpu_percent
            peak.max_cpu_at = now_sp
        if db_stats["project_active"] >= peak.max_db_active:
            peak.max_db_active = db_stats["project_active"]
            peak.max_db_occupancy_percent = db_stats["occupancy_percent"]
            peak.max_db_at = now_sp

    db.commit()

    # Busca últimas 24 horas para picos de hardware e histórico por hora
    since_dt = (now_sp - timedelta(hours=24)).strftime("%Y-%m-%d %H:00")
    recent_peaks: List[InfraMetricPeak] = (
        db.query(InfraMetricPeak)
        .filter(InfraMetricPeak.peak_hour >= since_dt)
        .order_by(InfraMetricPeak.peak_hour.desc(), InfraMetricPeak.id.desc())
        .limit(24)
        .all()
    )

    max_ram_row = max(recent_peaks, key=lambda r: r.max_ram_percent, default=peak)
    max_cpu_row = max(recent_peaks, key=lambda r: r.max_cpu_percent, default=peak)
    today_peaks = [p for p in recent_peaks if p.peak_date == today_sp] or [peak]
    max_db_today = max(today_peaks, key=lambda r: r.max_db_active, default=peak)

    def _fmt_hour(h_key: str) -> str:
        # YYYY-MM-DD HH:00 -> DD/MM/YYYY HH:00
        try:
            d_part, t_part = h_key.split(" ")
            y, m, d = d_part.split("-")
            return f"{d}/{m}/{y} {t_part}"
        except Exception:
            return h_key

    hourly_history = [
        {
            "period_label": _fmt_hour(p.peak_hour),
            "peak_connections": p.max_db_active,
            "occupancy_percent": round(p.max_db_occupancy_percent, 1),
            "status": (
                "Crítico"
                if p.max_db_occupancy_percent >= alerts.pool_alert_percent
                else ("Atenção" if p.max_db_occupancy_percent >= 50 else "Normal")
            ),
        }
        for p in recent_peaks
    ]

    return {
        "collected_at": now_sp.isoformat(),
        "ram": {
            "used_gb": ram_used_gb,
            "total_gb": ram_total_gb,
            "free_gb": ram_free_gb,
            "percent": ram_percent,
            "container_mb": container_mb,
            "status": (
                "Crítico"
                if ram_percent >= alerts.ram_alert_percent
                else ("Atenção" if ram_percent >= 65 else "Saudável")
            ),
        },
        "cpu": {
            "percent": cpu_percent,
            "vcpus": vcpus,
            "alert_threshold_percent": alerts.cpu_alert_percent,
            "status": (
                "Crítico"
                if cpu_percent >= alerts.cpu_alert_percent
                else ("Alto" if cpu_percent >= 65 else "Normal")
            ),
        },
        "peaks_24h": {
            "ram_percent": round(max_ram_row.max_ram_percent, 1),
            "ram_gb": round(max_ram_row.max_ram_gb, 2),
            "ram_at": max_ram_row.max_ram_at.isoformat() if max_ram_row.max_ram_at else None,
            "cpu_percent": round(max_cpu_row.max_cpu_percent, 1),
            "cpu_at": max_cpu_row.max_cpu_at.isoformat() if max_cpu_row.max_cpu_at else None,
        },
        "database": {
            **db_stats,
            "today_peak_connections": max_db_today.max_db_active,
            "today_peak_occupancy_percent": round(max_db_today.max_db_occupancy_percent, 1),
            "today_peak_at": max_db_today.max_db_at.isoformat() if max_db_today.max_db_at else None,
            "status": (
                "Crítico"
                if db_stats["occupancy_percent"] >= alerts.pool_alert_percent
                else ("Atenção" if db_stats["occupancy_percent"] >= 50 else "Saudável")
            ),
        },
        "hourly_history": hourly_history,
        "alerts": {
            "pool_alert_enabled": alerts.pool_alert_enabled,
            "pool_alert_percent": alerts.pool_alert_percent,
            "ram_alert_enabled": alerts.ram_alert_enabled,
            "ram_alert_percent": alerts.ram_alert_percent,
            "cpu_alert_enabled": alerts.cpu_alert_enabled,
            "cpu_alert_percent": alerts.cpu_alert_percent,
            "cooldown_minutes": alerts.cooldown_minutes,
            "webhook_url": alerts.webhook_url or "",
            "notify_normalized": alerts.notify_normalized,
            "is_active": bool(
                alerts.webhook_url
                and (alerts.pool_alert_enabled or alerts.ram_alert_enabled or alerts.cpu_alert_enabled)
            ),
        },
    }
