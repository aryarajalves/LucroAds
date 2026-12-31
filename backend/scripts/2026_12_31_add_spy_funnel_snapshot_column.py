"""Script rastreável de migração: adiciona coluna funnel_snapshot_json em spy_saved_ads."""

from app.db.migrations import run_schema_migrations
from app.db.session import engine


if __name__ == "__main__":
    run_schema_migrations(engine)
    print("Coluna spy_saved_ads.funnel_snapshot_json migrada com sucesso.")
