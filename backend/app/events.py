"""SSE por sessão (PRD §8, §8.5 GET /v1/events/stream).

- Ao conectar (ou reconectar): `snapshot` com todos os incidentes da sessão; é assim que o
  cliente recupera o que perdeu enquanto esteve desconectado.
- Depois: `incident` a cada incidente criado/alterado. A origem é o LISTEN/NOTIFY do
  PostgreSQL, emitido só no commit.
- `coverage` quando o estado de cobertura muda (RF11/RF12). É recalculado a cada segundo, porque
  a degradação por tempo sem heartbeat acontece sem nenhum evento novo.
- `heartbeat` a cada FG_SSE_HEARTBEAT_S: o cliente detecta conexão morta e o servidor
  confere se a sessão continua válida.
- `session_ended` quando a sessão é apagada ou expira; o stream então é fechado.

Cada stream mantém uma conexão LISTEN dedicada (adequado à escala da demo; ver LIMITATIONS).
"""

from __future__ import annotations

import json
import os
import time
from collections.abc import AsyncIterator

import anyio
import psycopg
from fastapi import Request

from .store import EVENTS_CHANNEL, Store, _now

HEARTBEAT_S = float(os.environ.get("FG_SSE_HEARTBEAT_S", "15"))
COVERAGE_TICK_S = 1.0


def _coverage_signature(cov: dict) -> str:
    # Muda quando estado/motivos mudam (a idade em segundos não conta como mudança).
    return json.dumps([cov["overall"], {m: (v["state"], v["reasons"]) for m, v in cov["modalities"].items()}])


def sse(event: str, data: object) -> bytes:
    return f"event: {event}\ndata: {json.dumps(data, default=str, ensure_ascii=False)}\n\n".encode()


async def session_events(request: Request, store: Store, session_id: str, conninfo: str) -> AsyncIterator[bytes]:
    aconn = await psycopg.AsyncConnection.connect(conninfo, autocommit=True)
    try:
        # LISTEN antes do snapshot: nada criado entre os dois se perde (no pior caso, chega repetido).
        await aconn.execute(f"LISTEN {EVENTS_CHANNEL}")
        def cov():
            return store.coverage(session_id, _now(), store.policy)

        incidents = await anyio.to_thread.run_sync(store.list_incidents, session_id)
        coverage = await anyio.to_thread.run_sync(cov)
        last_sig = _coverage_signature(coverage)
        yield sse("snapshot", {"incidents": [i.model_dump(mode="json") for i in incidents], "coverage": coverage})
        last_beat = time.monotonic()

        while True:
            if await request.is_disconnected():
                return
            async for n in aconn.notifies(timeout=min(COVERAGE_TICK_S, HEARTBEAT_S)):
                payload = json.loads(n.payload)
                if payload.get("session_id") != session_id:
                    continue  # isolamento: eventos de outras sessões nunca saem
                if payload.get("type") == "incident":
                    inc = await anyio.to_thread.run_sync(store.get_incident_data, session_id, payload["incident_id"])
                    if inc is not None:
                        yield sse("incident", inc.model_dump(mode="json"))
                elif payload.get("type") == "v2_evidence":
                    # v1.2: evento derivado/evidência v2 da própria sessão (já filtrado acima).
                    yield sse("v2_evidence", {k: v for k, v in payload.items() if k != "session_id"})
                elif payload.get("type") == "v2_coverage":
                    yield sse("v2_coverage", {"refresh": True})
            coverage = await anyio.to_thread.run_sync(cov)
            sig = _coverage_signature(coverage)
            if sig != last_sig:
                last_sig = sig
                yield sse("coverage", coverage)
            if time.monotonic() - last_beat >= HEARTBEAT_S:
                last_beat = time.monotonic()
                # Heartbeat + checagem da sessão.
                if not await anyio.to_thread.run_sync(store.session_alive, session_id):
                    yield sse("session_ended", {"session_id": session_id})
                    return
                yield sse("heartbeat", {})
    finally:
        await aconn.close()
