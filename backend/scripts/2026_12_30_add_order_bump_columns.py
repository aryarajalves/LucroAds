"""Migração rastreável: adiciona is_order_bump e parent_transaction_id na tabela orders."""

from sqlalchemy import inspect, text

from app.db.session import engine


def run() -> None:
    dialect = engine.dialect.name
    inspector = inspect(engine)
    if not inspector.has_table("orders"):
        return

    with engine.begin() as conn:
        if dialect == "sqlite":
            existing = {
                row[1] for row in conn.execute(text("PRAGMA table_info(orders)")).fetchall()
            }
            if "is_order_bump" not in existing:
                conn.execute(
                    text("ALTER TABLE orders ADD COLUMN is_order_bump BOOLEAN NOT NULL DEFAULT 0")
                )
            if "parent_transaction_id" not in existing:
                conn.execute(
                    text("ALTER TABLE orders ADD COLUMN parent_transaction_id VARCHAR(128)")
                )
        else:
            conn.execute(
                text(
                    "ALTER TABLE orders "
                    "ADD COLUMN IF NOT EXISTS is_order_bump BOOLEAN NOT NULL DEFAULT FALSE"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE orders "
                    "ADD COLUMN IF NOT EXISTS parent_transaction_id VARCHAR(128)"
                )
            )
        conn.execute(
            text("CREATE INDEX IF NOT EXISTS ix_orders_is_order_bump ON orders (is_order_bump)")
        )
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_orders_parent_transaction_id "
                "ON orders (parent_transaction_id)"
            )
        )


if __name__ == "__main__":
    run()
    print("Migração orders (is_order_bump, parent_transaction_id) aplicada.")
