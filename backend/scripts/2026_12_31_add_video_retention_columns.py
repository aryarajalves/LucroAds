"""Script rastreável: adiciona video_3s_views e video_thruplay em ad_metrics_daily."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import text

from app.db.session import engine


def run() -> None:
    dialect = engine.dialect.name
    with engine.begin() as conn:
        if dialect == "sqlite":
            existing = {
                row[1]
                for row in conn.execute(text("PRAGMA table_info(ad_metrics_daily)")).fetchall()
            }
            if "video_3s_views" not in existing:
                conn.execute(
                    text("ALTER TABLE ad_metrics_daily ADD COLUMN video_3s_views INTEGER NOT NULL DEFAULT 0")
                )
            if "video_thruplay" not in existing:
                conn.execute(
                    text("ALTER TABLE ad_metrics_daily ADD COLUMN video_thruplay INTEGER NOT NULL DEFAULT 0")
                )
        else:
            conn.execute(
                text(
                    "ALTER TABLE ad_metrics_daily "
                    "ADD COLUMN IF NOT EXISTS video_3s_views BIGINT NOT NULL DEFAULT 0"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE ad_metrics_daily "
                    "ADD COLUMN IF NOT EXISTS video_thruplay BIGINT NOT NULL DEFAULT 0"
                )
            )
    print("Migração concluída: colunas video_3s_views e video_thruplay garantidas em ad_metrics_daily.")


if __name__ == "__main__":
    run()
