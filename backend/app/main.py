"""FallGuard backend: uma única app FastAPI (modo TESTE).

G1: sessões de demo, ingestão idempotente de evidências, incidentes CANDIDATE
com timeline. Nenhum contato real é acionado (PRD §4).
"""

from __future__ import annotations

import logging
import os
import threading
from contextlib import asynccontextmanager
from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, FastAPI, Header, HTTPException, Request, status
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, StreamingResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from psycopg_pool import ConnectionPool

from . import incidents as life
from .benchmark import run_benchmark
from .coverage import current_coverage_response, heartbeat_response
from .db.migrate import migrate
from .events import session_events
from .gateway import MAX_BODY_BYTES, ingest_evidence as gateway_ingest_evidence, limit_body_size
from .ratelimit import build_rate_limiters, client_ip_from_forwarded, retry_after_header
from .models import (
    CheckInIn,
    EvidenceAck,
    EvidenceIn,
    HeartbeatIn,
    Incident,
    ManualIncidentIn,
    ResolveIn,
    SessionOut,
    TimelineEntry,
)
from .store import Session, Store, _now
from .summary import produce_summary




@asynccontextmanager
async def lifespan(app: FastAPI):
    # PostgreSQL é obrigatório (PRD §8): sem URL, a aplicação não sobe (nada de fallback em memória).
    url = os.environ.get("FG_DATABASE_URL")
    if not url:
        raise RuntimeError("FG_DATABASE_URL não definida (ver README: banco local de desenvolvimento)")
    if os.environ.get("FG_AUTO_MIGRATE", "1") == "1":
        migrate(url)
    pool = ConnectionPool(url, min_size=1, max_size=int(os.environ.get("FG_DB_POOL_MAX", "10")), open=True)
    store = Store(pool)
    from .notify import build_notifier

    store.notifier = build_notifier(pool)
    app.state.store = store
    app.state.database_url = url
    app.state.ratelimit = build_rate_limiters()
    stop = threading.Event()
    purger = threading.Thread(target=_purge_loop, args=(store, stop), name="session-purger", daemon=True)
    purger.start()
    app.state.purger = purger
    checkin = threading.Thread(target=_checkin_loop, args=(store, stop), name="checkin-timeout", daemon=True)
    checkin.start()
    app.state.checkin = checkin
    notify = threading.Thread(target=_notify_loop, args=(store, stop), name="notify-worker", daemon=True)
    notify.start()
    app.state.notify = notify
    try:
        yield
    finally:
        stop.set()
        purger.join(timeout=5)
        checkin.join(timeout=5)
        notify.join(timeout=5)
        pool.close()


log = logging.getLogger("fallguard")
PURGE_INTERVAL_S = float(os.environ.get("FG_PURGE_INTERVAL_S", "600"))


def _purge_loop(store: Store, stop: threading.Event) -> None:
    """Limpeza efetiva de sessões expiradas: na subida e a cada FG_PURGE_INTERVAL_S (padrão 10 min)."""
    while True:
        try:
            n = store.purge_expired()
            if n:
                log.info("sessões expiradas removidas: %d", n)
        except Exception:  # não derruba a aplicação; tenta de novo no próximo ciclo
            log.exception("falha na limpeza de sessões expiradas")
        if stop.wait(PURGE_INTERVAL_S):
            return


CHECKIN_SWEEP_S = float(os.environ.get("FG_CHECKIN_SWEEP_S", "1"))


def _checkin_loop(store: Store, stop: threading.Event) -> None:
    """Aplica a política de timeout de check-in (RF15) usando o relógio do servidor."""
    while True:
        try:
            store.apply_checkin_timeouts(_now())
        except Exception:
            log.exception("falha ao aplicar timeout de check-in")
        if stop.wait(CHECKIN_SWEEP_S):
            return


NOTIFY_POLL_S = float(os.environ.get("FG_NOTIFY_POLL_S", "0.5"))


def _notify_loop(store: Store, stop: threading.Event) -> None:
    """Envia avisos enfileirados em segundo plano (nunca bloqueia a criação do incidente)."""
    while True:
        try:
            notifier = getattr(store, "notifier", None)
            if notifier is not None and not notifier.paused:
                notifier.process_pending()
        except Exception:  # não derruba a aplicação; tenta de novo no próximo ciclo
            log.exception("falha ao processar avisos pendentes")
        if stop.wait(NOTIFY_POLL_S):
            return


app = FastAPI(title="FallGuard (experimental, modo TESTE)", version="0.4.0", lifespan=lifespan)

_bearer = HTTPBearer(auto_error=False)


def _client_ip(request: Request) -> str:
    remote = request.client.host if request.client else "unknown"
    if os.environ.get("FG_TRUST_PROXY") == "1":
        hops = int(os.environ.get("FG_TRUSTED_PROXY_HOPS", "2"))
        return client_ip_from_forwarded(remote, request.headers.get("x-forwarded-for"), hops)
    return remote


@app.middleware("http")
async def rate_limit(request: Request, call_next):
    """Limitação de taxa por IP nas rotas /v1 (PRD §10). /healthz não é limitado."""
    if not request.url.path.startswith("/v1/"):
        return await call_next(request)
    limiters = getattr(request.app.state, "ratelimit", None)
    if not limiters:
        return await call_next(request)
    key = _client_ip(request)
    limiter = (
        limiters["session"]
        if request.method == "POST" and request.url.path == "/v1/demo/sessions"
        else limiters["general"]
    )
    allowed, retry_after = limiter.check(key)
    if not allowed:
        return JSONResponse(
            {"detail": "limite de requisições excedido"},
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            headers={"Retry-After": retry_after_header(retry_after)},
        )
    return await call_next(request)


# Limite de payload registrado a partir do gateway (mesmo comportamento anterior).
app.middleware("http")(limit_body_size)


def get_store(request: Request) -> Store:
    return request.app.state.store


@dataclass(frozen=True)
class Principal:
    session: Session
    role: str  # SUBJECT (pessoa monitorada) | CAREGIVER (painel do cuidador)


def current_principal(
    store: Annotated[Store, Depends(get_store)],
    creds: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> Principal:
    # A credencial é o token emitido pelo servidor; o session_id do cliente não autentica (RF25).
    if creds is None or creds.scheme.lower() != "bearer":
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "credencial de sessão ausente")
    resolved = store.principal_for_token(creds.credentials)
    if resolved is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "sessão inválida ou expirada")
    session, role = resolved
    return Principal(session=session, role=role)


def current_session(principal: Annotated[Principal, Depends(current_principal)]) -> Session:
    return principal.session


def _require(principal: Principal, *roles: str) -> Session:
    if principal.role not in roles:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            f"papel {principal.role} não autorizado nesta operação (requer {'/'.join(roles)})",
        )
    return principal.session


def subject_session(principal: Annotated[Principal, Depends(current_principal)]) -> Session:
    """RF25: operações da pessoa monitorada (evidência, heartbeat, pedido manual, check-in)."""
    return _require(principal, "SUBJECT")


def caregiver_session(principal: Annotated[Principal, Depends(current_principal)]) -> Session:
    """RF25: operações do cuidador (recebimento técnico, reconhecimento, resolução)."""
    return _require(principal, "CAREGIVER")


def get_clock():
    """Relógio do servidor. Sobrescrito em testes de relógio virtual (PRD §9.2: cobertura)."""
    return _now


StoreDep = Annotated[Store, Depends(get_store)]
SessionDep = Annotated[Session, Depends(current_session)]
SubjectDep = Annotated[Session, Depends(subject_session)]
CaregiverDep = Annotated[Session, Depends(caregiver_session)]
ClockDep = Annotated[object, Depends(get_clock)]


def _sanitize_non_finite(obj):
    """Evita 500 ao serializar 422 cujo `input` contenha NaN/Infinity (JSON não-padrão)."""
    if isinstance(obj, float) and (obj != obj or obj in (float("inf"), float("-inf"))):
        return str(obj)
    if isinstance(obj, dict):
        return {k: _sanitize_non_finite(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_sanitize_non_finite(v) for v in obj]
    return obj


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    return JSONResponse(
        {"detail": _sanitize_non_finite(jsonable_encoder(exc.errors()))},
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
    )


@app.get("/")
def root() -> dict:
    return {"service": "fallguard", "status": "experimental-prototype", "mode": "TEST"}


@app.get("/healthz")
def healthz() -> dict:
    return {"ok": True}


@app.post("/v1/demo/sessions", status_code=status.HTTP_201_CREATED)
def create_session(store: StoreDep) -> SessionOut:
    s, token, caregiver_token = store.create_session()
    return SessionOut(
        session_id=s.session_id,
        subject_ref=s.subject_ref,
        token=token,
        caregiver_token=caregiver_token,
        expires_at=s.expires_at,
    )


@app.delete("/v1/demo/session", status_code=status.HTTP_204_NO_CONTENT)
def end_session(session: SessionDep, store: StoreDep) -> None:
    """Encerra a sessão de demo e apaga todos os seus dados (RF24). Outras sessões não são afetadas."""
    store.delete_session(session.session_id)


@app.post(
    "/v1/evidence",
    responses={200: {"model": EvidenceAck, "description": "duplicata idempotente"}, 409: {}, 413: {}},
    status_code=status.HTTP_201_CREATED,
)
def ingest_evidence(ev: EvidenceIn, session: SubjectDep, store: StoreDep) -> JSONResponse:
    payload, code = gateway_ingest_evidence(ev, session, store)
    return JSONResponse(payload, status_code=code)


@app.post("/v1/coverage/heartbeat")
def coverage_heartbeat(hb: HeartbeatIn, session: SubjectDep, store: StoreDep, clock: ClockDep) -> dict:
    """Heartbeat de modalidade (RF11). O servidor carimba o recebimento com o próprio relógio."""
    return heartbeat_response(hb, session, store, clock())


@app.get("/v1/coverage")
def get_coverage(session: SessionDep, store: StoreDep, clock: ClockDep) -> dict:
    """Cobertura atual por modalidade (RF11, RF12). Não altera incidentes."""
    return current_coverage_response(session, store, clock())


@app.get("/v1/events/stream", response_class=StreamingResponse)
def events_stream(request: Request, session: SessionDep, store: StoreDep) -> StreamingResponse:
    """SSE da sessão: snapshot ao conectar, depois incidentes em tempo real (PRD §8.5)."""
    return StreamingResponse(
        session_events(request, store, session.session_id, request.app.state.database_url),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )


@app.get("/v1/benchmark")
def benchmark() -> dict:
    """RF26: benchmark reprodutível sobre cenários SINTÉTICOS (sem métricas clínicas)."""
    return run_benchmark()


@app.get("/v1/incidents")
def list_incidents(session: SessionDep, store: StoreDep) -> list[Incident]:
    return store.list_incidents(session.session_id)


@app.post("/v1/incidents/manual", status_code=status.HTTP_201_CREATED)
def manual_incident(body: ManualIncidentIn, session: SubjectDep, store: StoreDep) -> Incident:
    """RF13/RF15: pedido manual de ajuda em modo TESTE (não depende de sensores)."""
    return store.manual_incident(session.session_id, session.subject_ref, body.reason, _now())


def _lifecycle(store: Store, session: Session, incident_id: str, fn) -> Incident:
    try:
        inc = fn()
    except life.InvalidTransition as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from None
    if inc is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "incidente não encontrado")
    return inc


@app.post("/v1/incidents/{incident_id}/check-in")
def incident_check_in(incident_id: str, body: CheckInIn, session: SubjectDep, store: StoreDep) -> Incident:
    """RF15/RF16: resposta do usuário ('ok' ou 'need_help')."""
    return _lifecycle(store, session, incident_id, lambda: store.check_in(session.session_id, incident_id, body.response, _now()))


@app.post("/v1/incidents/{incident_id}/receipt")
def incident_receipt(incident_id: str, session: CaregiverDep, store: StoreDep) -> Incident:
    """RF17: confirmação técnica de recebimento do alerta."""
    return _lifecycle(store, session, incident_id, lambda: store.receipt(session.session_id, incident_id, _now()))


@app.post("/v1/incidents/{incident_id}/ack")
def incident_ack(incident_id: str, session: CaregiverDep, store: StoreDep) -> Incident:
    """RF18: reconhecimento pelo cuidador (não é atendimento)."""
    return _lifecycle(store, session, incident_id, lambda: store.acknowledge(session.session_id, incident_id, _now()))


@app.post("/v1/incidents/{incident_id}/resolve")
def incident_resolve(incident_id: str, body: ResolveIn, session: CaregiverDep, store: StoreDep) -> Incident:
    """RF19: resolução explícita com motivo de teste."""
    return _lifecycle(store, session, incident_id, lambda: store.resolve(session.session_id, incident_id, body.reason, _now()))


@app.get("/v1/incidents/{incident_id}/notifications")
def incident_notifications(incident_id: str, session: SessionDep, store: StoreDep) -> dict:
    """v1.2 (rc16): status dos avisos fora da tela do incidente (separado do ciclo do incidente).

    Só destinatários mascarados e motivo humano; nenhum segredo, token ou destinatário bruto.
    """
    if store.get_incident_data(session.session_id, incident_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "incidente não encontrado")
    notifier = getattr(store, "notifier", None)
    items = notifier.list_for_incident(session.session_id, incident_id) if notifier is not None else []
    return {"incident_id": incident_id, "notifications": items}


@app.get("/v1/incidents/{incident_id}/agents")
def incident_agents(incident_id: str, session: CaregiverDep, store: StoreDep) -> dict:
    """v1.2 (rc30): traces somente leitura dos agentes v2 ligados ao incidente (sessão + CAREGIVER)."""
    from .store import agent_traces_for_incident

    if store.get_incident_data(session.session_id, incident_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "incidente não encontrado")
    return {"incident_id": incident_id, "traces": agent_traces_for_incident(store.pool, session.session_id, incident_id)}


@app.get("/v1/incidents/{incident_id}/timeline")
def incident_timeline(incident_id: str, session: SessionDep, store: StoreDep) -> dict:
    s = store.get_incident(session.session_id, incident_id)
    if s is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "incidente não encontrado")
    return {
        "incident": s.incident.model_dump(mode="json"),
        "timeline": [TimelineEntry.model_validate(e).model_dump(mode="json") for e in s.timeline],
    }


_LLM_SERVICE: object | None = None
_LLM_SIGNATURE: tuple | None = None


def _llm_context_summary(
    session: Session, incident_id: str, summary: dict, created_at: str, store: Store | None = None
) -> dict:
    """RF38 (v1.2): resumo de contexto opcional via LLM, fora do caminho crítico.

    Flag FG_LLM_ENABLED desligada por padrão (sem rede, sem chave → fallback). A entrada é
    só de fatos estruturados com refs de evidência; a saída é validada pelo contrato
    contracts/v1.2/llm-summary.v1.json. Nunca altera incidente, alerta ou timeline.
    """
    global _LLM_SERVICE, _LLM_SIGNATURE
    from .llm.service import LlmSummaryService, load_config

    cfg = load_config()
    sig = (cfg.enabled, cfg.model, cfg.max_per_session, cfg.max_per_day, cfg.timeout_s, bool(cfg.api_key))
    if _LLM_SERVICE is None or _LLM_SIGNATURE != sig:
        counter = None
        if store is not None:
            from .db.counters import PgLlmCallCounter

            counter = PgLlmCallCounter(store.pool, cfg.max_per_session, cfg.max_per_day)
        _LLM_SERVICE = LlmSummaryService(cfg, counter=counter)
        _LLM_SIGNATURE = sig
    at = created_at
    facts = [
        {
            "fact_id": f"f{i}",
            "type": "SUMMARY",
            "at": at,
            "text": f["text"][:280],
            "refs": list(f["refs"]),
        }
        for i, f in enumerate(summary.get("facts", []))
        if f.get("refs")
    ]
    if not facts:
        return {
            "contract_version": "llm-summary-output-v1",
            "label": "gerado por IA",
            "kind": "OMITTED",
            "statements": [],
            "limits": ["Sem fatos estruturados com referência para resumo de IA."],
            "provider": "none",
        }
    return _LLM_SERVICE.summarize(
        session_id=session.session_id,
        incident_id=incident_id,
        facts=facts,
        limits=list(summary.get("limits", []))[:8],
    )


@app.get("/v1/incidents/{incident_id}/summary")
def incident_summary(
    incident_id: str,
    session: SessionDep,
    store: StoreDep,
    accept_language: str | None = Header(default=None),
) -> dict:
    """RF29/RF30: resumo DETERMINÍSTICO (não é IA), só com fatos da timeline e referências.

    Provedor externo desligado por padrão; qualquer falha/timeout/saída inválida cai no
    resumo determinístico (ou omitido). Nunca altera o incidente nem a timeline.
    Em v1.2, `ai` traz o resumo de contexto opcional (LLM) — a UI só mostra "gerado por IA"
    quando `ai.kind == "AI_GENERATED"`; fallback determinístico é destacado como tal.
    """
    s = store.get_incident(session.session_id, incident_id)
    if s is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "incidente não encontrado")
    # Idioma do texto vem do Accept-Language do cliente (en → inglês; padrão pt-BR,
    # idêntico à v1.1). O payload e o rótulo do contrato não mudam.
    from .summary import normalize_summary_lang

    lang = normalize_summary_lang(accept_language)
    out = produce_summary(s.incident, s.timeline, lang=lang).model_dump(mode="json")
    # v1.2: campo `ai` só aparece com FG_LLM_ENABLED=1; com a flag desligada a resposta é
    # idêntica à v1.1 (sem regressão P0).
    if os.environ.get("FG_LLM_ENABLED", "0").strip().lower() in {"1", "true", "on", "yes"}:
        out["ai"] = _llm_context_summary(session, incident_id, out, s.incident.created_at.isoformat(), store)
    return out


# --- v1.2 (flag FG_V12_AGENTS, padrão desligada): rotas isoladas dos agentes determinísticos ---
from .agents.router import build_router as _build_agents_router  # noqa: E402

app.include_router(_build_agents_router(), dependencies=[Depends(current_principal)])


# --- v1.2 gateway v2 (FG_V12_AGENTS, padrão desligada; 404 antes da autenticação) ---
from .gateway_v2 import build_v2_router as _build_v2_router  # noqa: E402

app.include_router(_build_v2_router())
