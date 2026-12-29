import asyncio
import logging
from contextlib import asynccontextmanager
from typing import AsyncGenerator, Dict

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import auth, backups, dashboard, finance, infra, integrations, system_audit, users
from app.core.config import get_settings
from app.core.timezone import now_business
from app.db.migrations import run_schema_migrations, seed_initial_data
from app.db.session import SessionLocal, engine
from app.services.backup_service import get_or_create_backup_settings, run_backup_now
from app.services.meta_sync import MetaAdsSyncService, get_effective_meta_credentials

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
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


async def _meta_sync_scheduler_loop() -> None:
    """Sincroniza automaticamente os gastos da Meta Ads conforme META_SYNC_INTERVAL_MINUTES."""
    interval_min = get_settings().meta_sync_interval_minutes
    if interval_min <= 0:
        return
    while True:
        try:
            await asyncio.sleep(interval_min * 60)
            db = SessionLocal()
            try:
                token, _, _ = get_effective_meta_credentials(db)
                if token:
                    logger.info("Executando sincronização automática da Meta Ads (últimos 7 dias).")
                    await MetaAdsSyncService().sync_all(db=db, days_back=7)
            finally:
                db.close()
        except asyncio.CancelledError:
            break
        except Exception as exc:
            logger.error("Erro no agendador automático da Meta Ads: %s", exc)


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncGenerator[None, None]:
    logger.info("Inicializando aplicação backend LucroAds.")
    run_schema_migrations(engine)
    db = SessionLocal()
    try:
        seed_initial_data(db)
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
    version="1.0.0",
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
