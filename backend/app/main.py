import asyncio
import logging
from contextlib import asynccontextmanager
from datetime import datetime, timedelta
from typing import AsyncGenerator, Dict, Optional

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import (
    ad_spy,
    ad_spy_blacklist,
    auth,
    automations,
    backups,
    dashboard,
    finance,
    infra,
    integrations,
    mcp,
    system_audit,
    users,
)
from app.core.config import get_settings
from app.core.timezone import get_business_tz, now_business
from app.db.migrations import run_schema_migrations, seed_initial_data
from app.db.session import SessionLocal, engine
from app.models import IntegrationConfig
from app.services.automation_rules import evaluate_all_active_rules
from app.services.backup_service import get_or_create_backup_settings, run_backup_now
from app.services.hotmart_webhook import reattribute_unlinked_orders
from app.services.meta_sync import MetaAdsSyncService, get_effective_meta_credentials

class BrasiliaLogFormatter(logging.Formatter):
    """Formata todos os logs (app + uvicorn) sempre com data e hora de Brasília."""

    def formatTime(self, record: logging.LogRecord, datefmt: Optional[str] = None) -> str:
        dt = datetime.fromtimestamp(record.created, tz=get_business_tz())
        if datefmt:
            return dt.strftime(datefmt)
        return dt.strftime("%Y-%m-%d %H:%M:%S")


def configure_brasilia_logging() -> None:
    """Aplica o formato com data/hora de Brasília no root logger e nos loggers do Uvicorn."""
    formatter = BrasiliaLogFormatter("%(asctime)s [%(levelname)s] %(name)s: %(message)s")
    root = logging.getLogger()
    root.setLevel(logging.INFO)
    if not root.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(formatter)
        root.addHandler(handler)
    else:
        for h in root.handlers:
            h.setFormatter(formatter)

    for logger_name in ("uvicorn", "uvicorn.error", "uvicorn.access"):
        uv_logger = logging.getLogger(logger_name)
        for h in uv_logger.handlers:
            h.setFormatter(formatter)

    # Evita exposição de access_token em URLs de requisições externas (Meta Graph API)
    logging.getLogger("httpx").setLevel(logging.WARNING)
    logging.getLogger("httpcore").setLevel(logging.WARNING)


configure_brasilia_logging()
logger = logging.getLogger(__name__)


async def _backup_scheduler_loop() -> None:
    """Rotina periódica que dispara backups automáticos conforme agendamento."""
    while True:
        try:
            await asyncio.sleep(60)
            db = SessionLocal()
            try:
                cfg = get_or_create_backup_settings(db)
                if cfg.enabled and cfg.next_backup_at and now_business() >= cfg.next_backup_at:
                    logger.info("Disparando backup automático agendado.")
                    run_backup_now(db, backup_type="automatico")
            finally:
                db.close()
        except asyncio.CancelledError:
            break
        except Exception as exc:
            logger.error("Erro no agendador automático de backups: %s", exc)


def is_meta_sync_due(
    last_sync_at: Optional[datetime],
    interval_min: int,
    now: Optional[datetime] = None,
) -> bool:
    """Retorna True se já decorreu o intervalo configurado desde o último sync salvo no banco."""
    if interval_min <= 0:
        return False
    if last_sync_at is None:
        return True
    ref_now = now or now_business()
    if last_sync_at.tzinfo is None and ref_now.tzinfo is not None:
        last_sync_at = last_sync_at.replace(tzinfo=ref_now.tzinfo)
    elif last_sync_at.tzinfo is not None and ref_now.tzinfo is None:
        ref_now = ref_now.replace(tzinfo=last_sync_at.tzinfo)
    return (ref_now - last_sync_at) >= timedelta(minutes=interval_min)


async def _meta_sync_scheduler_loop() -> None:
    """Sincroniza automaticamente os gastos da Meta Ads respeitando o last_sync_at salvo no banco."""
    interval_min = get_settings().meta_sync_interval_minutes
    if interval_min <= 0:
        return
    # Checagem inicial rápida (10s após startup) e depois a cada 60s
    sleep_seconds = 10
    while True:
        try:
            await asyncio.sleep(sleep_seconds)
            sleep_seconds = 60
            db = SessionLocal()
            try:
                token, _, _ = get_effective_meta_credentials(db)
                if not token:
                    continue
                cfg = (
                    db.query(IntegrationConfig)
                    .filter(IntegrationConfig.platform == "meta")
                    .first()
                )
                last_sync = cfg.last_sync_at if cfg else None
                if is_meta_sync_due(last_sync, interval_min):
                    logger.info("Executando sincronização automática da Meta Ads (últimos 7 dias).")
                    await MetaAdsSyncService().sync_all(db=db, days_back=7)
                    try:
                        await evaluate_all_active_rules(db=db)
                    except Exception as rule_exc:
                        logger.error("Erro ao avaliar regras automáticas pós-sync: %s", rule_exc)
            finally:
                db.close()
        except asyncio.CancelledError:
            break
        except Exception as exc:
            logger.error("Erro no agendador automático da Meta Ads: %s", exc)


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncGenerator[None, None]:
    # Reaplica após o Uvicorn inicializar seus próprios handlers de acesso/erro
    configure_brasilia_logging()
    logger.info("Inicializando aplicação backend LucroAds.")
    run_schema_migrations(engine)
    db = SessionLocal()
    try:
        seed_initial_data(db)
        reattribute_unlinked_orders(db)
    finally:
        db.close()
    backup_task = asyncio.create_task(_backup_scheduler_loop())
    meta_task = asyncio.create_task(_meta_sync_scheduler_loop())
    yield
    backup_task.cancel()
    meta_task.cancel()
    logger.info("Encerrando aplicação backend LucroAds.")


settings = get_settings()
app = FastAPI(
    title="LucroAds Analytics API",
    version="1.0.5",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    logger.error(
        "Erro interno não tratado em %s %s: %s",
        request.method,
        request.url.path,
        exc,
        exc_info=True,
    )
    return JSONResponse(
        status_code=500,
        content={"detail": "Erro interno do servidor. Tente novamente mais tarde."},
    )


@app.get("/api/health", tags=["Sistema"])
def healthcheck() -> Dict[str, str]:
    return {"status": "ok"}


app.include_router(auth.router, prefix="/api")
app.include_router(dashboard.router, prefix="/api")
app.include_router(integrations.router, prefix="/api")
app.include_router(finance.router, prefix="/api")
app.include_router(users.router, prefix="/api")
app.include_router(infra.router, prefix="/api")
app.include_router(backups.router, prefix="/api")
app.include_router(system_audit.router, prefix="/api")
app.include_router(mcp.router, prefix="/api")
app.include_router(automations.router, prefix="/api")
app.include_router(ad_spy.router, prefix="/api")
app.include_router(ad_spy_blacklist.router, prefix="/api")
