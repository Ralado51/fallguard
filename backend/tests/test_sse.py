"""SSE /v1/events/stream contra um uvicorn REAL (subprocesso) sobre PostgreSQL real."""

from __future__ import annotations

import json
import os
import queue
import socket
import subprocess
import sys
import threading
import time
from pathlib import Path

import httpx
import pytest

from .test_api import evidence

BACKEND = Path(__file__).resolve().parents[1]


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@pytest.fixture(scope="module")
def live(database_url):
    port = _free_port()
    env = {
        **os.environ,
        "FG_DATABASE_URL": database_url,
        "FG_SSE_HEARTBEAT_S": "0.5",
        # Limites curtos só no teste, para observar as transições em segundos.
        "FG_COVERAGE_STALE_S": "1",
        "FG_COVERAGE_UNAVAILABLE_S": "2",
    }
    proc = subprocess.Popen(
        # SSE são infinitos: sem limite, o shutdown gracioso esperaria para sempre.
        [sys.executable, "-m", "uvicorn", "app.main:app", "--port", str(port), "--timeout-graceful-shutdown", "2"],
        cwd=BACKEND,
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
    )
    base = f"http://127.0.0.1:{port}"
    deadline = time.time() + 30
    while time.time() < deadline:
        try:
            if httpx.get(f"{base}/healthz", timeout=1).status_code == 200:
                break
        except httpx.HTTPError:
            time.sleep(0.2)
    else:
        proc.kill()
        raise RuntimeError(f"uvicorn não subiu: {proc.stderr.read().decode()[-2000:]}")
    yield base
    proc.terminate()
    proc.wait(timeout=10)


class Stream:
    """Lê eventos SSE numa thread e os entrega por fila."""

    def __init__(self, base: str, token: str | None):
        self.events: queue.Queue = queue.Queue()
        self.status: int | None = None
        self.closed = threading.Event()
        headers = {"Accept": "text/event-stream"}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        self._t = threading.Thread(target=self._run, args=(base, headers), daemon=True)
        self._t.start()

    def _run(self, base, headers):
        try:
            with httpx.stream("GET", f"{base}/v1/events/stream", headers=headers, timeout=30) as r:
                self.status = r.status_code
                if r.status_code != 200:
                    return
                event = None
                for line in r.iter_lines():
                    if line.startswith("event: "):
                        event = line[7:]
                    elif line.startswith("data: ") and event:
                        self.events.put((event, json.loads(line[6:])))
                        event = None
        except httpx.HTTPError:
            pass
        finally:
            self.closed.set()

    def next(self, kinds: set[str], timeout: float = 5.0):
        deadline = time.time() + timeout
        while time.time() < deadline:
            try:
                ev = self.events.get(timeout=max(0.01, deadline - time.time()))
            except queue.Empty:
                break
            if ev[0] in kinds:
                return ev
        raise AssertionError(f"nenhum evento {kinds} em {timeout}s")


def session(base: str) -> dict:
    return httpx.post(f"{base}/v1/demo/sessions").json()


def post(base: str, s: dict, ev: dict) -> httpx.Response:
    return httpx.post(f"{base}/v1/evidence", json=ev, headers={"Authorization": f"Bearer {s['token']}"})


def test_stream_requires_auth(live):
    st = Stream(live, None)
    st.closed.wait(5)
    assert st.status == 401


def test_snapshot_on_connect_then_realtime_incident(live):
    s = session(live)
    assert post(live, s, evidence(s, "evt-before")).status_code == 201
    st = Stream(live, s["token"])
    kind, snap = st.next({"snapshot"})
    assert [i["status"] for i in snap["incidents"]] == ["CANDIDATE"]

    t0 = time.time()
    inc_id = post(live, s, evidence(s, "evt-live", sequence=2)).json()["incident_id"]
    kind, inc = st.next({"incident"})
    assert inc["incident_id"] == inc_id
    print(f"latência notify→SSE (local): {time.time() - t0:.3f}s")


def test_heartbeats_flow(live):
    s = session(live)
    st = Stream(live, s["token"])
    st.next({"snapshot"})
    st.next({"heartbeat"}, timeout=3)


def test_other_sessions_events_are_never_delivered(live):
    a, b = session(live), session(live)
    st = Stream(live, b["token"])
    st.next({"snapshot"})
    post(live, a, evidence(a, "evt-a"))
    # Dá tempo de sobra para um vazamento aparecer; só heartbeats podem chegar.
    deadline = time.time() + 2
    while time.time() < deadline:
        try:
            kind, _ = st.events.get(timeout=0.2)
        except queue.Empty:
            continue
        assert kind == "heartbeat", f"evento de outra sessão vazou: {kind}"


def test_reconnect_recovers_incidents_missed_while_disconnected(live):
    s = session(live)
    st = Stream(live, s["token"])
    st.next({"snapshot"})
    # "Desconectado": cria incidente sem ninguém escutando este cliente.
    inc_id = post(live, s, evidence(s, "evt-missed")).json()["incident_id"]
    st2 = Stream(live, s["token"])  # reconexão
    _, snap = st2.next({"snapshot"})
    assert inc_id in [i["incident_id"] for i in snap["incidents"]]


def test_deleted_session_ends_stream(live):
    s = session(live)
    st = Stream(live, s["token"])
    st.next({"snapshot"})
    assert httpx.delete(f"{live}/v1/demo/session", headers={"Authorization": f"Bearer {s['token']}"}).status_code == 204
    st.next({"session_ended"}, timeout=3)
    assert st.closed.wait(3)


def heartbeat(base: str, s: dict, seq: int, **over) -> httpx.Response:
    from datetime import UTC, datetime

    body = {
        "schema_version": "1.0", "modality": "VISION", "input_mode": "LIVE", "source_id": "webcam",
        "stream_id": "st-1", "sent_at": datetime.now(UTC).isoformat(), "sequence": seq, "active": True,
        "quality": {"state": "VALID", "reasons": []},
    }
    body.update(over)
    return httpx.post(f"{base}/v1/coverage/heartbeat", json=body, headers={"Authorization": f"Bearer {s['token']}"})


def test_coverage_transitions_are_pushed_without_new_requests(live):
    s = session(live)
    st = Stream(live, s["token"])
    _, snap = st.next({"snapshot"})
    assert snap["coverage"]["overall"] == "NO_COVERAGE"

    assert heartbeat(live, s, 1).json()["accepted"] is True
    _, c = st.next({"coverage"})
    assert c["modalities"]["VISION"]["state"] == "AVAILABLE"
    # Nenhuma requisição a mais: o tempo sozinho degrada e depois indisponibiliza.
    _, c = st.next({"coverage"}, timeout=4)
    assert c["modalities"]["VISION"]["state"] == "DEGRADED"
    _, c = st.next({"coverage"}, timeout=4)
    assert c["modalities"]["VISION"]["state"] == "UNAVAILABLE"
    assert c["overall"] == "NO_COVERAGE"
