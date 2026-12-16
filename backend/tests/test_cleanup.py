"""Limpeza de sessões (PRD §10) e reinício da demo (RF24) sobre PostgreSQL real."""

from __future__ import annotations

import time

from .test_api import auth, evidence, new_session


def _count(db, table: str, session_id: str) -> int:
    return db.execute(f"SELECT count(*) FROM {table} WHERE session_id = %s", (session_id,)).fetchone()[0]


def test_delete_session_removes_all_own_data_and_spares_others(client, db):
    a, b = new_session(client), new_session(client)
    inc_a = client.post("/v1/evidence", json=evidence(a, "evt-a"), headers=auth(a)).json()["incident_id"]
    client.post("/v1/evidence", json=evidence(b, "evt-b"), headers=auth(b))

    assert client.delete("/v1/demo/session", headers=auth(a)).status_code == 204

    assert _count(db, "sessions", a["session_id"]) == 0
    assert _count(db, "evidence", a["session_id"]) == 0
    assert _count(db, "incidents", a["session_id"]) == 0
    assert db.execute("SELECT count(*) FROM incident_timeline WHERE incident_id = %s", (inc_a,)).fetchone()[0] == 0
    # Token de A deixa de valer.
    assert client.get("/v1/incidents", headers=auth(a)).status_code == 401
    # B intacta.
    assert len(client.get("/v1/incidents", headers=auth(b)).json()) == 1
    assert _count(db, "evidence", b["session_id"]) == 1


def test_delete_session_requires_auth(client):
    assert client.delete("/v1/demo/session").status_code == 401


def test_purge_removes_only_expired_sessions_with_their_data(client, db):
    from app.main import app

    old, fresh = new_session(client), new_session(client)
    client.post("/v1/evidence", json=evidence(old, "evt-old"), headers=auth(old))
    db.execute("UPDATE sessions SET expires_at = now() - interval '1 second' WHERE session_id = %s", (old["session_id"],))

    assert app.state.store.purge_expired() == 1
    assert _count(db, "sessions", old["session_id"]) == 0
    assert _count(db, "evidence", old["session_id"]) == 0
    assert _count(db, "incidents", old["session_id"]) == 0
    assert _count(db, "sessions", fresh["session_id"]) == 1


def test_expired_session_token_is_rejected_before_purge(client, db):
    s = new_session(client)
    db.execute("UPDATE sessions SET expires_at = now() - interval '1 second' WHERE session_id = %s", (s["session_id"],))
    assert client.get("/v1/incidents", headers=auth(s)).status_code == 401


def test_background_purger_runs_and_removes_expired(client, db, monkeypatch):
    import app.main as main

    assert main.app.state.purger.is_alive()
    # Ciclo curto num purgador isolado, sobre o mesmo store, para observar a remoção real.
    import threading

    s = new_session(client)
    db.execute("UPDATE sessions SET expires_at = now() - interval '1 second' WHERE session_id = %s", (s["session_id"],))
    monkeypatch.setattr(main, "PURGE_INTERVAL_S", 0.05)
    stop = threading.Event()
    t = threading.Thread(target=main._purge_loop, args=(main.app.state.store, stop), daemon=True)
    t.start()
    deadline = time.time() + 5
    while time.time() < deadline and _count(db, "sessions", s["session_id"]):
        time.sleep(0.05)
    stop.set()
    t.join(timeout=2)
    assert _count(db, "sessions", s["session_id"]) == 0
