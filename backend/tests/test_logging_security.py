import logging

import pytest

import app.main  # noqa: F401 - garante execução da configuração global de logs


@pytest.mark.regression
def test_httpx_and_httpcore_loggers_suppress_info_to_protect_tokens():
    """Garante que httpx/httpcore não registrem URLs com access_token em nível INFO."""
    assert logging.getLogger("httpx").level >= logging.WARNING
    assert logging.getLogger("httpcore").level >= logging.WARNING
