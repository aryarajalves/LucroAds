"""Script rastreável de migração: cria tabelas do módulo Espião de Anúncios (Etapa 1).

Tabelas criadas (idempotentes via Base.metadata.create_all + índices em migrations.py):
- spy_collections
- spy_saved_ads
- spy_provider_settings
"""

from app.db.migrations import run_schema_migrations
from app.db.session import engine


if __name__ == "__main__":
    run_schema_migrations(engine)
    print("Migração das tabelas do Espião de Anúncios concluída com sucesso.")
