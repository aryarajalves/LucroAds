"""Script rastreável de migração: adiciona coluna transcript_json em spy_saved_ads."""

import logging
import sys
from pathlib import Path

from sqlalchemy import inspect, text

ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from app.db.session import engine  # noqa: E402

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


def run() -> None:
    dialect = engine.dialect.name
    inspector = inspect(engine)
    if not inspector.has_table("spy_saved_ads"):
        logger.info("Tabela spy_saved_ads ainda não existe; será criada pelo startup.")
        return

    with engine.begin() as conn:
        if dialect == "sqlite":
            existing = {
                row[1]
                for row in conn.execute(text("PRAGMA table_info(spy_saved_ads)")).fetchall()
            }
            if "transcript_json" not in existing:
                conn.execute(text("ALTER TABLE spy_saved_ads ADD COLUMN transcript_json JSON"))
                logger.info("Coluna spy_saved_ads.transcript_json adicionada (SQLite).")
        else:
            conn.execute(
                text("ALTER TABLE spy_saved_ads ADD COLUMN IF NOT EXISTS transcript_json JSON")
            )
            logger.info("Coluna spy_saved_ads.transcript_json garantida (PostgreSQL).")


if __name__ == "__main__":
    run()
