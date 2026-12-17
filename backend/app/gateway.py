"""Gateway de evidências (PRD §8): entrada HTTP, limite de payload e ingestão validada.

Sem mudança de comportamento em relação ao handler que ficava em `main.py`:
- limite de corpo lido em blocos (bloqueia mídia/payload grande, cobre chunked);
- validação semântica (`detection.validate_semantics`);
- ingestão idempotente no Store (RF20) e resposta 201/200/409/422.
"""

from __future__ import annotations

from fastapi import HTTPException, Request, status
from fastapi.responses import JSONResponse

from .detection import VALIDATION_VERSION, validate_semantics
from .models import EvidenceAck, EvidenceIn
from .store import Conflict, Session, Store, _now

MAX_BODY_BYTES = 16 * 1024  # evidência é pequena; bloqueia payloads com mídia (ADR-0003)
# Janela IMU de mobilidade (v1.2, FG_V12_MOBILITY): até 1200 amostras escalares, sem mídia.
MOBILITY_MAX_BODY_BYTES = 128 * 1024  # comporta 1200 amostras (~70 KiB), sem mídia


async def limit_body_size(request: Request, call_next):
    """Limite de payload (PRD §10; ADR-0003): bloqueia mídia e corpo grande demais.

    Lê em blocos e aborta ao passar de MAX_BODY_BYTES, sem bufferizar o corpo inteiro
    (cobre também Content-Length ausente/chunked). O corpo aceito é reexposto ao handler.
    """
    limit = MOBILITY_MAX_BODY_BYTES if request.url.path == "/v1/v2/mobility/analyze" else MAX_BODY_BYTES
    if request.method in {"POST", "PUT", "PATCH"}:
        declared = request.headers.get("content-length")
        if declared is not None and declared.isdigit() and int(declared) > limit:
            return JSONResponse({"detail": "payload muito grande"}, status_code=413)
        body = bytearray()
        async for chunk in request.stream():
            body.extend(chunk)
            if len(body) > limit:
                return JSONResponse({"detail": "payload muito grande"}, status_code=413)
        request._body = bytes(body)  # Starlette usa este cache em request.body()/json()
    return await call_next(request)


def ingest_evidence(ev: EvidenceIn, session: Session, store: Store) -> tuple[dict, int]:
    """Valida e ingere uma evidência. Devolve (payload da resposta, status HTTP)."""
    if ev.session_id != session.session_id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "evidência de outra sessão")
    if ev.subject_ref != session.subject_ref:
        # RF09: sem associação confiável com o sujeito da sessão, não correlaciona.
        raise HTTPException(status.HTTP_403_FORBIDDEN, "subject_ref não pertence a esta sessão")
    violations = validate_semantics(ev, session_created_at=session.created_at, now=_now())
    if violations:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            {"code": "semantic_validation_failed", "validation_version": VALIDATION_VERSION, "violations": violations},
        )
    try:
        stored, created = store.ingest_evidence(ev)
    except Conflict as c:
        msg = str(c)
        if msg.startswith("sequence_reused"):
            raise HTTPException(
                status.HTTP_409_CONFLICT, f"sequência já usada por outro evento neste fluxo ({msg})"
            ) from None
        raise HTTPException(status.HTTP_409_CONFLICT, "event_id já usado com conteúdo diferente") from None

    note = None
    if stored.incident_id is None:
        note = f"evidência registrada sem incidente (qualidade {ev.quality.state})"
    ack = EvidenceAck(
        status="accepted" if created else "duplicate",
        event_id=ev.event_id,
        received_at=stored.record.received_at,
        incident_id=stored.incident_id,
        note=note,
    )
    return ack.model_dump(mode="json"), 201 if created else 200
