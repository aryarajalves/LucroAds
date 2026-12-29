import logging
import os
import time
from contextlib import contextmanager
from typing import Any, Dict, Generator, List, Optional

from sqlalchemy import event, text
from sqlalchemy.orm import Session

from app.core.timezone import now_business, today_business
from app.models import (
    AdAccount,
    AdCampaign,
    BackupRecord,
    Expense,
    IntegrationConfig,
    Order,
    SystemHealthAudit,
    User,
)
from app.services.analytics import get_dashboard_summary, list_meta_level_paginated
from app.services.backup_service import is_b2_configured
from app.services.docker_logs import DOCKER_SOCKET_PATH
from app.services.meta_sync import get_effective_meta_credentials

logger = logging.getLogger(__name__)


@contextmanager
def _sql_profiler(db: Session) -> Generator[Dict[str, Any], None, None]:
    """Mede quantidade e tempo em ms de todas as queries SQL executadas no bloco."""
    bind = db.get_bind()
    stats: Dict[str, Any] = {"count": 0, "total_ms": 0.0, "max_ms": 0.0}

    def before_cursor_execute(conn, _cursor, _stmt, _params, _ctx, _execmany):
        conn.info.setdefault("_audit_q_start", []).append(time.perf_counter())

    def after_cursor_execute(conn, _cursor, _stmt, _params, _ctx, _execmany):
        starts = conn.info.get("_audit_q_start")
        if starts:
            elapsed_ms = (time.perf_counter() - starts.pop()) * 1000.0
            stats["count"] += 1
            stats["total_ms"] += elapsed_ms
            if elapsed_ms > stats["max_ms"]:
                stats["max_ms"] = elapsed_ms

    event.listen(bind, "before_cursor_execute", before_cursor_execute)
    event.listen(bind, "after_cursor_execute", after_cursor_execute)
    try:
        yield stats
    finally:
        event.remove(bind, "before_cursor_execute", before_cursor_execute)
        event.remove(bind, "after_cursor_execute", after_cursor_execute)


def _speed_status(ms: float) -> str:
    if ms > 250.0:
        return "slow"
    if ms > 80.0:
        return "attention"
    return "fast"


def run_system_health_audit(
    db: Session,
    triggered_by_user_id: Optional[int] = None,
    simulate_db_write: bool = True,
    trigger_type: str = "manual",
) -> SystemHealthAudit:
    """Executa auditoria completa de integridade, velocidade SQL e integrações do LucroAds."""
    t0 = time.perf_counter()
    issues: List[Dict[str, Any]] = []
    modules_perf: List[Dict[str, Any]] = []
    checklist: List[Dict[str, Any]] = []
    integrations_health: List[Dict[str, Any]] = []

    total_queries = 0
    all_module_times: List[float] = []
    max_query_ms = 0.0

    # 1. Profiler SQL dos módulos centrais
    def _profile_module(name: str, summary_label: str, fn) -> None:
        nonlocal total_queries, max_query_ms
        m_start = time.perf_counter()
        try:
            with _sql_profiler(db) as p:
                detail = fn()
            elapsed = round((time.perf_counter() - m_start) * 1000.0, 2)
            total_queries += p["count"]
            max_query_ms = max(max_query_ms, round(p["max_ms"], 2))
            all_module_times.append(elapsed)
            st = _speed_status(elapsed)
            modules_perf.append(
                {
                    "module": name,
                    "detail": detail or summary_label,
                    "db_time_ms": elapsed,
                    "sql_queries": p["count"],
                    "status": st,
                }
            )
            if st == "slow":
                issues.append(
                    {
                        "severity": "warning",
                        "category": "performance",
                        "section": name,
                        "message": f"Consulta lenta em {name}: {elapsed:.2f} ms ({p['count']} queries).",
                        "recommendation": "Verifique índices nas tabelas envolvidas ou reduza o volume consultado.",
                    }
                )
        except Exception as exc:
            logger.error("Erro ao auditar módulo %s: %s", name, exc)
            issues.append(
                {
                    "severity": "error",
                    "category": "database",
                    "section": name,
                    "message": f"Falha ao executar consulta do módulo {name}: {exc}",
                    "recommendation": "Verifique a integridade das tabelas e logs do backend.",
                }
            )

    _profile_module(
        "Dashboard Resumo (KPIs)",
        "Agregação SQL",
        lambda: f"{get_dashboard_summary(db, preset='last_30d')['kpis']['approved_orders_count']} venda(s) 30d",
    )
    _profile_module(
        "Meta Ads (Campanhas)",
        "Hierarquia Meta",
        lambda: f"{list_meta_level_paginated(db, level='campaigns', preset='last_7d')['total']} campanha(s)",
    )
    _profile_module(
        "Gestão de Usuários",
        "RBAC / Perfis",
        lambda: f"{db.query(User).count()} usuário(s)",
    )
    _profile_module(
        "Backups & Armazenamento",
        "Dumps registrados",
        lambda: f"{db.query(BackupRecord).count()} backup(s)",
    )

    checklist.append(
        {
            "key": "sql_modules",
            "label": "Consultas & Módulos Principais",
            "status": "ok" if not any(i["severity"] == "error" for i in issues) else "error",
            "detail": f"{len(modules_perf)}/4 módulos saudáveis",
        }
    )

    # 2. Simulação Segura de Escrita no Banco com Rollback (Savepoint)
    sim_result: Dict[str, Any] = {"ran": False, "ok": True, "duration_ms": 0.0}
    if simulate_db_write:
        sim_start = time.perf_counter()
        try:
            nested = db.begin_nested()
            probe = Expense(
                description="__audit_probe_rollback__",
                category="Auditoria",
                amount_cents=100,
                expense_date=today_business(),
            )
            db.add(probe)
            db.flush()
            nested.rollback()
            sim_ms = round((time.perf_counter() - sim_start) * 1000.0, 2)
            sim_result = {"ran": True, "ok": True, "duration_ms": sim_ms}
            checklist.append(
                {
                    "key": "db_write_sim",
                    "label": "Simulação de Escrita no Banco",
                    "status": "ok",
                    "detail": f"OK ({sim_ms:.2f} ms · rollback seguro)",
                }
            )
        except Exception as exc:
            db.rollback()
            sim_result = {"ran": True, "ok": False, "duration_ms": 0.0}
            issues.append(
                {
                    "severity": "error",
                    "category": "database",
                    "section": "Simulação de Escrita",
                    "message": f"Falha na simulação de escrita com rollback: {exc}",
                    "recommendation": "Verifique permissões de escrita e espaço em disco no PostgreSQL.",
                }
            )
            checklist.append(
                {
                    "key": "db_write_sim",
                    "label": "Simulação de Escrita no Banco",
                    "status": "error",
                    "detail": "Falha na escrita",
                }
            )

    # 3. Integridade de Usuários / Super Admin
    super_admins = db.query(User).filter(User.role == "super_admin", User.is_active.is_(True)).count()
    if super_admins == 1:
        checklist.append(
            {
                "key": "rbac_superadmin",
                "label": "Integridade RBAC (Super Admin)",
                "status": "ok",
                "detail": "1 Super Admin ativo e protegido",
            }
        )
    else:
        issues.append(
            {
                "severity": "warning",
                "category": "security",
                "section": "Gestão de Usuários",
                "message": f"Foram encontrados {super_admins} Super Admin(s) ativos (esperado: 1).",
                "recommendation": "Revise a tabela de usuários para manter exatamente 1 Super Admin ativo.",
            }
        )
        checklist.append(
            {
                "key": "rbac_superadmin",
                "label": "Integridade RBAC (Super Admin)",
                "status": "warning",
                "detail": f"{super_admins} encontrado(s)",
            }
        )

    # 4. Saúde das Integrações & Plataforma
    # 4a. Banco de Dados
    pg_start = time.perf_counter()
    try:
        db.execute(text("SELECT 1"))
        pg_ms = round((time.perf_counter() - pg_start) * 1000.0, 2)
        integrations_health.append(
            {"name": "PostgreSQL (Banco)", "status": "ok", "detail": f"Conectado ({pg_ms:.2f} ms)"}
        )
    except Exception as exc:
        integrations_health.append(
            {"name": "PostgreSQL (Banco)", "status": "error", "detail": f"Erro: {exc}"}
        )
        issues.append(
            {
                "severity": "error",
                "category": "integration",
                "section": "PostgreSQL",
                "message": f"Falha ao conectar no banco de dados: {exc}",
                "recommendation": "Verifique o contêiner lucroads_postgres e a variável DATABASE_URL.",
            }
        )

    # 4b. Meta Ads
    meta_token, _, _ = get_effective_meta_credentials(db)
    meta_accounts = db.query(AdAccount).filter(AdAccount.platform == "meta").count()
    meta_campaigns = db.query(AdCampaign).filter(AdCampaign.platform == "meta").count()
    if meta_token:
        integrations_health.append(
            {
                "name": "Meta Ads (Marketing API)",
                "status": "ok",
                "detail": f"Token configurado ({meta_accounts} conta(s) · {meta_campaigns} campanha(s))",
            }
        )
    else:
        integrations_health.append(
            {
                "name": "Meta Ads (Marketing API)",
                "status": "warning",
                "detail": "META_ACCESS_TOKEN não configurado",
            }
        )
        issues.append(
            {
                "severity": "warning",
                "category": "integration",
                "section": "Meta Ads",
                "message": "Token da Meta Ads ainda não configurado.",
                "recommendation": "Preencha META_ACCESS_TOKEN no backend/.env ou em Configurações → Integrações.",
            }
        )

    # 4c. ZapJords
    zap_cfg = db.query(IntegrationConfig).filter(IntegrationConfig.platform == "zapjords").first()
    orders_count = db.query(Order).count()
    if zap_cfg and zap_cfg.is_connected:
        integrations_health.append(
            {
                "name": "ZapJords (Webhook)",
                "status": "ok",
                "detail": f"Ativo ({orders_count} pedido(s) registrados)",
            }
        )
    else:
        integrations_health.append(
            {
                "name": "ZapJords (Webhook)",
                "status": "warning",
                "detail": "Segredo ZapJords pendente",
            }
        )

    # 4d. Backblaze B2
    if is_b2_configured():
        integrations_health.append(
            {"name": "Backblaze B2 Storage", "status": "ok", "detail": "Credenciais B2 configuradas"}
        )
    else:
        integrations_health.append(
            {
                "name": "Backblaze B2 Storage",
                "status": "warning",
                "detail": "Modo Local (preencha B2_* no .env para nuvem)",
            }
        )

    # 4e. Docker Socket (Logs)
    docker_ok = os.path.exists(DOCKER_SOCKET_PATH)
    integrations_health.append(
        {
            "name": "Docker Socket (Logs)",
            "status": "ok" if docker_ok else "warning",
            "detail": "Montado em modo leitura" if docker_ok else "Socket não montado neste ambiente",
        }
    )

    checklist.append(
        {
            "key": "integrations",
            "label": "Integrações (Postgres, Meta, ZapJords, B2)",
            "status": (
                "error"
                if any(x["status"] == "error" for x in integrations_health)
                else ("warning" if any(x["status"] == "warning" for x in integrations_health) else "ok")
            ),
            "detail": f"{sum(1 for x in integrations_health if x['status'] == 'ok')}/{len(integrations_health)} ativas",
        }
    )

    err_count = sum(1 for i in issues if i["severity"] == "error")
    warn_count = sum(1 for i in issues if i["severity"] == "warning")
    overall_status = "critical" if err_count > 0 else ("warning" if warn_count > 0 else "ok")

    avg_db_ms = round(sum(all_module_times) / len(all_module_times), 2) if all_module_times else 0.0
    total_duration_ms = round((time.perf_counter() - t0) * 1000.0, 2)

    audit = SystemHealthAudit(
        trigger_type=trigger_type,
        status=overall_status,
        triggered_by_user_id=triggered_by_user_id,
        duration_ms=total_duration_ms,
        error_count=err_count,
        warning_count=warn_count,
        avg_db_query_ms=avg_db_ms,
        max_db_query_ms=round(max_query_ms, 2),
        total_sql_queries=total_queries,
        issues_json=issues,
        perf_metrics_json={
            "modules": modules_perf,
            "simulation": sim_result,
            "checklist": checklist,
            "integrations": integrations_health,
            "ui_audit": None,
        },
        created_at=now_business(),
    )
    db.add(audit)
    db.commit()
    db.refresh(audit)
    return audit


def attach_ui_audit_report(
    db: Session,
    audit_id: int,
    ui_report: Dict[str, Any],
) -> Optional[SystemHealthAudit]:
    """Anexa o relatório da varredura dinâmica de telas/botões (iframe) e recalcula status."""
    audit = db.query(SystemHealthAudit).filter(SystemHealthAudit.id == audit_id).first()
    if not audit:
        return None

    perf = dict(audit.perf_metrics_json or {})
    issues = list(audit.issues_json or [])
    checklist = [c for c in perf.get("checklist", []) if c.get("key") != "ui_sidebar_audit"]

    sections = ui_report.get("sections", [])
    total_sections = len(sections)
    ok_sections = sum(1 for s in sections if s.get("status") == "ok")
    total_buttons = int(ui_report.get("total_buttons_tested", 0))
    ui_errors = 0

    for sec in sections:
        for err_msg in sec.get("errors", []):
            ui_errors += 1
            issues.append(
                {
                    "severity": "error",
                    "category": "ui",
                    "section": sec.get("label") or sec.get("section_id") or "Interface",
                    "message": str(err_msg),
                    "recommendation": "Abra a tela indicada e verifique o console do navegador e os logs do backend.",
                }
            )

    checklist.append(
        {
            "key": "ui_sidebar_audit",
            "label": "Telas & Botões da Barra Lateral (UI)",
            "status": "error" if ui_errors > 0 else "ok",
            "detail": f"{ok_sections}/{total_sections} telas OK · {total_buttons} botões testados",
        }
    )

    perf["ui_audit"] = ui_report
    perf["checklist"] = checklist

    audit.perf_metrics_json = perf
    audit.issues_json = issues
    audit.error_count = sum(1 for i in issues if i.get("severity") == "error")
    audit.warning_count = sum(1 for i in issues if i.get("severity") == "warning")
    audit.status = (
        "critical"
        if audit.error_count > 0
        else ("warning" if audit.warning_count > 0 else "ok")
    )
    audit.duration_ms = round(audit.duration_ms + float(ui_report.get("duration_ms", 0.0)), 2)

    db.commit()
    db.refresh(audit)
    return audit
