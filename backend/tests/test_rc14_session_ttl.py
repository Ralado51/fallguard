"""rc14: validade de sessão configurável por FG_SESSION_TTL_HOURS (padrão 24; 1..720).

Testes sobre a API real; sem dados pessoais. Valor inválido cai em 24 h com aviso no log.
"""

from __future__ import annotations

import logging
from datetime import UTC, datetime

import pytest

from .test_api import new_session


def _hours_until(expires_at: str) -> float:
    dt = datetime.fromisoformat(expires_at.replace("Z", "+00:00"))
    return (dt - datetime.now(UTC)).total_seconds() / 3600


def test_ttl_default_is_24_hours(client, monkeypatch):
    monkeypatch.delenv("FG_SESSION_TTL_HOURS", raising=False)
    s = new_session(client)
    assert 23.9 < _hours_until(s["expires_at"]) < 24.1


@pytest.mark.parametrize("value,expected", [("1", 1), ("720", 720), ("24", 24)])
def test_ttl_override_and_limits(client, monkeypatch, value, expected):
    monkeypatch.setenv("FG_SESSION_TTL_HOURS", value)
    s = new_session(client)
    assert expected - 0.1 < _hours_until(s["expires_at"]) < expected + 0.1


@pytest.mark.parametrize("value", ["0", "-1", "721", "abc", "1.5"])
def test_ttl_invalid_falls_back_to_24_with_warning(client, monkeypatch, caplog, value):
    monkeypatch.setenv("FG_SESSION_TTL_HOURS", value)
    with caplog.at_level(logging.WARNING, logger="app.store"):
        s = new_session(client)
    assert 23.9 < _hours_until(s["expires_at"]) < 24.1
    assert any("FG_SESSION_TTL_HOURS" in rec.message for rec in caplog.records)


def test_ttl_empty_uses_default_without_warning(client, monkeypatch, caplog):
    monkeypatch.setenv("FG_SESSION_TTL_HOURS", "  ")
    with caplog.at_level(logging.WARNING, logger="app.store"):
        s = new_session(client)
    assert 23.9 < _hours_until(s["expires_at"]) < 24.1
    assert not any("FG_SESSION_TTL_HOURS" in rec.message for rec in caplog.records)
