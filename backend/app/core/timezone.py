from datetime import date, datetime, timedelta
from typing import Optional, Tuple
from zoneinfo import ZoneInfo

from app.core.config import get_settings


def get_business_tz() -> ZoneInfo:
    return ZoneInfo(get_settings().app_timezone)


def now_business() -> datetime:
    return datetime.now(get_business_tz())


def today_business() -> date:
    return now_business().date()


def resolve_date_range(
    preset: str = "today",
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
) -> Tuple[date, date]:
    """Resolve período de visualização sempre no fuso de negócio (America/Sao_Paulo)."""
    today = today_business()

    if preset == "custom" and start_date and end_date:
        if start_date > end_date:
            return end_date, start_date
        return start_date, end_date
    if preset == "yesterday":
        y = today - timedelta(days=1)
        return y, y
    if preset == "last_3d":
        return today - timedelta(days=2), today
    if preset == "last_7d":
        return today - timedelta(days=6), today
    if preset == "last_30d":
        return today - timedelta(days=29), today
    if preset == "this_month":
        return today.replace(day=1), today
    if preset == "last_month":
        first_this = today.replace(day=1)
        last_prev = first_this - timedelta(days=1)
        return last_prev.replace(day=1), last_prev
    if preset == "all_time":
        return date(2020, 1, 1), today

    # Padrão: today
    return today, today
