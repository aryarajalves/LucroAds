"""Script rastreável de migração (2026-12-28): adiciona colunas ad_campaigns.category e ad_campaigns.is_hidden."""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.db.migrations import run_schema_migrations
from app.db.session import engine


def main() -> None:
    run_schema_migrations(engine)
    print("Migração das colunas ad_campaigns.category e ad_campaigns.is_hidden executada com sucesso.")


if __name__ == "__main__":
    main()
