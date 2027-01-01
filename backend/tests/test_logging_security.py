import logging
import re

import pytest

import app.main  # noqa: F401 - garante execução da configuração global de logs


@pytest.mark.regression
def test_httpx_and_httpcore_loggers_suppress_info_to_protect_tokens():
    """Garante que httpx/httpcore não registrem URLs com access_token em nível INFO."""
    assert logging.getLogger("httpx").level >= logging.WARNING
    assert logging.getLogger("httpcore").level >= logging.WARNING


def test_brasilia_log_formatter_adds_timestamp_to_uvicorn_access():
    """Garante que logs do uvicorn.access exibam data e hora no fuso America/Sao_Paulo."""
    uv_access = logging.getLogger("uvicorn.access")
    dummy_handler = logging.StreamHandler()
    uv_access.addHandler(dummy_handler)
    try:
        app.main.configure_brasilia_logging()
        assert isinstance(dummy_handler.formatter, app.main.BrasiliaLogFormatter)
        record = uv_access.makeRecord(
            name="uvicorn.access",
            level=logging.INFO,
            fn="test.py",
            lno=1,
            msg='%s - "%s %s HTTP/%s" %d',
            args=("127.0.0.1:1234", "GET", "/api/health", "1.1", 200),
            exc_info=None,
        )
        # 2027-01-01 12:00:00 UTC -> 2027-01-01 09:00:00 BRT (UTC-3)
        record.created = 1798804800.0
        formatted = dummy_handler.formatter.format(record)
        assert formatted.startswith("2027-01-01 09:00:00 [INFO] uvicorn.access:")
        assert re.search(r"GET /api/health HTTP/1\.1", formatted)
    finally:
        uv_access.removeHandler(dummy_handler)
