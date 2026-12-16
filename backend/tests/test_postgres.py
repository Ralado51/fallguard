"""Propriedades da persistência em PostgreSQL real (PRD §8, RF20, §8.4)."""

from __future__ import annotations

import os
from concurrent.futures import ThreadPoolExecutor

import psycopg
import pytest
from fastapi.testclient import TestClient

from app.db.migrate import migrate

from .test_api import auth, evidence, new_session


def test_data_survives_application_restart(client, database_url):
    s = new_session(client)
    inc_id = client.post("/v1/evidence", json=evidence(s), headers=auth(s)).json()["incident_id"]

    # Nova instância da aplicação (novo lifespan, novo pool) sobre o mesmo banco.
    from app.main import app

    shared = app.state.store  # a fixture de sessão compartilha o mesmo app; restaurar ao fim
    try:
        with TestClient(app) as fresh:
            assert app.state.store is not shared  # de fato outro pool
            r = fresh.get(f"/v1/incidents/{inc_id}/timeline", headers=auth(s))
            assert r.status_code == 200
            assert r.json()["incident"]["status"] == "CHECK_IN"
            assert [e["type"] for e in r.json()["timeline"]] == ["EVIDENCE", "TRANSITION", "TRANSITION"]
    finally:
        app.state.store = shared


def test_concurrent_identical_deliveries_create_exactly_one_incident(client, db):
    """RF20 sob concorrência real: 20 entregas simultâneas do MESMO evento."""
    s = new_session(client)
    ev = evidence(s)
    with ThreadPoolExecutor(max_workers=20) as pool:
        codes = list(pool.map(lambda _: client.post("/v1/evidence", json=ev, headers=auth(s)).status_code, range(20)))
    assert sorted(codes) == [200] * 19 + [201]
    assert db.execute("SELECT count(*) FROM incidents WHERE session_id = %s", (s["session_id"],)).fetchone()[0] == 1
    assert db.execute("SELECT count(*) FROM evidence WHERE session_id = %s", (s["session_id"],)).fetchone()[0] == 1


def test_concurrent_different_events_same_sequence_only_one_wins(client, db):
    s = new_session(client)
    evs = [evidence(s, f"evt-race-{i}", sequence=7) for i in range(10)]
    with ThreadPoolExecutor(max_workers=10) as pool:
        codes = list(pool.map(lambda e: client.post("/v1/evidence", json=e, headers=auth(s)).status_code, evs))
    assert sorted(codes) == [201] + [409] * 9
    assert db.execute("SELECT count(*) FROM incidents WHERE session_id = %s", (s["session_id"],)).fetchone()[0] == 1


def test_timeline_is_append_only_in_the_database(client, db):
    s = new_session(client)
    client.post("/v1/evidence", json=evidence(s), headers=auth(s))
    with pytest.raises(psycopg.errors.RaiseException, match="append-only"):
        db.execute("UPDATE incident_timeline SET at = now()")


def test_migrations_are_idempotent(database_url):
    assert migrate(database_url) == []  # já aplicadas no lifespan
    with psycopg.connect(database_url) as c:
        versions = [r[0] for r in c.execute("SELECT version FROM schema_migrations ORDER BY version")]
    from app.db.migrate import MIGRATIONS

    assert versions == sorted(f.stem for f in MIGRATIONS.glob("*.sql"))
    assert versions[0] == "0001_initial"


def test_app_refuses_to_start_without_database(monkeypatch):
    monkeypatch.delenv("FG_DATABASE_URL", raising=False)
    from app.main import app

    with pytest.raises(RuntimeError, match="FG_DATABASE_URL"):
        with TestClient(app):
            pass
    assert "FG_DATABASE_URL" not in os.environ
