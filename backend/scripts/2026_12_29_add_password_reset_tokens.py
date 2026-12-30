"""Script rastreável de migração (2026-12-29): cria tabela password_reset_tokens."""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.db.migrations import run_schema_migrations
from app.db.session import engine


def main() -> None:
    run_schema_migrations(engine)
    print("Migração da tabela password_reset_tokens executada com sucesso.")


if __name__ == "__main__":
    main()
