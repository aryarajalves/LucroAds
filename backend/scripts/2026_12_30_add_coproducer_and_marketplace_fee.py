"""Migração rastreável: adiciona marketplace_fee_cents em orders e coproducer_shares_traffic em finance_settings."""

from sqlalchemy import inspect, text

from app.db.session import engine


def run() -> None:
    dialect = engine.dialect.name
    inspector = inspect(engine)

    with engine.begin() as conn:
        if inspector.has_table("orders"):
            if dialect == "sqlite":
                existing = {
                    row[1] for row in conn.execute(text("PRAGMA table_info(orders)")).fetchall()
                }
                if "marketplace_fee_cents" not in existing:
                    conn.execute(
                        text(
                            "ALTER TABLE orders "
                            "ADD COLUMN marketplace_fee_cents INTEGER NOT NULL DEFAULT 0"
                        )
                    )
            else:
                conn.execute(
                    text(
                        "ALTER TABLE orders "
                        "ADD COLUMN IF NOT EXISTS marketplace_fee_cents BIGINT NOT NULL DEFAULT 0"
                    )
                )

        if inspector.has_table("finance_settings"):
            if dialect == "sqlite":
                existing = {
                    row[1]
                    for row in conn.execute(text("PRAGMA table_info(finance_settings)")).fetchall()
                }
                if "coproducer_shares_traffic" not in existing:
                    conn.execute(
                        text(
                            "ALTER TABLE finance_settings "
                            "ADD COLUMN coproducer_shares_traffic BOOLEAN NOT NULL DEFAULT 0"
                        )
                    )
            else:
                conn.execute(
                    text(
                        "ALTER TABLE finance_settings "
                        "ADD COLUMN IF NOT EXISTS coproducer_shares_traffic BOOLEAN NOT NULL DEFAULT FALSE"
                    )
                )


if __name__ == "__main__":
    run()
    print("Migração marketplace_fee_cents / coproducer_shares_traffic aplicada.")
