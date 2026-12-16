"""FallGuard backend: uma única app FastAPI (modo TESTE).

G1: sessões de demo, ingestão idempotente de evidências, incidentes CANDIDATE
com timeline. Nenhum contato real é acionado (PRD §4).
"""

from __future__ import annotations

from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, Request, status
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .models import EvidenceAck, EvidenceIn, Incident, SessionOut, TimelineEntry
from .store import Conflict, Session, Store, _now
from .validation import VALIDATION_VERSION, validate_semantics

MAX_BODY_BYTES = 16 * 1024  # evidência é pequena; bloqueia payloads com mídia (ADR-0003)

app = FastAPI(title="FallGuard (experimental, modo TESTE)", version="0.2.0")
app.state.store = Store()

_bearer = HTTPBearer(auto_error=False)


@app.middleware("http")
async def limit_body_size(request: Request, call_next):
    if request.method in {"POST", "PUT", "PATCH"}:
        declared = request.headers.get("content-length")
        if declared is not None and declared.isdigit() and int(declared) > MAX_BODY_BYTES:
            return JSONResponse({"detail": "payload muito grande"}, status_code=413)
        body = await request.body()  # cobre também corpo sem content-length
        if len(body) > MAX_BODY_BYTES:
            return JSONResponse({"detail": "payload muito grande"}, status_code=413)
    return await call_next(request)


def get_store(request: Request) -> Store:
    return request.app.state.store


def current_session(
    store: Annotated[Store, Depends(get_store)],
    creds: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> Session:
    # A credencial é o token emitido pelo servidor; o session_id do cliente não autentica (RF25).
    if creds is None or creds.scheme.lower() != "bearer":
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "credencial de sessão ausente")
    s = store.session_for_token(creds.credentials)
    if s is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "sessão inválida ou expirada")
    return s


StoreDep = Annotated[Store, Depends(get_store)]
SessionDep = Annotated[Session, Depends(current_session)]


@app.get("/")
def root() -> dict:
    return {"service": "fallguard", "status": "experimental-prototype", "mode": "TEST"}


@app.get("/healthz")
def healthz() -> dict:
    return {"ok": True}


@app.post("/v1/demo/sessions", status_code=status.HTTP_201_CREATED)
def create_session(store: StoreDep) -> SessionOut:
    s, token = store.create_session()
    return SessionOut(session_id=s.session_id, subject_ref=s.subject_ref, token=token, expires_at=s.expires_at)


@app.post(
    "/v1/evidence",
    responses={200: {"model": EvidenceAck, "description": "duplicata idempotente"}, 409: {}, 413: {}},
    status_code=status.HTTP_201_CREATED,
)
def ingest_evidence(ev: EvidenceIn, session: SessionDep, store: StoreDep) -> JSONResponse:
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
            raise HTTPException(status.HTTP_409_CONFLICT, f"sequência já usada por outro evento neste fluxo ({msg})") from None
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
    return JSONResponse(ack.model_dump(mode="json"), status_code=201 if created else 200)


@app.get("/v1/incidents")
def list_incidents(session: SessionDep, store: StoreDep) -> list[Incident]:
    return store.list_incidents(session.session_id)


@app.get("/v1/incidents/{incident_id}/timeline")
def incident_timeline(incident_id: str, session: SessionDep, store: StoreDep) -> dict:
    s = store.get_incident(session.session_id, incident_id)
    if s is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "incidente não encontrado")
    return {
        "incident": s.incident.model_dump(mode="json"),
        "timeline": [TimelineEntry.model_validate(e).model_dump(mode="json") for e in s.timeline],
    }
