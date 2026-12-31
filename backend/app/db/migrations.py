import logging
from typing import Dict, List, Tuple

from sqlalchemy import inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

import app.models  # noqa: F401 - garante registro de todos os models na metadata
from app.core.config import get_settings
from app.core.security import hash_password
from app.db.session import Base
from datetime import timedelta

from app.core.timezone import now_business
from app.models import BackupSetting, FinanceSetting, InfraAlertSetting, IntegrationConfig, User

logger = logging.getLogger(__name__)

# Colunas adicionais idempotentes para evolução segura sem Alembic obrigatório
# Formato: tabela -> lista de (coluna, definicao_postgres, definicao_sqlite)
REQUIRED_COLUMNS: Dict[str, List[Tuple[str, str, str]]] = {
    "users": [
        ("role", "VARCHAR(32) NOT NULL DEFAULT 'user'", "VARCHAR(32) NOT NULL DEFAULT 'user'"),
        ("permissions", "JSON NOT NULL DEFAULT '{}'", "JSON NOT NULL DEFAULT '{}'"),
        ("is_active", "BOOLEAN NOT NULL DEFAULT TRUE", "BOOLEAN NOT NULL DEFAULT 1"),
        ("whatsapp", "VARCHAR(32)", "VARCHAR(32)"),
    ],
    "orders": [
        ("attributed_account_id", "INTEGER", "INTEGER"),
        ("attributed_campaign_id", "INTEGER", "INTEGER"),
        ("attributed_ad_set_id", "INTEGER", "INTEGER"),
        ("attributed_ad_id", "INTEGER", "INTEGER"),
        ("is_order_bump", "BOOLEAN NOT NULL DEFAULT FALSE", "BOOLEAN NOT NULL DEFAULT 0"),
        ("parent_transaction_id", "VARCHAR(128)", "VARCHAR(128)"),
        ("marketplace_fee_cents", "BIGINT NOT NULL DEFAULT 0", "INTEGER NOT NULL DEFAULT 0"),
    ],
    "finance_settings": [
        ("coproducer_shares_traffic", "BOOLEAN NOT NULL DEFAULT FALSE", "BOOLEAN NOT NULL DEFAULT 0"),
    ],
    "ad_campaigns": [
        ("category", "VARCHAR(24) NOT NULL DEFAULT 'sales'", "VARCHAR(24) NOT NULL DEFAULT 'sales'"),
        ("is_hidden", "BOOLEAN NOT NULL DEFAULT FALSE", "BOOLEAN NOT NULL DEFAULT 0"),
    ],
    "ad_metrics_daily": [
        ("landing_page_views", "BIGINT NOT NULL DEFAULT 0", "INTEGER NOT NULL DEFAULT 0"),
        ("initiate_checkout", "BIGINT NOT NULL DEFAULT 0", "INTEGER NOT NULL DEFAULT 0"),
        ("video_3s_views", "BIGINT NOT NULL DEFAULT 0", "INTEGER NOT NULL DEFAULT 0"),
        ("video_thruplay", "BIGINT NOT NULL DEFAULT 0", "INTEGER NOT NULL DEFAULT 0"),
    ],
    "spy_provider_settings": [
        ("ai_model", "VARCHAR(80) NOT NULL DEFAULT 'gpt-5.4-mini'", "VARCHAR(80) NOT NULL DEFAULT 'gpt-5.4-mini'"),
    ],
    "spy_saved_ads": [
        ("funnel_snapshot_json", "JSON", "JSON"),
        ("transcript_json", "JSON", "JSON"),
    ],
}


def run_schema_migrations(engine: Engine) -> None:
    """Executa criação idempotente de tabelas, índices e colunas (PostgreSQL e SQLite)."""
    logger.info("Iniciando verificação e auto-migração de schema do banco de dados.")
    Base.metadata.create_all(bind=engine)

    dialect = engine.dialect.name
    inspector = inspect(engine)

    with engine.begin() as conn:
        had_campaign_category = False
        if inspector.has_table("ad_campaigns"):
            had_campaign_category = any(
                c["name"] == "category" for c in inspector.get_columns("ad_campaigns")
            )
        had_order_bump_col = False
        if inspector.has_table("orders"):
            had_order_bump_col = any(
                c["name"] == "is_order_bump" for c in inspector.get_columns("orders")
            )

        for table_name, columns in REQUIRED_COLUMNS.items():
            if not inspector.has_table(table_name):
                continue

            if dialect == "sqlite":
                existing = {
                    row[1]
                    for row in conn.execute(text(f"PRAGMA table_info({table_name})")).fetchall()
                }
                for col_name, _pg_def, sqlite_def in columns:
                    if col_name not in existing:
                        logger.info("Adicionando coluna %s.%s (SQLite)", table_name, col_name)
                        conn.execute(
                            text(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {sqlite_def}")
                        )
            else:
                for col_name, pg_def, _sqlite_def in columns:
                    conn.execute(
                        text(
                            f"ALTER TABLE {table_name} "
                            f"ADD COLUMN IF NOT EXISTS {col_name} {pg_def}"
                        )
                    )

        if inspector.has_table("orders"):
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_orders_is_order_bump "
                    "ON orders (is_order_bump)"
                )
            )
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_orders_parent_transaction_id "
                    "ON orders (parent_transaction_id)"
                )
            )
            if not had_order_bump_col:
                true_lit = "1" if dialect == "sqlite" else "TRUE"
                conn.execute(
                    text(
                        f"UPDATE orders SET is_order_bump = {true_lit} "
                        "WHERE platform = 'hotmart' AND ("
                        "external_transaction_id LIKE '%C2' "
                        "OR external_transaction_id LIKE '%C3' "
                        "OR external_transaction_id LIKE '%C4'"
                        ")"
                    )
                )
            # Na Hotmart, sufixo C1 é sempre produto principal; sem sufixo C2+ e sem parent_transaction_id também é principal
            false_lit = "0" if dialect == "sqlite" else "FALSE"
            conn.execute(
                text(
                    f"UPDATE orders SET is_order_bump = {false_lit}, parent_transaction_id = NULL "
                    "WHERE platform = 'hotmart' AND ("
                    "UPPER(external_transaction_id) LIKE '%C1' "
                    "OR ("
                    "parent_transaction_id IS NULL "
                    "AND UPPER(external_transaction_id) NOT LIKE '%C2' "
                    "AND UPPER(external_transaction_id) NOT LIKE '%C3' "
                    "AND UPPER(external_transaction_id) NOT LIKE '%C4'"
                    ")"
                    ") "
                    f"AND is_order_bump != {false_lit}"
                )
            )

        if inspector.has_table("mcp_tokens"):
            conn.execute(
                text(
                    "CREATE UNIQUE INDEX IF NOT EXISTS ix_mcp_tokens_token_hash "
                    "ON mcp_tokens (token_hash)"
                )
            )
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_mcp_tokens_is_active "
                    "ON mcp_tokens (is_active)"
                )
            )
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_mcp_tokens_created_at "
                    "ON mcp_tokens (created_at)"
                )
            )

        if inspector.has_table("ad_automation_rules"):
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_ad_automation_rules_is_active "
                    "ON ad_automation_rules (is_active)"
                )
            )
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_ad_automation_rules_created_at "
                    "ON ad_automation_rules (created_at)"
                )
            )

        if inspector.has_table("ad_automation_logs"):
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_ad_automation_logs_rule_entity "
                    "ON ad_automation_logs (rule_id, entity_id, created_at)"
                )
            )

        if inspector.has_table("spy_saved_ads"):
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_spy_saved_ads_collection_id "
                    "ON spy_saved_ads (collection_id)"
                )
            )
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_spy_saved_ads_scale_status "
                    "ON spy_saved_ads (scale_status)"
                )
            )
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_spy_saved_ads_funnel_type "
                    "ON spy_saved_ads (funnel_type)"
                )
            )
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_spy_saved_ads_created_at "
                    "ON spy_saved_ads (created_at)"
                )
            )
            if dialect != "sqlite":
                for col_name in ("original_media_url", "thumbnail_url", "destination_url"):
                    conn.execute(
                        text(
                            f"ALTER TABLE spy_saved_ads ALTER COLUMN {col_name} TYPE TEXT"
                        )
                    )

        if inspector.has_table("spy_competitors"):
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_spy_competitors_is_active "
                    "ON spy_competitors (is_active)"
                )
            )
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_spy_competitors_created_at "
                    "ON spy_competitors (created_at)"
                )
            )

        if inspector.has_table("spy_blocked_advertisers"):
            conn.execute(
                text(
                    "CREATE UNIQUE INDEX IF NOT EXISTS ix_spy_blocked_advertisers_normalized_name "
                    "ON spy_blocked_advertisers (normalized_name)"
                )
            )
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_spy_blocked_advertisers_page_id "
                    "ON spy_blocked_advertisers (page_id)"
                )
            )
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_spy_blocked_advertisers_created_at "
                    "ON spy_blocked_advertisers (created_at)"
                )
            )

        if inspector.has_table("ad_campaigns"):
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_ad_campaigns_category "
                    "ON ad_campaigns (category)"
                )
            )
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_ad_campaigns_is_hidden "
                    "ON ad_campaigns (is_hidden)"
                )
            )
            if not had_campaign_category:
                conn.execute(
                    text(
                        "UPDATE ad_campaigns SET category = 'leads' "
                        "WHERE UPPER(COALESCE(objective, '')) LIKE '%LEAD%'"
                    )
                )
                conn.execute(
                    text(
                        "UPDATE ad_campaigns SET category = 'content' "
                        "WHERE category = 'sales' AND ("
                        "UPPER(COALESCE(objective, '')) LIKE '%AWARENESS%' "
                        "OR UPPER(COALESCE(objective, '')) LIKE '%REACH%' "
                        "OR UPPER(COALESCE(objective, '')) LIKE '%ENGAGEMENT%' "
                        "OR UPPER(COALESCE(objective, '')) LIKE '%TRAFFIC%' "
                        "OR UPPER(COALESCE(objective, '')) LIKE '%VIDEO_VIEWS%' "
                        "OR LOWER(name) LIKE '%distribui%' "
                        "OR LOWER(name) LIKE '%alcance%'"
                        ")"
                    )
                )

    logger.info("Auto-migração de schema concluída com sucesso (dialeto: %s).", dialect)


def seed_initial_data(db: Session) -> None:
    """Garante super_admin inicial, configuração financeira padrão e registros de integração."""
    settings = get_settings()

    admin_email = settings.initial_superadmin_email.strip().lower()
    existing_admin = db.query(User).filter(User.email == admin_email).first()
    if not existing_admin:
        logger.info("Criando usuário super_admin inicial (%s).", admin_email)
        db.add(
            User(
                name=settings.initial_superadmin_name,
                email=admin_email,
                password_hash=hash_password(settings.initial_superadmin_password),
                role="super_admin",
                permissions={"all": True},
                is_active=True,
            )
        )

    if not db.query(FinanceSetting).first():
        db.add(
            FinanceSetting(
                sales_tax_percent=0.0,
                default_gateway_fee_percent=0.0,
                default_product_cost_cents=0,
            )
        )

    if not db.query(InfraAlertSetting).first():
        db.add(
            InfraAlertSetting(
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
        )

    if not db.query(BackupSetting).first():
        now_sp = now_business()
        db.add(
            BackupSetting(
                enabled=True,
                interval_hours=6,
                s3_prefix=settings.b2_backup_prefix or "utmfy/backups/",
                max_retention=30,
                next_backup_at=now_sp + timedelta(hours=6),
            )
        )

    for platform in ("meta", "zapjords"):
        cfg = db.query(IntegrationConfig).filter(IntegrationConfig.platform == platform).first()
        if not cfg:
            is_connected = False
            if platform == "meta" and bool(settings.meta_access_token.strip()):
                is_connected = True
            elif platform == "zapjords" and bool(settings.zapjords_webhook_secret.strip()):
                is_connected = True
            db.add(
                IntegrationConfig(
                    platform=platform,
                    is_connected=is_connected,
                    config_json={},
                )
            )

    db.commit()
