"""Script rastreável de migração: cria tabela spy_blocked_advertisers (Blacklist do Espião)."""

import logging
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from app.db.migrations import run_schema_migrations  # noqa: E402
from app.db.session import engine  # noqa: E402

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


def run() -> None:
    run_schema_migrations(engine)
    logger.info("Tabela spy_blocked_advertisers e índices verificados com sucesso.")


if __name__ == "__main__":
    run()
