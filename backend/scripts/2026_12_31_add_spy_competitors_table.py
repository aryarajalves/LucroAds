"""Script rastreável de migração: cria tabela spy_competitors (Radar de Concorrentes)."""

from app.db.migrations import run_schema_migrations
from app.db.session import engine


if __name__ == "__main__":
    run_schema_migrations(engine)
    print("Tabela spy_competitors migrada com sucesso.")
