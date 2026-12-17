"""Robustez operacional (PRD §12; itens de falha operacional).

- reinício do PostgreSQL com SSE ativo;
- reinício do backend com sessões abertas;
- 50 sessões de demo concorrentes (apenas ausência de erro; nenhuma alegação de desempenho).

Usa PostgreSQL e uvicorn REAIS em subprocessos, com diretório temporário descartável.
"""

from __future__ import annotations

import json
import os
import queue
import shutil
import socket
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import httpx
import pytest

from .test_api import evidence

ROOT = Path(__file__).resolve().parents[2]
BACKEND = ROOT / "backend"


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def _pg(pgdata: Path, action: str) -> str:
    code = f"""
import pgserver
from pathlib import Path
p = Path({str(pgdata)!r})
p.mkdir(parents=True, exist_ok=True)
srv = pgserver.get_server(p, cleanup_mode=None)
if {action!r} == "start":
    if "1" not in srv.psql("SELECT 1 FROM pg_database WHERE datname = 'fallguard'"):
        srv.psql("CREATE DATABASE fallguard")
    print(srv.get_uri("fallguard"))
else:
    srv.cleanup_mode = "stop"
    srv.cleanup()
    print("stopped")
"""
    r = subprocess.run(
        ["uv", "run", "--no-project", "--python", "3.12", "--with", "pgserver", "python", "-c", code],
        cwd=ROOT,
        capture_output=True,
        text=True,
        timeout=300,
    )
    if r.returncode != 0:
        raise RuntimeError(f"pgserver {action} falhou: {r.stderr[-2000:]}")
    return r.stdout.strip().splitlines()[-1]


class SseReader:
    """Lê SSE numa thread; registra status e fecha quando a conexão termina."""

    def __init__(self, base: str, token: str):
        self.events: queue.Queue = queue.Queue()
        self.status: int | None = None
        self.closed = threading.Event()
        self._t = threading.Thread(target=self._run, args=(base, token), daemon=True)
        self._t.start()

    def _run(self, base: str, token: str):
        try:
            with httpx.stream(
                "GET",
                f"{base}/v1/events/stream",
                headers={"Accept": "text/event-stream", "Authorization": f"Bearer {token}"},
                timeout=30,
            ) as r:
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
        except Exception:  # noqa: BLE001 — queda esperada no teste de reinício
            pass
        finally:
            self.closed.set()

    def next(self, kinds: set[str], timeout: float = 8.0):
        deadline = time.time() + timeout
        while time.time() < deadline:
            try:
                ev = self.events.get(timeout=max(0.01, deadline - time.time()))
            except queue.Empty:
                break
            if ev[0] in kinds:
                return ev
        raise AssertionError(f"nenhum evento {kinds} em {timeout}s")


class Env:
    def __init__(self, tmp: Path, pgdata: Path, uri: str):
        self.pgdata = pgdata
        self.uri = uri
        self.port = _free_port()
        self.base = f"http://127.0.0.1:{self.port}"
        self.proc: subprocess.Popen | None = None
        self._tmp = tmp

    def start_backend(self) -> None:
        env = {
            **os.environ,
            "FG_DATABASE_URL": self.uri,
            "FG_SSE_HEARTBEAT_S": "0.5",
            "FG_RATE_LIMIT_RPM": "10000",
            "FG_RATE_LIMIT_SESSION_RPM": "10000",
        }
        self.proc = subprocess.Popen(
            [sys.executable, "-m", "uvicorn", "app.main:app", "--port", str(self.port), "--timeout-graceful-shutdown", "2"],
            cwd=BACKEND,
            env=env,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
        )
        deadline = time.time() + 30
        while time.time() < deadline:
            try:
                if httpx.get(f"{self.base}/healthz", timeout=1).status_code == 200:
                    return
            except httpx.HTTPError:
                time.sleep(0.2)
        self.stop_backend()
        raise RuntimeError("uvicorn não subiu")

    def stop_backend(self) -> None:
        if self.proc is not None:
            self.proc.terminate()
            try:
                self.proc.wait(timeout=10)
            except subprocess.TimeoutExpired:
                self.proc.kill()
                self.proc.wait(timeout=5)
            self.proc = None

    def start_db(self) -> None:
        _pg(self.pgdata, "start")

    def stop_db(self) -> None:
        _pg(self.pgdata, "stop")

    def wait_db_ready(self, timeout: float = 20.0) -> None:
        deadline = time.time() + timeout
        last = None
        while time.time() < deadline:
            try:
                r = httpx.post(f"{self.base}/v1/demo/sessions", timeout=2)
                if r.status_code == 201:
                    return
                last = r.text
            except httpx.HTTPError as e:
                last = str(e)
            time.sleep(0.3)
        raise AssertionError(f"backend não recuperou o banco em {timeout}s: {last}")


@pytest.fixture(scope="module")
def env(tmp_path_factory):
    tmp = tmp_path_factory.mktemp("robust")
    pgdata = tmp / "pgdata"
    uri = _pg(pgdata, "start")
    e = Env(tmp, pgdata, uri)
    e.start_backend()
    try:
        yield e
    finally:
        e.stop_backend()
        try:
            _pg(pgdata, "stop")
        except Exception:  # noqa: BLE001
            pass
        shutil.rmtree(tmp, ignore_errors=True)


def _session(base: str) -> dict:
    r = httpx.post(f"{base}/v1/demo/sessions")
    assert r.status_code == 201, r.text
    return r.json()


def _post(base: str, s: dict, ev: dict) -> httpx.Response:
    return httpx.post(f"{base}/v1/evidence", json=ev, headers={"Authorization": f"Bearer {s['token']}"})


def test_database_restart_with_active_sse_recovers_without_losing_sessions(env):
    s = _session(env.base)
    r = _post(env.base, s, evidence(s, "evt-before-db-restart"))
    assert r.status_code == 201, r.text
    inc_id = r.json()["incident_id"]

    reader = SseReader(env.base, s["token"])
    kind, snap = reader.next({"snapshot"})
    assert [i["incident_id"] for i in snap["incidents"]] == [inc_id]

    # Banco cai com o SSE ativo: o stream termina, o processo do backend continua vivo.
    env.stop_db()
    try:
        assert reader.closed.wait(15), "stream SSE não encerrou após o banco cair"
        assert env.proc is not None and env.proc.poll() is None, "backend morreu junto com o banco"
        assert httpx.get(f"{env.base}/healthz", timeout=2).status_code == 200
    finally:
        env.start_db()

    # Backend reabre conexões e a sessão (no banco) continua válida.
    env.wait_db_ready()
    tl = httpx.get(f"{env.base}/v1/incidents/{inc_id}/timeline", headers={"Authorization": f"Bearer {s['token']}"})
    assert tl.status_code == 200, tl.text
    assert tl.json()["incident"]["status"] == "CHECK_IN"

    # Nova conexão SSE recupera o snapshot e volta a receber incidentes em tempo real.
    reader2 = SseReader(env.base, s["token"])
    kind, snap2 = reader2.next({"snapshot"})
    assert inc_id in [i["incident_id"] for i in snap2["incidents"]]
    r2 = _post(env.base, s, evidence(s, "evt-after-db-restart", sequence=2))
    assert r2.status_code == 201, r2.text
    kind, inc = reader2.next({"incident"})
    assert inc["incident_id"] == r2.json()["incident_id"]


def test_backend_restart_with_open_sessions_preserves_state(env):
    s = _session(env.base)
    r = _post(env.base, s, evidence(s, "evt-before-backend-restart"))
    assert r.status_code == 201, r.text
    inc_id = r.json()["incident_id"]

    env.stop_backend()
    env.start_backend()

    # Mesma credencial e mesma sessão continuam válidas após o reinício do processo.
    incs = httpx.get(f"{env.base}/v1/incidents", headers={"Authorization": f"Bearer {s['token']}"})
    assert incs.status_code == 200, incs.text
    assert [i["incident_id"] for i in incs.json()] == [inc_id]

    reader = SseReader(env.base, s["token"])
    kind, snap = reader.next({"snapshot"})
    assert inc_id in [i["incident_id"] for i in snap["incidents"]]

    r2 = _post(env.base, s, evidence(s, "evt-after-backend-restart", sequence=2))
    assert r2.status_code == 201, r2.text
    kind, inc = reader.next({"incident"})
    assert inc["incident_id"] == r2.json()["incident_id"]


def test_fifty_concurrent_demo_sessions_without_errors(env):
    """50 sessões de demo concorrentes: só verifica ausência de erro (sem métrica de desempenho)."""

    def one(i: int) -> tuple[int, int, int, str, str]:
        with httpx.Client(timeout=20) as c:
            rs = c.post(f"{env.base}/v1/demo/sessions")
            if rs.status_code != 201:
                return rs.status_code, 0, 0, "", rs.text
            s = rs.json()
            ev = evidence(s, f"evt-conc-{i}")
            re_ = c.post(
                f"{env.base}/v1/evidence", json=ev, headers={"Authorization": f"Bearer {s['token']}"}
            )
            rc = c.get(f"{env.base}/v1/coverage", headers={"Authorization": f"Bearer {s['token']}"})
            return (
                rs.status_code,
                re_.status_code,
                rc.status_code,
                s["session_id"],
                (re_.json().get("incident_id") or "") if re_.headers.get("content-type", "").startswith("application/json") else "",
            )

    with ThreadPoolExecutor(max_workers=50) as pool:
        results = list(pool.map(one, range(50)))

    assert all(r[0] == 201 and r[1] == 201 and r[2] == 200 for r in results), [
        r for r in results if not (r[0] == 201 and r[1] == 201 and r[2] == 200)
    ]
    session_ids = {r[3] for r in results}
    assert len(session_ids) == 50
    assert all(r[4].startswith("inc-") for r in results)
