"""Contadores persistentes em PostgreSQL (v1.2): tetos do Google e do LLM.

Prova que os limites sobrevivem a reinícios (nova instância do contador) e bloqueiam antes
de qualquer chamada externa. Chamadas externas são MOCK/simuladas; nenhuma rede real.
"""

from __future__ import annotations

import json
import socket
from datetime import UTC, datetime

import pytest

from app.db.counters import (
    PgGeoCallCounter,
    PgLlmCallCounter,
    close_pools,
    pool_for_url,
)
from app.geo.providers.google import (
    GeoProviderCallLimitError,
    HttpResponse,
    elevation_profile,
    reset_default_counter,
)
from app.llm.service import LlmConfig, LlmSummaryService

CONSENT = {
    "consent_explicit": True,
    "consent_text_version": "geo-consent-v1",
    "consent_at": "2026-12-17T12:00:00Z",
}
P1 = {"lat": -23.561684, "lon": -46.655175}
P2 = {"lat": -23.562500, "lon": -46.656000}


def _elevation_ok(points):
    def handler(request, n=1):
        count = len(request.params["locations"].split("|"))
        return HttpResponse(
            status=200,
            body=json.dumps(
                {
                    "status": "OK",
                    "results": [
                        {"elevation": 100.0 + i, "location": {"lat": 0.0, "lng": 0.0}, "resolution": 10.0}
                        for i in range(count)
                    ],
                }
            ).encode(),
        )

    return handler


@pytest.fixture(autouse=True)
def _clean(db):
    db.execute("DELETE FROM provider_call_counters")
    reset_default_counter()
    yield
    db.execute("DELETE FROM provider_call_counters")
    reset_default_counter()


def test_pg_geo_counter_blocks_at_daily_cap_and_persists(client, db):
    pool = client.app.state.store.pool
    now = datetime(2026, 12, 17, 12, 0, tzinfo=UTC).timestamp()
    c1 = PgGeoCallCounter(pool, 2, 100, clock=lambda: now)
    c1.acquire()
    c1.acquire()
    with pytest.raises(GeoProviderCallLimitError):
        c1.acquire()
    # Nova instância (simula reinício/outra instância): o teto persiste no banco.
    c2 = PgGeoCallCounter(pool, 2, 100, clock=lambda: now)
    with pytest.raises(GeoProviderCallLimitError):
        c2.acquire()
    snap = c2.snapshot()
    assert snap["scope"] == "postgres"
    assert snap["day_calls"] == 2
    assert snap["day"] == "2026-12-17"
    rows = db.execute("SELECT count FROM provider_call_counters ORDER BY window_key").fetchall()
    assert [r[0] for r in rows] == [2, 2]  # dia e mês


def test_pg_geo_counter_monthly_cap_blocks_across_days(client, db):
    pool = client.app.state.store.pool
    day1 = datetime(2026, 12, 17, 23, 59, tzinfo=UTC).timestamp()
    day2 = datetime(2026, 12, 18, 0, 1, tzinfo=UTC).timestamp()
    c = PgGeoCallCounter(pool, 10, 1, clock=lambda: day1)
    c.acquire()
    c._clock = lambda: day2
    with pytest.raises(GeoProviderCallLimitError):
        c.acquire()
    snap = c.snapshot()
    assert snap["day_calls"] == 0 and snap["month_calls"] == 1


def test_pg_llm_counter_session_and_day_caps_persist(client, db):
    pool = client.app.state.store.pool
    now = datetime(2026, 12, 17, 12, 0, tzinfo=UTC)
    c = PgLlmCallCounter(pool, 1, 2)
    assert c.try_consume("sess-1", now) is None
    assert c.try_consume("sess-1", now) == "session_cap"
    assert c.try_consume("sess-2", now) is None
    assert c.try_consume("sess-3", now) == "day_cap"
    # Nova instância: contagens sobrevivem.
    c2 = PgLlmCallCounter(pool, 1, 2)
    assert c2.try_consume("sess-1", now) == "session_cap"
    assert c2.try_consume("sess-4", now) == "day_cap"
    # Dia seguinte: o teto diário zera, o de sessão continua.
    next_day = datetime(2026, 12, 18, 0, 5, tzinfo=UTC)
    assert c2.try_consume("sess-4", next_day) is None
    assert c2.try_consume("sess-4", next_day) == "session_cap"


def test_pg_llm_counter_zero_limits_block(client):
    pool = client.app.state.store.pool
    now = datetime(2026, 12, 17, 12, 0, tzinfo=UTC)
    assert PgLlmCallCounter(pool, 0, 10).try_consume("s", now) == "session_cap"
    assert PgLlmCallCounter(pool, 10, 0).try_consume("s", now) == "day_cap"


def test_geo_provider_uses_pg_counter_when_database_url_set(client, db, monkeypatch):
    def _boom(*args, **kwargs):
        raise AssertionError("rede real proibida no teste")

    monkeypatch.setattr(socket, "socket", _boom)
    monkeypatch.setattr(socket, "create_connection", _boom)
    env = {
        "FG_V12_GEO": "1",
        "FG_GEO_PROVIDER": "google",
        "GOOGLE_MAPS_API_KEY": "MOCK-KEY",
        "FG_DATABASE_URL": client.app.state.database_url,
        "FG_GEO_DAILY_CALL_LIMIT": "1",
        "FG_GEO_MONTHLY_CALL_LIMIT": "10",
        "FG_GEO_CACHE_TTL_S": "0",
    }
    out = elevation_profile(
        [P1, P2], consent=CONSENT, env=env, transport=_elevation_ok([P1, P2])
    )
    assert out["elevation_requests"] == 1
    with pytest.raises(GeoProviderCallLimitError):
        elevation_profile([P2, P1], consent=CONSENT, env=env, transport=_elevation_ok([P1, P2]))
    row = db.execute(
        "SELECT count FROM provider_call_counters WHERE scope='google_maps_calls' AND window_key LIKE 'day:%'"
    ).fetchone()
    assert row[0] == 1


class _FakeLlmTransport:
    def __init__(self):
        self.calls = 0

    def generate(self, *, model, api_key, input_payload, timeout_s):
        self.calls += 1
        return {
            "contract_version": "llm-summary-output-v1",
            "label": "gerado por IA",
            "kind": "AI_GENERATED",
            "statements": [
                {"text": "Fato de teste com referência.", "refs": ["evt-phone-0001"]}
            ],
            "limits": [],
        }


def test_llm_service_uses_injected_pg_counter(client, db):
    pool = client.app.state.store.pool
    counter = PgLlmCallCounter(pool, 1, 5)
    transport = _FakeLlmTransport()
    cfg = LlmConfig(
        enabled=True,
        model="gemini-test",
        timeout_s=3.0,
        max_per_session=1,
        max_per_day=5,
        api_key="FAKE-KEY",
    )
    svc = LlmSummaryService(cfg, transport=transport, counter=counter)
    facts = [
        {
            "fact_id": "f0",
            "type": "SUMMARY",
            "at": "2026-12-17T12:00:00Z",
            "text": "Incidente aberto",
            "refs": ["evt-phone-0001"],
        }
    ]
    first = svc.summarize(session_id="sess-pg", incident_id="inc-1", facts=facts)
    assert first["kind"] == "AI_GENERATED"
    second = svc.summarize(session_id="sess-pg", incident_id="inc-1", facts=facts)
    assert second["kind"] == "DETERMINISTIC_FALLBACK"
    assert any("limite_session_cap" in lim for lim in second["limits"])
    assert transport.calls == 1
    # Reinício do serviço (novo objeto) com o mesmo banco continua bloqueado.
    svc2 = LlmSummaryService(cfg, transport=_FakeLlmTransport(), counter=PgLlmCallCounter(pool, 1, 5))
    third = svc2.summarize(session_id="sess-pg", incident_id="inc-1", facts=facts)
    assert third["kind"] == "DETERMINISTIC_FALLBACK"
    assert any("limite_session_cap" in lim for lim in third["limits"])


def test_pool_for_url_is_shared(client):
    url = client.app.state.database_url
    assert pool_for_url(url) is pool_for_url(url)
    close_pools()
