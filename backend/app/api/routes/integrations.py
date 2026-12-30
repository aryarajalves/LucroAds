import hmac
import logging
from typing import Any, Dict, List, Optional

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_admin
from app.core.config import get_settings
from app.core.timezone import now_business
from app.db.session import get_db
from app.models import AdAccount, IntegrationConfig, User
from app.schemas.schemas import (
    IntegrationStatusOut,
    MetaConfigUpdate,
    SyncMetaRequest,
    ZapJordsConfigUpdate,
)
from app.services.hotmart_webhook import process_hotmart_event
from app.services.meta_sync import MetaAdsSyncService, get_effective_meta_credentials

logger = logging.getLogger(__name__)
router = APIRouter(tags=["Integrações e Webhooks"])


def _mask_secret(value: str) -> Optional[str]:
    v = (value or "").strip()
    if not v:
        return None
    if len(v) <= 8:
        return "••••" + v[-2:]
    return f"{v[:4]}••••{v[-4:]}"


def _get_effective_zapjords_secret(db: Session) -> str:
    settings = get_settings()
    cfg = db.query(IntegrationConfig).filter(IntegrationConfig.platform == "zapjords").first()
    cfg_data = (cfg.config_json or {}) if cfg else {}
    return (cfg_data.get("webhook_secret") or settings.zapjords_webhook_secret or "").strip()


def _validate_zapjords_secret(db: Session, provided: Optional[str]) -> bool:
    expected = _get_effective_zapjords_secret(db)
    if not expected or not provided:
        return False
    return hmac.compare_digest(expected, provided.strip())


def _get_public_base_url(request: Request) -> str:
    """Constrói a URL pública respeitando X-Forwarded-Proto do Traefik/Nginx."""
    proto = (request.headers.get("x-forwarded-proto") or request.url.scheme or "http").split(",")[0].strip()
    host = (request.headers.get("x-forwarded-host") or request.headers.get("host") or request.url.netloc).split(",")[0].strip()
    return f"{proto}://{host}".rstrip("/")


@router.get("/integrations", response_model=List[IntegrationStatusOut])
def list_integrations(
    request: Request,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> List[IntegrationStatusOut]:
    settings = get_settings()
    meta_cfg = db.query(IntegrationConfig).filter(IntegrationConfig.platform == "meta").first()
    zap_cfg = db.query(IntegrationConfig).filter(IntegrationConfig.platform == "zapjords").first()

    meta_token, meta_accounts_list, _ = get_effective_meta_credentials(db)
    zap_secret = _get_effective_zapjords_secret(db)
    accounts_count = db.query(AdAccount).filter(AdAccount.platform == "meta").count()

    base_url = _get_public_base_url(request)

    return [
        IntegrationStatusOut(
            platform="meta",
            is_connected=bool(meta_token) and bool(meta_cfg and meta_cfg.is_connected),
            has_env_credentials=bool(settings.meta_access_token.strip()),
            masked_token=_mask_secret(meta_token),
            ad_account_ids=", ".join(meta_accounts_list) if meta_accounts_list else "",
            last_sync_at=meta_cfg.last_sync_at if meta_cfg else None,
            last_error=meta_cfg.last_error if meta_cfg else None,
            accounts_count=accounts_count,
        ),
        IntegrationStatusOut(
            platform="zapjords",
            is_connected=bool(zap_secret) and bool(zap_cfg and zap_cfg.is_connected),
            has_env_credentials=bool(settings.zapjords_webhook_secret.strip()),
            masked_token=_mask_secret(zap_secret),
            last_sync_at=zap_cfg.last_sync_at if zap_cfg else None,
            last_error=zap_cfg.last_error if zap_cfg else None,
            webhook_url=f"{base_url}/api/webhooks/zapjords",
            accounts_count=0,
        ),
    ]


@router.put("/integrations/meta", response_model=IntegrationStatusOut)
def update_meta_integration(
    payload: MetaConfigUpdate,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
) -> IntegrationStatusOut:
    cfg = db.query(IntegrationConfig).filter(IntegrationConfig.platform == "meta").first()
    if not cfg:
        cfg = IntegrationConfig(platform="meta", config_json={})
        db.add(cfg)

    new_data = dict(cfg.config_json or {})
    new_data["disabled"] = False
    if payload.access_token is not None and payload.access_token.strip():
        new_data["access_token"] = payload.access_token.strip()
    if payload.ad_account_ids is not None:
        new_data["ad_account_ids"] = payload.ad_account_ids.strip()

    cfg.config_json = new_data
    db.flush()
    token, _, _ = get_effective_meta_credentials(db)
    cfg.is_connected = bool(token)
    cfg.last_error = None
    db.commit()
    db.refresh(cfg)

    accounts_count = db.query(AdAccount).filter(AdAccount.platform == "meta").count()
    return IntegrationStatusOut(
        platform="meta",
        is_connected=cfg.is_connected,
        has_env_credentials=bool(get_settings().meta_access_token.strip()),
        last_sync_at=cfg.last_sync_at,
        last_error=cfg.last_error,
        accounts_count=accounts_count,
    )


class MetaTestTokenRequest(BaseModel):
    access_token: Optional[str] = Field(default=None, max_length=1024)


@router.post("/integrations/meta/test")
async def test_meta_token(
    payload: MetaTestTokenRequest = MetaTestTokenRequest(),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
) -> Dict[str, Any]:
    """Valida um token da Meta diretamente na Graph API sem expor o segredo em logs."""
    saved_token, _, api_version = get_effective_meta_credentials(db)
    token = (payload.access_token or "").strip() or saved_token
    if not token:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Informe um Access Token da Meta para testar.",
        )

    base_url = f"https://graph.facebook.com/{api_version}"
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            me_resp = await client.get(
                f"{base_url}/me",
                params={"fields": "id,name", "access_token": token},
            )
            if me_resp.status_code >= 400:
                err_msg = me_resp.json().get("error", {}).get("message") or f"HTTP {me_resp.status_code}"
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Token inválido ou sem permissão: {err_msg}",
                )
            me_data = me_resp.json()

            acc_resp = await client.get(
                f"{base_url}/me/adaccounts",
                params={"fields": "id,name,account_status", "limit": 25, "access_token": token},
            )
            accounts = acc_resp.json().get("data", []) if acc_resp.status_code == 200 else []
            return {
                "valid": True,
                "user_id": me_data.get("id"),
                "user_name": me_data.get("name") or "Usuário do Sistema",
                "accounts_found": len(accounts),
                "accounts": [{"id": a.get("id"), "name": a.get("name")} for a in accounts[:10]],
            }
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("Erro ao testar token da Meta Graph API: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Não foi possível conectar na Meta API: {exc}",
        )


@router.post("/integrations/meta/disconnect", response_model=IntegrationStatusOut)
def disconnect_meta_integration(
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
) -> IntegrationStatusOut:
    """Desativa o token da Meta no UTMFY e remove o token salvo no banco."""
    cfg = db.query(IntegrationConfig).filter(IntegrationConfig.platform == "meta").first()
    if not cfg:
        cfg = IntegrationConfig(platform="meta", config_json={})
        db.add(cfg)

    new_data = dict(cfg.config_json or {})
    new_data.pop("access_token", None)
    new_data["disabled"] = True
    cfg.config_json = new_data
    cfg.is_connected = False
    cfg.last_error = "Integração desativada manualmente pelo administrador."
    db.commit()
    db.refresh(cfg)

    accounts_count = db.query(AdAccount).filter(AdAccount.platform == "meta").count()
    return IntegrationStatusOut(
        platform="meta",
        is_connected=False,
        has_env_credentials=bool(get_settings().meta_access_token.strip()),
        last_sync_at=cfg.last_sync_at,
        last_error=cfg.last_error,
        accounts_count=accounts_count,
    )


@router.post("/integrations/meta/sync")
async def trigger_meta_sync(
    payload: SyncMetaRequest = SyncMetaRequest(),
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    service = MetaAdsSyncService()
    try:
        result = await service.sync_all(db=db, days_back=payload.days_back)
        return {"status": "ok", "summary": result}
    except Exception as exc:
        logger.error("Erro ao executar sincronização manual da Meta: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Falha ao sincronizar com a Meta Ads: {exc}",
        )


@router.put("/integrations/zapjords", response_model=IntegrationStatusOut)
def update_zapjords_integration(
    payload: ZapJordsConfigUpdate,
    request: Request,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
) -> IntegrationStatusOut:
    cfg = db.query(IntegrationConfig).filter(IntegrationConfig.platform == "zapjords").first()
    if not cfg:
        cfg = IntegrationConfig(platform="zapjords", config_json={})
        db.add(cfg)

    new_data = dict(cfg.config_json or {})
    new_data["webhook_secret"] = payload.webhook_secret.strip()
    cfg.config_json = new_data
    cfg.is_connected = True
    cfg.last_error = None
    db.commit()
    db.refresh(cfg)

    base_url = _get_public_base_url(request)
    return IntegrationStatusOut(
        platform="zapjords",
        is_connected=cfg.is_connected,
        has_env_credentials=bool(get_settings().zapjords_webhook_secret.strip()),
        last_sync_at=cfg.last_sync_at,
        last_error=cfg.last_error,
        webhook_url=f"{base_url}/api/webhooks/zapjords",
    )


@router.post("/webhooks/zapjords")
async def receive_zapjords_webhook(
    request: Request,
    x_zapjords_secret: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Recebe JSON completo encaminhado pelo ZapJords (unitário ou lote para histórico)."""
    if not _validate_zapjords_secret(db, x_zapjords_secret):
        logger.warning("Webhook ZapJords rejeitado: X-ZAPJORDS-SECRET inválido.")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Segredo de integração ZapJords (X-ZAPJORDS-SECRET) inválido.",
        )

    try:
        body = await request.json()
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="JSON inválido recebido do ZapJords.",
        )

    raw_items: List[Dict[str, Any]]
    if isinstance(body, dict) and isinstance(body.get("events"), list):
        raw_items = body["events"]
    elif isinstance(body, list):
        raw_items = body
    elif isinstance(body, dict):
        raw_items = [body]
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Formato de payload não suportado.",
        )

    processed = 0
    errors: List[Dict[str, Any]] = []

    for idx, item in enumerate(raw_items):
        if not isinstance(item, dict):
            errors.append({"index": idx, "detail": "Item não é um objeto JSON válido."})
            continue
        source_platform = str(item.get("platform") or "hotmart").lower().strip()
        event_payload = item.get("payload") if isinstance(item.get("payload"), dict) else item

        try:
            if source_platform == "hotmart":
                process_hotmart_event(db, event_payload)
                processed += 1
            else:
                errors.append(
                    {
                        "index": idx,
                        "detail": f"Plataforma '{source_platform}' ainda não suportada.",
                    }
                )
        except Exception as exc:
            db.rollback()
            logger.error("Falha parcial ao processar item %s do ZapJords: %s", idx, exc)
            errors.append({"index": idx, "detail": str(exc)})

    cfg = db.query(IntegrationConfig).filter(IntegrationConfig.platform == "zapjords").first()
    if cfg:
        cfg.is_connected = True
        cfg.last_sync_at = now_business()
        cfg.last_error = errors[0]["detail"] if (errors and processed == 0) else None
        db.commit()

    return {
        "status": "received",
        "processed": processed,
        "failed": len(errors),
        "errors": errors,
    }
