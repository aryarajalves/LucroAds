"""Script rastreável de migração (2026-12-28): cria tabelas backup_settings e backup_records."""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.db.migrations import run_schema_migrations, seed_initial_data
from app.db.session import SessionLocal, engine


def main() -> None:
    run_schema_migrations(engine)
    db = SessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()
    print("Migração das tabelas de backup executada com sucesso.")


if __name__ == "__main__":
    main()
