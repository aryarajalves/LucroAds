"""Script rastreável de migração: adiciona coluna ai_model em spy_provider_settings."""

from app.db.migrations import run_schema_migrations
from app.db.session import engine


if __name__ == "__main__":
    run_schema_migrations(engine)
    print("Coluna spy_provider_settings.ai_model migrada com sucesso.")
