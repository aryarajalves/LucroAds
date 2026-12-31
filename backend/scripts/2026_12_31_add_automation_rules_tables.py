"""Script rastreável: cria tabelas ad_automation_rules e ad_automation_logs + índices."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import text

from app.db.session import Base, engine
from app.models import AdAutomationLog, AdAutomationRule


def run() -> None:
    Base.metadata.create_all(
        bind=engine,
        tables=[AdAutomationRule.__table__, AdAutomationLog.__table__],
    )
    with engine.begin() as conn:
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
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_ad_automation_logs_rule_entity "
                "ON ad_automation_logs (rule_id, entity_id, created_at)"
            )
        )
    print("Migração concluída: tabelas ad_automation_rules e ad_automation_logs garantidas.")


if __name__ == "__main__":
    run()
