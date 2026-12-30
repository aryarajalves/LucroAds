"""Script rastreável: cria a tabela mcp_tokens e índices para o Servidor MCP."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import text

from app.db.session import engine
from app.models import McpToken  # noqa: F401
from app.db.session import Base


def run() -> None:
    Base.metadata.create_all(bind=engine, tables=[McpToken.__table__])
    with engine.begin() as conn:
        conn.execute(
            text(
                "CREATE UNIQUE INDEX IF NOT EXISTS ix_mcp_tokens_token_hash "
                "ON mcp_tokens (token_hash)"
            )
        )
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_mcp_tokens_is_active "
                "ON mcp_tokens (is_active)"
            )
        )
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_mcp_tokens_created_at "
                "ON mcp_tokens (created_at)"
            )
        )
    print("Migração concluída: tabela mcp_tokens e índices garantidos.")


if __name__ == "__main__":
    run()
