from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from app.main import is_meta_sync_due

TZ_SP = ZoneInfo("America/Sao_Paulo")


def test_meta_sync_due_when_never_synced():
    now = datetime(2026, 12, 29, 22, 24, tzinfo=TZ_SP)
    assert is_meta_sync_due(None, 15, now=now) is True


def test_meta_sync_not_due_before_interval():
    now = datetime(2026, 12, 29, 22, 23, tzinfo=TZ_SP)
    last_sync = now - timedelta(minutes=14)
    assert is_meta_sync_due(last_sync, 15, now=now) is False


@pytest.mark.regression
def test_meta_sync_due_after_interval_even_after_restart():
    """Simula último sync às 22:09 e restart às 22:16: às 22:24 deve disparar imediatamente."""
    last_sync = datetime(2026, 12, 29, 22, 9, tzinfo=TZ_SP)
    now = datetime(2026, 12, 29, 22, 24, tzinfo=TZ_SP)
    assert is_meta_sync_due(last_sync, 15, now=now) is True


def test_meta_sync_handles_naive_datetime_from_sqlite():
    last_sync_naive = datetime(2026, 12, 29, 22, 9)
    now_aware = datetime(2026, 12, 29, 22, 25, tzinfo=TZ_SP)
    assert is_meta_sync_due(last_sync_naive, 15, now=now_aware) is True


def test_meta_sync_disabled_when_interval_zero():
    now = datetime(2026, 12, 29, 22, 24, tzinfo=TZ_SP)
    assert is_meta_sync_due(None, 0, now=now) is False
