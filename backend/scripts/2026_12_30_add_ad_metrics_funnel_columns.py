"""Migração rastreável: adiciona landing_page_views e initiate_checkout em ad_metrics_daily."""

from sqlalchemy import inspect, text

from app.db.session import engine


def run() -> None:
    dialect = engine.dialect.name
    inspector = inspect(engine)
    if not inspector.has_table("ad_metrics_daily"):
        return

    with engine.begin() as conn:
        if dialect == "sqlite":
            existing = {
                row[1]
                for row in conn.execute(text("PRAGMA table_info(ad_metrics_daily)")).fetchall()
            }
            if "landing_page_views" not in existing:
                conn.execute(
                    text(
                        "ALTER TABLE ad_metrics_daily "
                        "ADD COLUMN landing_page_views INTEGER NOT NULL DEFAULT 0"
                    )
                )
            if "initiate_checkout" not in existing:
                conn.execute(
                    text(
                        "ALTER TABLE ad_metrics_daily "
                        "ADD COLUMN initiate_checkout INTEGER NOT NULL DEFAULT 0"
                    )
                )
        else:
            conn.execute(
                text(
                    "ALTER TABLE ad_metrics_daily "
                    "ADD COLUMN IF NOT EXISTS landing_page_views BIGINT NOT NULL DEFAULT 0"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE ad_metrics_daily "
                    "ADD COLUMN IF NOT EXISTS initiate_checkout BIGINT NOT NULL DEFAULT 0"
                )
            )


if __name__ == "__main__":
    run()
    print("Migração ad_metrics_daily (landing_page_views, initiate_checkout) aplicada.")
