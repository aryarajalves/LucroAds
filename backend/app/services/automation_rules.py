import logging
import math
from datetime import timedelta
from typing import Any, Dict, List, Optional, Tuple

import httpx
from sqlalchemy.orm import Session

from app.core.timezone import get_business_tz, now_business
from app.models import AdAutomationLog, AdAutomationRule
from app.services.analytics import list_meta_level_paginated
from app.services.infra_monitor import validate_safe_webhook_url
from app.services.meta_sync import MetaAdsSyncService

logger = logging.getLogger(__name__)

SCOPE_TO_META_LEVEL = {
    "campaign": "campaigns",
    "adset": "adsets",
    "ad": "ads",
}

META_LEVEL_TO_SCOPE = {v: k for k, v in SCOPE_TO_META_LEVEL.items()}

SCOPE_LABELS = {
    "campaign": "Campanha",
    "adset": "Conjunto",
    "ad": "Anúncio",
}


def _fmt_brl(cents: int) -> str:
    val = cents / 100.0
    return f"R$ {val:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")


def serialize_rule(rule: AdAutomationRule) -> Dict[str, Any]:
    return {
        "id": rule.id,
        "name": rule.name,
        "is_active": bool(rule.is_active),
        "scope": rule.scope,
        "date_window": rule.date_window,
        "condition_type": rule.condition_type,
        "threshold_spend_cents": int(rule.threshold_spend_cents or 0),
        "threshold_cpa_cents": int(rule.threshold_cpa_cents or 0),
        "threshold_roas": float(rule.threshold_roas or 0.0),
        "min_sales_count": int(rule.min_sales_count or 0),
        "action_type": rule.action_type,
        "webhook_url": rule.webhook_url,
        "cooldown_minutes": int(rule.cooldown_minutes or 180),
        "last_triggered_at": rule.last_triggered_at.isoformat() if rule.last_triggered_at else None,
        "created_at": rule.created_at.isoformat() if rule.created_at else None,
        "updated_at": rule.updated_at.isoformat() if rule.updated_at else None,
    }


def serialize_log(log: AdAutomationLog) -> Dict[str, Any]:
    return {
        "id": log.id,
        "rule_id": log.rule_id,
        "rule_name": log.rule_name,
        "entity_level": log.entity_level,
        "entity_id": log.entity_id,
        "entity_name": log.entity_name,
        "action_taken": log.action_taken,
        "status": log.status,
        "reason": log.reason,
        "metrics_snapshot": log.metrics_snapshot or {},
        "error_message": log.error_message,
        "created_at": log.created_at.isoformat() if log.created_at else None,
    }


def _check_condition(rule: AdAutomationRule, item: Dict[str, Any]) -> Tuple[bool, str]:
    spend_c = int(item.get("spend_cents") or 0)
    sales_c = int(item.get("sales_count") or 0)
    cpa_c = item.get("cpa_cents")
    roas_v = item.get("roas")

    if rule.condition_type == "spend_no_sales":
        limit_c = int(rule.threshold_spend_cents or 0)
        if limit_c > 0 and spend_c >= limit_c and sales_c == 0:
            return (
                True,
                f"Gastou {_fmt_brl(spend_c)} (>= {_fmt_brl(limit_c)}) com 0 vendas no período.",
            )
        return False, ""

    if rule.condition_type == "cpa_above":
        limit_cpa = int(rule.threshold_cpa_cents or 0)
        min_sales = max(1, int(rule.min_sales_count or 1))
        if limit_cpa > 0 and sales_c >= min_sales and cpa_c is not None and int(cpa_c) >= limit_cpa:
            return (
                True,
                f"CPA em {_fmt_brl(int(cpa_c))} (>= {_fmt_brl(limit_cpa)}) com {sales_c} venda(s).",
            )
        return False, ""

    if rule.condition_type == "roas_above":
        min_roas = float(rule.threshold_roas or 0.0)
        min_sales = max(1, int(rule.min_sales_count or 1))
        if min_roas > 0 and sales_c >= min_sales and roas_v is not None and float(roas_v) >= min_roas:
            return (
                True,
                f"ROAS em {float(roas_v):.2f}x (>= {min_roas:.2f}x) com {sales_c} venda(s) — pronto para escala.",
            )
        return False, ""

    return False, ""


def _is_in_cooldown(db: Session, rule: AdAutomationRule, entity_id: int) -> bool:
    cooldown_min = int(rule.cooldown_minutes or 0)
    if cooldown_min <= 0:
        return False
    last_log = (
        db.query(AdAutomationLog)
        .filter(
            AdAutomationLog.rule_id == rule.id,
            AdAutomationLog.entity_id == entity_id,
            AdAutomationLog.action_taken != "simulated",
            AdAutomationLog.status == "success",
        )
        .order_by(AdAutomationLog.created_at.desc(), AdAutomationLog.id.desc())
        .first()
    )
    if not last_log or not last_log.created_at:
        return False
    now_sp = now_business()
    last_ts = last_log.created_at
    if last_ts.tzinfo is None:
        last_ts = last_ts.replace(tzinfo=get_business_tz())
    return (now_sp - last_ts) < timedelta(minutes=cooldown_min)


async def _send_rule_webhook(
    webhook_url: str,
    payload: Dict[str, Any],
    http_client: Optional[httpx.AsyncClient] = None,
) -> None:
    safe_url = validate_safe_webhook_url(webhook_url)
    if not safe_url:
        return
    if http_client is not None:
        resp = await http_client.post(safe_url, json=payload, timeout=8.0)
    else:
        async with httpx.AsyncClient(timeout=8.0, follow_redirects=False) as client:
            resp = await client.post(safe_url, json=payload)
    if resp.status_code >= 400:
        raise RuntimeError(f"Webhook respondeu HTTP {resp.status_code}.")


async def evaluate_rule(
    db: Session,
    rule: AdAutomationRule,
    dry_run: bool = False,
    meta_service: Optional[MetaAdsSyncService] = None,
    http_client: Optional[httpx.AsyncClient] = None,
) -> Dict[str, Any]:
    """Avalia uma regra contra as entidades ativas de vendas da Meta Ads."""
    level = SCOPE_TO_META_LEVEL.get(rule.scope, "adsets")
    data = list_meta_level_paginated(
        db=db,
        level=level,
        preset=rule.date_window,
        status_filter="ACTIVE",
        category="sales",
        include_hidden=False,
        sort_by="spend",
        sort_dir="desc",
        page=1,
        limit=100,
        include_rule_alerts=False,
    )
    items = data.get("items") or []
    matches: List[Dict[str, Any]] = []
    executed_count = 0
    skipped_cooldown = 0
    errors_count = 0

    service = meta_service or MetaAdsSyncService()

    for item in items:
        matched, reason = _check_condition(rule, item)
        if not matched:
            continue

        entity_id = int(item["id"])
        entity_name = str(item["name"])
        snapshot = {
            "spend_cents": int(item.get("spend_cents") or 0),
            "sales_count": int(item.get("sales_count") or 0),
            "order_bump_count": int(item.get("order_bump_count") or 0),
            "revenue_cents": int(item.get("revenue_cents") or 0),
            "profit_cents": int(item.get("profit_cents") or 0),
            "cpa_cents": item.get("cpa_cents"),
            "roas": item.get("roas"),
        }

        in_cooldown = _is_in_cooldown(db, rule, entity_id)
        if dry_run:
            matches.append(
                {
                    "entity_id": entity_id,
                    "entity_name": entity_name,
                    "entity_level": level,
                    "reason": reason,
                    "would_action": rule.action_type,
                    "in_cooldown": in_cooldown,
                    "metrics_snapshot": snapshot,
                }
            )
            continue

        if in_cooldown:
            skipped_cooldown += 1
            continue

        # Execução real isolada por entidade (falha parcial não interrompe o lote)
        action_taken = "notified"
        status_str = "success"
        err_msg: Optional[str] = None
        try:
            if rule.action_type == "pause_and_notify":
                await service.update_entity(
                    db=db,
                    level=level,
                    entity_id=entity_id,
                    status="PAUSED",
                )
                action_taken = "paused_and_notified"

            if rule.webhook_url:
                scope_label = SCOPE_LABELS.get(rule.scope, rule.scope)
                action_label = (
                    "PAUSADO AUTOMATICAMENTE na Meta Ads"
                    if action_taken == "paused_and_notified"
                    else "Alerta de monitoramento (sem pausa)"
                )
                webhook_payload = {
                    "event": "lucroads_automation_triggered",
                    "rule_id": rule.id,
                    "rule_name": rule.name,
                    "action_taken": action_taken,
                    "entity_level": level,
                    "entity_id": entity_id,
                    "entity_name": entity_name,
                    "reason": reason,
                    "metrics": snapshot,
                    "message": (
                        f"[LucroAds] Regra '{rule.name}' disparada!\n"
                        f"{scope_label}: {entity_name}\n"
                        f"Motivo: {reason}\n"
                        f"Ação: {action_label}"
                    ),
                    "triggered_at": now_business().isoformat(),
                }
                await _send_rule_webhook(rule.webhook_url, webhook_payload, http_client=http_client)

            executed_count += 1
            rule.last_triggered_at = now_business()
        except Exception as exc:
            status_str = "error"
            action_taken = "error"
            err_msg = str(exc)[:490]
            errors_count += 1
            logger.error(
                "Erro ao executar regra automática id=%s (%s) na entidade %s/%s: %s",
                rule.id,
                rule.name,
                level,
                entity_id,
                exc,
            )

        log_rec = AdAutomationLog(
            rule_id=rule.id,
            rule_name=rule.name,
            entity_level=level,
            entity_id=entity_id,
            entity_name=entity_name[:255],
            action_taken=action_taken,
            status=status_str,
            reason=reason[:500],
            metrics_snapshot=snapshot,
            error_message=err_msg,
        )
        db.add(log_rec)
        db.commit()

        matches.append(
            {
                "entity_id": entity_id,
                "entity_name": entity_name,
                "entity_level": level,
                "reason": reason,
                "action_taken": action_taken,
                "status": status_str,
                "error_message": err_msg,
                "metrics_snapshot": snapshot,
            }
        )

    return {
        "rule_id": rule.id,
        "rule_name": rule.name,
        "dry_run": dry_run,
        "evaluated_entities": len(items),
        "matched_count": len(matches),
        "executed_count": executed_count,
        "skipped_cooldown": skipped_cooldown,
        "errors_count": errors_count,
        "matches": matches,
    }


async def evaluate_all_active_rules(
    db: Session,
    meta_service: Optional[MetaAdsSyncService] = None,
    http_client: Optional[httpx.AsyncClient] = None,
) -> Dict[str, Any]:
    """Avalia todas as regras ativas em ordem determinística, isolando falhas por regra."""
    rules = (
        db.query(AdAutomationRule)
        .filter(AdAutomationRule.is_active.is_(True))
        .order_by(AdAutomationRule.id.asc())
        .all()
    )
    results: List[Dict[str, Any]] = []
    total_executed = 0
    total_errors = 0
    for rule in rules:
        try:
            res = await evaluate_rule(
                db=db,
                rule=rule,
                dry_run=False,
                meta_service=meta_service,
                http_client=http_client,
            )
            results.append(res)
            total_executed += int(res["executed_count"])
            total_errors += int(res["errors_count"])
        except Exception as exc:
            total_errors += 1
            logger.error("Falha isolada ao avaliar regra automática id=%s: %s", rule.id, exc)
            results.append(
                {
                    "rule_id": rule.id,
                    "rule_name": rule.name,
                    "error": str(exc),
                }
            )
    if rules:
        logger.info(
            "Avaliação de regras automáticas concluída: %d regra(s), %d ação(ões), %d erro(s).",
            len(rules),
            total_executed,
            total_errors,
        )
    return {
        "rules_evaluated": len(rules),
        "total_executed": total_executed,
        "total_errors": total_errors,
        "results": results,
    }


def list_rules_paginated(db: Session, page: int = 1, limit: int = 20) -> Dict[str, Any]:
    page = max(1, page)
    limit = min(max(1, limit), 100)
    q = db.query(AdAutomationRule)
    total = q.count()
    total_pages = max(1, math.ceil(total / limit)) if total > 0 else 1
    rows = (
        q.order_by(AdAutomationRule.created_at.desc(), AdAutomationRule.id.desc())
        .offset((page - 1) * limit)
        .limit(limit)
        .all()
    )
    return {
        "items": [serialize_rule(r) for r in rows],
        "total": total,
        "page": page,
        "limit": limit,
        "total_pages": total_pages,
    }


def list_logs_paginated(
    db: Session,
    rule_id: Optional[int] = None,
    page: int = 1,
    limit: int = 20,
) -> Dict[str, Any]:
    page = max(1, page)
    limit = min(max(1, limit), 100)
    q = db.query(AdAutomationLog)
    if rule_id is not None:
        q = q.filter(AdAutomationLog.rule_id == rule_id)
    total = q.count()
    total_pages = max(1, math.ceil(total / limit)) if total > 0 else 1
    rows = (
        q.order_by(AdAutomationLog.created_at.desc(), AdAutomationLog.id.desc())
        .offset((page - 1) * limit)
        .limit(limit)
        .all()
    )
    return {
        "items": [serialize_log(r) for r in rows],
        "total": total,
        "page": page,
        "limit": limit,
        "total_pages": total_pages,
    }


def get_active_rule_alerts_for_entities(
    db: Session,
    level: str,
    entity_ids: List[int],
) -> Dict[int, List[Dict[str, Any]]]:
    """Avalia regras automáticas ativas para destacar linhas na tabela Meta Ads."""
    if not entity_ids:
        return {}
    scope = META_LEVEL_TO_SCOPE.get(level)
    if not scope:
        return {}

    rules = (
        db.query(AdAutomationRule)
        .filter(
            AdAutomationRule.is_active.is_(True),
            AdAutomationRule.scope == scope,
        )
        .order_by(AdAutomationRule.id.asc())
        .all()
    )
    if not rules:
        return {}

    target_ids = set(entity_ids)
    rules_by_window: Dict[str, List[AdAutomationRule]] = {}
    for rule in rules:
        rules_by_window.setdefault(rule.date_window, []).append(rule)

    alerts_by_id: Dict[int, List[Dict[str, Any]]] = {}
    for date_window, win_rules in rules_by_window.items():
        data = list_meta_level_paginated(
            db=db,
            level=level,
            preset=date_window,
            status_filter="ACTIVE",
            category="sales",
            include_hidden=False,
            sort_by="spend",
            sort_dir="desc",
            page=1,
            limit=100,
            include_rule_alerts=False,
        )
        for item in data.get("items") or []:
            eid = int(item["id"])
            if eid not in target_ids:
                continue
            for rule in win_rules:
                matched, reason = _check_condition(rule, item)
                if matched:
                    alerts_by_id.setdefault(eid, []).append(
                        {
                            "rule_id": rule.id,
                            "rule_name": rule.name,
                            "condition_type": rule.condition_type,
                            "action_type": rule.action_type,
                            "date_window": rule.date_window,
                            "reason": reason,
                        }
                    )

    return alerts_by_id
