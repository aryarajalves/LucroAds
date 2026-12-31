import hashlib
import logging
import math
import secrets
from datetime import date, timedelta
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.core.timezone import get_business_tz, now_business
from app.models import McpToken
from app.services.ad_spy.funnel_map import (
    get_spy_ad_details_for_mcp,
    list_spy_ads_for_mcp,
    save_funnel_map_to_ad,
)
from app.services.analytics import (
    get_dashboard_summary,
    list_meta_level_paginated,
    list_organic_orders_paginated,
)
from app.services.meta_sync import MetaAdsSyncService

logger = logging.getLogger(__name__)

MCP_SCOPE_DEFINITIONS: List[Dict[str, str]] = [
    {
        "key": "read_summary",
        "label": "Leitura — Resumo e KPIs",
        "description": "Consultar faturamento, gastos, lucro, ROAS, produtos e order bumps.",
    },
    {
        "key": "read_meta",
        "label": "Leitura — Meta Ads",
        "description": "Consultar contas, campanhas, conjuntos, anúncios, funil e preview de criativos.",
    },
    {
        "key": "read_organic",
        "label": "Leitura — Vendas Orgânicas",
        "description": "Consultar vendas sem anúncio vinculado e quebra por origem (SCK/UTM/Direto).",
    },
    {
        "key": "write_meta",
        "label": "Escrita — Controlar Meta Ads",
        "description": "Ativar/pausar campanhas, conjuntos ou anúncios, editar orçamento e sincronizar Meta.",
    },
    {
        "key": "read_spy",
        "label": "Leitura — Espião de Anúncios",
        "description": "Listar anúncios salvos na coleção, ler copy, transcrição e URL de funil para análise.",
    },
    {
        "key": "write_spy",
        "label": "Escrita — Salvar Mapa de Funil (Espião)",
        "description": "Gravar a árvore de decisão / mapa mental completo do funil diretamente no LucroAds.",
    },
]

VALID_MCP_SCOPES = {s["key"] for s in MCP_SCOPE_DEFINITIONS}
ALLOWED_EXPIRY_DAYS = {30, 90, 365}

MCP_TOOLS: List[Dict[str, Any]] = [
    {
        "name": "get_dashboard_summary",
        "scope": "read_summary",
        "description": "Retorna KPIs financeiros do LucroAds (Faturamento, Gastos, Lucro, ROAS, Order Bumps, Orgânico e série diária).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "preset": {
                    "type": "string",
                    "enum": ["today", "yesterday", "last_7d", "last_30d", "this_month", "last_month", "all_time", "custom"],
                    "default": "today",
                },
                "start_date": {"type": "string", "description": "YYYY-MM-DD (quando preset=custom)"},
                "end_date": {"type": "string", "description": "YYYY-MM-DD (quando preset=custom)"},
                "origin_type": {"type": "string", "enum": ["all", "paid", "organic"], "default": "all"},
                "include_non_sales": {"type": "boolean", "default": False},
            },
        },
    },
    {
        "name": "list_meta_entities",
        "scope": "read_meta",
        "description": "Lista Contas, Campanhas, Conjuntos ou Anúncios da Meta Ads com métricas completas (Vendas, OB, CPA, ROAS, CPC, CTR, CPM, Frequência, Views, IC).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "level": {"type": "string", "enum": ["accounts", "campaigns", "adsets", "ads"], "default": "campaigns"},
                "preset": {"type": "string", "default": "last_30d"},
                "start_date": {"type": "string"},
                "end_date": {"type": "string"},
                "status": {"type": "string", "enum": ["ALL", "ACTIVE", "INACTIVE"], "default": "ALL"},
                "category": {"type": "string", "enum": ["ALL", "sales", "leads", "content"], "default": "ALL"},
                "only_with_sales": {"type": "boolean", "default": False},
                "search": {"type": "string"},
                "sort_by": {"type": "string", "default": "spend"},
                "sort_dir": {"type": "string", "enum": ["asc", "desc"], "default": "desc"},
                "page": {"type": "integer", "minimum": 1, "default": 1},
                "limit": {"type": "integer", "minimum": 1, "maximum": 100, "default": 20},
            },
        },
    },
    {
        "name": "get_ad_preview",
        "scope": "read_meta",
        "description": "Retorna copy, título, CTA e URL de mídia/preview sob demanda de um anúncio da Meta Ads pelo ad_id interno.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "ad_id": {"type": "integer", "description": "ID interno do anúncio no LucroAds"},
            },
            "required": ["ad_id"],
        },
    },
    {
        "name": "list_organic_orders",
        "scope": "read_organic",
        "description": "Lista vendas orgânicas (sem campanha vinculada) com quebra por origem (SCK/UTM/Direto) e paginação.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "preset": {"type": "string", "default": "last_30d"},
                "start_date": {"type": "string"},
                "end_date": {"type": "string"},
                "search": {"type": "string"},
                "page": {"type": "integer", "minimum": 1, "default": 1},
                "limit": {"type": "integer", "minimum": 1, "maximum": 100, "default": 20},
            },
        },
    },
    {
        "name": "update_meta_entity",
        "scope": "write_meta",
        "description": "Ativa/pausa ou altera o orçamento diário (em centavos) de uma campanha, conjunto ou anúncio na Meta Ads.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "level": {"type": "string", "enum": ["campaigns", "adsets", "ads"]},
                "entity_id": {"type": "integer"},
                "status": {"type": "string", "enum": ["ACTIVE", "PAUSED"]},
                "daily_budget_cents": {"type": "integer", "minimum": 100},
            },
            "required": ["level", "entity_id"],
        },
    },
    {
        "name": "sync_meta_ads",
        "scope": "write_meta",
        "description": "Dispara sincronização manual da Meta Ads para os últimos N dias (1 a 90).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "days_back": {"type": "integer", "minimum": 1, "maximum": 90, "default": 7},
            },
        },
    },
    {
        "name": "list_spy_saved_ads",
        "scope": "read_spy",
        "description": "Lista anúncios salvos na Coleção do Espião (ID, anunciante, URL de destino, se tem transcrição ou mapa de funil).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "search": {"type": "string", "description": "Filtrar por nome do anunciante ou texto"},
                "page": {"type": "integer", "minimum": 1, "default": 1},
                "limit": {"type": "integer", "minimum": 1, "maximum": 50, "default": 20},
            },
        },
    },
    {
        "name": "get_spy_ad_details",
        "scope": "read_spy",
        "description": "Retorna dados completos de um anúncio salvo no Espião (copy, transcrição do vídeo, URL de destino e snapshot do funil).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "ad_id": {"type": "integer", "description": "ID do anúncio salvo no Espião"},
            },
            "required": ["ad_id"],
        },
    },
    {
        "name": "save_spy_funnel_map",
        "scope": "write_spy",
        "description": "Salva o Raio-X / Mapa Mental completo do funil (árvore de decisão em nodes com parent_id, tipo, preço, gatilhos e dicas) em um anúncio do Espião.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "ad_id": {"type": "integer", "description": "ID do anúncio salvo no Espião"},
                "apply_to_advertiser": {
                    "type": "boolean",
                    "default": False,
                    "description": "Se true, aplica o mesmo mapa a todos os criativos salvos do mesmo anunciante",
                },
                "funnel_map": {
                    "type": "object",
                    "description": "Objeto com title, summary, generated_by e nodes[] (id, parent_id, branch_label, type, title, url, price, summary, triggers[], objections[], modeling_tip)",
                },
            },
            "required": ["ad_id", "funnel_map"],
        },
    },
]


def _hash_token(plain_token: str) -> str:
    return hashlib.sha256(plain_token.encode("utf-8")).hexdigest()


def _parse_iso_date(raw: Optional[str]) -> Optional[date]:
    if not raw or not isinstance(raw, str):
        return None
    try:
        return date.fromisoformat(raw.strip())
    except ValueError:
        return None


def _is_expired(token: McpToken) -> bool:
    if not token.expires_at:
        return False
    exp = token.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=get_business_tz())
    return now_business() >= exp


def serialize_mcp_token(token: McpToken) -> Dict[str, Any]:
    expired = _is_expired(token)
    return {
        "id": token.id,
        "name": token.name,
        "token_prefix": token.token_prefix,
        "scopes": list(token.scopes or []),
        "is_active": bool(token.is_active),
        "is_expired": expired,
        "status": "revoked" if not token.is_active else ("expired" if expired else "active"),
        "expires_at": token.expires_at.isoformat() if token.expires_at else None,
        "last_used_at": token.last_used_at.isoformat() if token.last_used_at else None,
        "created_at": token.created_at.isoformat() if token.created_at else None,
    }


def create_mcp_token(
    db: Session,
    name: str,
    scopes: List[str],
    expires_in_days: Optional[int],
    created_by_user_id: int,
) -> Tuple[McpToken, str]:
    clean_scopes = [s for s in dict.fromkeys(scopes) if s in VALID_MCP_SCOPES]
    if not clean_scopes:
        raise ValueError("Selecione ao menos uma permissão válida para o token MCP.")
    if expires_in_days is not None and expires_in_days not in ALLOWED_EXPIRY_DAYS:
        raise ValueError("Validade inválida. Use sem expiração, 30, 90 ou 365 dias.")

    plain_token = f"lcr_mcp_{secrets.token_urlsafe(32)}"
    token_prefix = f"{plain_token[:14]}****"
    expires_at = (
        now_business() + timedelta(days=expires_in_days) if expires_in_days is not None else None
    )

    record = McpToken(
        name=name.strip()[:120],
        token_prefix=token_prefix,
        token_hash=_hash_token(plain_token),
        scopes=clean_scopes,
        is_active=True,
        expires_at=expires_at,
        created_by_user_id=created_by_user_id,
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    logger.info(
        "Token MCP criado: id=%s nome=%s escopos=%s expira_em=%s",
        record.id,
        record.name,
        clean_scopes,
        expires_at.isoformat() if expires_at else "sem_expiracao",
    )
    return record, plain_token


def list_mcp_tokens_paginated(db: Session, page: int = 1, limit: int = 20) -> Dict[str, Any]:
    page = max(1, page)
    limit = min(max(1, limit), 100)
    q = db.query(McpToken)
    total = q.count()
    total_pages = max(1, math.ceil(total / limit)) if total > 0 else 1
    rows = (
        q.order_by(McpToken.created_at.desc(), McpToken.id.desc())
        .offset((page - 1) * limit)
        .limit(limit)
        .all()
    )
    return {
        "items": [serialize_mcp_token(r) for r in rows],
        "total": total,
        "page": page,
        "limit": limit,
        "total_pages": total_pages,
    }


def authenticate_mcp_token(db: Session, plain_token: str) -> Optional[McpToken]:
    if not plain_token or not plain_token.startswith("lcr_mcp_"):
        return None
    record = db.query(McpToken).filter(McpToken.token_hash == _hash_token(plain_token)).first()
    if not record or not record.is_active or _is_expired(record):
        return None
    record.last_used_at = now_business()
    db.commit()
    return record


def get_allowed_tools(scopes: List[str]) -> List[Dict[str, Any]]:
    allowed = set(scopes or [])
    return [
        {
            "name": t["name"],
            "description": t["description"],
            "inputSchema": t["inputSchema"],
        }
        for t in MCP_TOOLS
        if t["scope"] in allowed
    ]


async def execute_mcp_tool(
    db: Session,
    scopes: List[str],
    tool_name: str,
    arguments: Dict[str, Any],
) -> Dict[str, Any]:
    tool_def = next((t for t in MCP_TOOLS if t["name"] == tool_name), None)
    if not tool_def:
        raise KeyError(f"Ferramenta MCP desconhecida: {tool_name}")
    if tool_def["scope"] not in set(scopes or []):
        raise PermissionError(
            f"Este token MCP não possui a permissão '{tool_def['scope']}' exigida por '{tool_name}'."
        )

    args = arguments if isinstance(arguments, dict) else {}

    if tool_name == "get_dashboard_summary":
        return get_dashboard_summary(
            db=db,
            preset=str(args.get("preset") or "today"),
            start_date=_parse_iso_date(args.get("start_date")),
            end_date=_parse_iso_date(args.get("end_date")),
            origin_type=str(args.get("origin_type") or "all"),
            include_non_sales=bool(args.get("include_non_sales", False)),
        )

    if tool_name == "list_meta_entities":
        level = str(args.get("level") or "campaigns")
        if level not in ("accounts", "campaigns", "adsets", "ads"):
            raise ValueError("Nível inválido. Use accounts, campaigns, adsets ou ads.")
        return list_meta_level_paginated(
            db=db,
            level=level,
            preset=str(args.get("preset") or "last_30d"),
            start_date=_parse_iso_date(args.get("start_date")),
            end_date=_parse_iso_date(args.get("end_date")),
            status_filter=str(args.get("status") or "ALL"),
            category=str(args.get("category") or "ALL"),
            only_with_sales=bool(args.get("only_with_sales", False)),
            search=str(args.get("search") or "") or None,
            sort_by=str(args.get("sort_by") or "spend"),
            sort_dir=str(args.get("sort_dir") or "desc"),
            page=int(args.get("page") or 1),
            limit=int(args.get("limit") or 20),
        )

    if tool_name == "get_ad_preview":
        ad_id = int(args["ad_id"])
        return await MetaAdsSyncService().get_ad_creative_preview(db=db, ad_id=ad_id)

    if tool_name == "list_organic_orders":
        return list_organic_orders_paginated(
            db=db,
            preset=str(args.get("preset") or "last_30d"),
            start_date=_parse_iso_date(args.get("start_date")),
            end_date=_parse_iso_date(args.get("end_date")),
            search=str(args.get("search") or "") or None,
            page=int(args.get("page") or 1),
            limit=int(args.get("limit") or 20),
        )

    if tool_name == "update_meta_entity":
        level = str(args.get("level") or "")
        if level not in ("campaigns", "adsets", "ads"):
            raise ValueError("level deve ser campaigns, adsets ou ads.")
        entity_id = int(args["entity_id"])
        status_val = args.get("status")
        budget_val = args.get("daily_budget_cents")
        return await MetaAdsSyncService().update_entity(
            db=db,
            level=level,
            entity_id=entity_id,
            status=str(status_val) if status_val else None,
            daily_budget_cents=int(budget_val) if budget_val is not None else None,
        )

    if tool_name == "sync_meta_ads":
        days_back = max(1, min(int(args.get("days_back") or 7), 90))
        return await MetaAdsSyncService().sync_all(db=db, days_back=days_back)

    if tool_name == "list_spy_saved_ads":
        return list_spy_ads_for_mcp(
            db=db,
            search=str(args.get("search") or "") or None,
            page=int(args.get("page") or 1),
            limit=int(args.get("limit") or 20),
        )

    if tool_name == "get_spy_ad_details":
        return get_spy_ad_details_for_mcp(db=db, ad_id=int(args["ad_id"]))

    if tool_name == "save_spy_funnel_map":
        raw_map = args.get("funnel_map")
        if not isinstance(raw_map, dict):
            raise ValueError("funnel_map deve ser um objeto JSON com title e nodes.")
        return save_funnel_map_to_ad(
            db=db,
            ad_id=int(args["ad_id"]),
            raw_map=raw_map,
            apply_to_advertiser=bool(args.get("apply_to_advertiser", False)),
        )

    raise KeyError(f"Ferramenta MCP não suportada: {tool_name}")
