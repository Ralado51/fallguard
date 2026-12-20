"""Gateway v2 (v1.2): envelope v2 → PostgreSQL → agentes → SSE → cobertura adaptativa.

Tudo atrás de `FG_V12_AGENTS` (padrão desligado): com a flag desligada as rotas respondem
404 **antes** da autenticação (decisão documentada em docs/V12_PLAN.md e LIMITATIONS: não
revela dados; apenas indica que a capacidade v1.2 está desligada). Com a flag ligada:
401 sem token, 403 papel errado, 409 conflito de idempotência, 422 contrato inválido.

Idempotência: (session_id, event_id) em `v2_evidence`; mesmo payload → 200 duplicate; payload
diferente → 409. Estado dos agentes persistido em `v2_agent_state` e traces em
`v2_agent_traces`. Publicação SSE via pg_notify (`v2_evidence`, `v2_coverage`).
"""

from __future__ import annotations

import hashlib
import json
from datetime import UTC, datetime
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from .agents import (
    COVERAGE_V2_RULES_VERSION,
    AgentPipeline,
    CoveragePolicyV2,
    SensorDeclaration,
    SensorHeartbeat,
    adaptive_coverage,
    agents_enabled,
    assess_fusion_v2,
    parse_envelope_v2,
)
from .agents.envelope import EnvelopeV2, SensorCapability
from .common import EVENTS_CHANNEL
from .mobility import mobility_enabled
from .mobility import rules as mobility_rules
from .models import EvidenceIn, TimelineEntry, V2TimelineEvidence
from .store import Conflict, Session, Store

_bearer = HTTPBearer(auto_error=False)
V1_KINDS = frozenset(
    {"POSSIBLE_POSTURE_TRANSITION", "POSSIBLE_IMPACT_TRANSITION", "NO_IMPACT_OBSERVED", "POSSIBLE_IMPACT"}
)
MAX_MOBILITY_SAMPLES = 1200
MIN_MOBILITY_SAMPLES = 10
MAX_TREND_WINDOWS = 20
GAIT_SCALAR_KEYS = (
    "steps_candidate",
    "cadence_spm",
    "regularity_band",
    "oscillation_index",
    "window_s",
    "candidate",
)
MOBILITY_TREND_NOTE = "candidato/experimental; sem rótulo clínico; não é diagnóstico"


class HeartbeatSensor(BaseModel):
    """Sensor do heartbeat v2 (sem `note`: contrato congelado não permite campo extra)."""

    model_config = ConfigDict(extra="forbid")

    sensor: Literal["ACCEL", "GYRO", "BARO", "CAMERA", "POSE"]
    available: bool
    sampling_effective_hz: float | None = Field(default=None, gt=0, le=1000)


class HeartbeatQuality(BaseModel):
    model_config = ConfigDict(extra="forbid")

    state: Literal["VALID", "DEGRADED", "INVALID"]
    reasons: list[str] = Field(default_factory=list, max_length=16)


class HeartbeatV2(BaseModel):
    """Heartbeat v2 (contracts/v1.2/heartbeat.v2.json). `received_at` é do servidor."""

    model_config = ConfigDict(extra="forbid")

    schema_version: Literal["2.0"]
    session_id: str = Field(pattern=r"^[A-Za-z0-9._:\-]{1,80}$")
    device_id: str = Field(min_length=1, max_length=80)
    device_kind: Literal["PHONE_ANDROID", "WEAR_OS", "ESP32_C3_MPU6050", "WEBCAM", "REPLAY_FIXTURE"]
    body_position: Literal["WRIST", "TRUNK", "CHEST", "WAIST", "POCKET", "HAND", "FULL_BODY", "UNKNOWN"]
    sensors: list[HeartbeatSensor] = Field(min_length=1, max_length=8)
    clock_state: Literal["SYNCED", "UNSYNCED", "UNKNOWN"]
    sent_at: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$")
    sequence: int = Field(ge=0)
    active: bool
    quality: HeartbeatQuality


class MobilityRequest(BaseModel):
    """Janela IMU para análise de mobilidade (FG_V12_MOBILITY). Sem dados pessoais."""

    model_config = ConfigDict(extra="forbid")

    session_id: str = Field(pattern=r"^[A-Za-z0-9._:\-]{1,80}$")
    device_id: str = Field(min_length=1, max_length=80)
    device_kind: Literal["PHONE_ANDROID", "WEAR_OS", "ESP32_C3_MPU6050", "WEBCAM", "REPLAY_FIXTURE"]
    body_position: Literal["WRIST", "TRUNK", "CHEST", "WAIST", "POCKET", "HAND", "FULL_BODY", "UNKNOWN"]
    input_mode: Literal["LIVE", "REPLAY", "SYNTHETIC"]
    source_id: str = Field(default="mobility-analyze", min_length=1, max_length=128)
    provenance: dict[str, Any]
    capabilities: list[SensorCapability] = Field(min_length=1)
    clock_state: Literal["SYNCED", "UNSYNCED", "UNKNOWN"] = "UNKNOWN"
    samples: list[dict[str, Any]] = Field(min_length=MIN_MOBILITY_SAMPLES, max_length=MAX_MOBILITY_SAMPLES)
    refs: list[str] = Field(min_length=1, max_length=16)
    observed_at: str | None = None


def _now() -> datetime:
    return datetime.now(UTC)


def _sha256(obj: Any) -> str:
    return hashlib.sha256(json.dumps(obj, sort_keys=True, default=str).encode()).hexdigest()


def _store(request: Request) -> Store:
    return request.app.state.store


def _v2_auth(
    request: Request,
    creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
) -> tuple[Session, str]:
    # 404 ANTES de 401: flag desligada não expõe a rota v1.2 nem exige credencial.
    if not agents_enabled():
        raise HTTPException(status.HTTP_404_NOT_FOUND, "v1.2 desligada (FG_V12_AGENTS=0)")
    if creds is None or creds.scheme.lower() != "bearer":
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "credencial de sessão ausente")
    resolved = _store(request).principal_for_token(creds.credentials)
    if resolved is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "sessão inválida ou expirada")
    return resolved


def _v2_mobility_auth(
    request: Request,
    creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
) -> tuple[Session, str]:
    if not mobility_enabled() or not agents_enabled():
        raise HTTPException(status.HTTP_404_NOT_FOUND, "mobilidade v1.2 desligada (FG_V12_MOBILITY/FG_V12_AGENTS)")
    if creds is None or creds.scheme.lower() != "bearer":
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "credencial de sessão ausente")
    resolved = _store(request).principal_for_token(creds.credentials)
    if resolved is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "sessão inválida ou expirada")
    return resolved


def _require_role(principal: tuple[Session, str], *roles: str) -> Session:
    session, role = principal
    if role not in roles:
        raise HTTPException(status.HTTP_403_FORBIDDEN, f"papel {role} não autorizado (requer {'/'.join(roles)})")
    return session


def _notify(conn, payload: dict[str, Any]) -> None:
    conn.execute("SELECT pg_notify(%s, %s)", (EVENTS_CHANNEL, json.dumps(payload, default=str)))


def _upsert_heartbeat(
    conn,
    *,
    session_id: str,
    device_id: str,
    device_kind: str,
    body_position: str,
    sensor: str,
    available: bool,
    last_seen_at: datetime,
    active: bool,
    quality_state: str,
    sampling_effective_hz: float | None,
) -> None:
    conn.execute(
        """
        INSERT INTO v2_heartbeats (session_id, device_id, sensor, body_position, device_kind, available,
                                   last_seen_at, active, quality_state, sampling_effective_hz)
        VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
        ON CONFLICT (session_id, device_id, sensor, body_position) DO UPDATE SET
            device_kind = EXCLUDED.device_kind,
            available = EXCLUDED.available,
            last_seen_at = GREATEST(v2_heartbeats.last_seen_at, EXCLUDED.last_seen_at),
            active = EXCLUDED.active,
            quality_state = EXCLUDED.quality_state,
            sampling_effective_hz = EXCLUDED.sampling_effective_hz
        """,
        (
            session_id,
            device_id,
            sensor,
            body_position,
            device_kind,
            available,
            last_seen_at,
            active,
            quality_state,
            sampling_effective_hz,
        ),
    )


def _v1_incident(store: Store, session: Session, env: EnvelopeV2, now: datetime) -> str | None:
    """Tenta a ingestão v1 (incidente + fusão v1 + SSE incident) para kinds v1 compatíveis.
    O envelope v2 já foi validado pelo contrato v2; as regras semânticas v1 (mídia/manifesto)
    são específicas do contrato v1 e não se aplicam aqui. Falha de validação/conflito não
    impede a persistência v2 (a evidência fica registrada e os agentes processam)."""
    if env.kind not in V1_KINDS or env.source not in ("VISION", "IMU"):
        return None
    try:
        observed = datetime.fromisoformat(env.observed_at.replace("Z", "+00:00"))
        ev = EvidenceIn(
            schema_version="1.0",
            event_id=env.event_id,
            session_id=env.session_id,
            subject_ref=env.subject_ref,
            source=env.source,
            input_mode=env.input_mode,
            source_id=env.source_id,
            observed_at=observed,
            sequence=env.sequence,
            quality=env.quality.model_dump(),
            kind=env.kind,
            features=env.features,
            detector_version=env.detector_version,
            provenance_ref=env.provenance.ref,
        )
    except ValidationError:
        return None
    try:
        stored, _created = store.ingest_evidence(ev)
    except Conflict:
        return None
    return stored.incident_id


def ingest_v2_envelope(
    store: Store,
    session: Session,
    env: EnvelopeV2,
    now: datetime | None = None,
) -> tuple[dict[str, Any], int]:
    """Ingestão v2 completa (usada pela rota e pela análise de mobilidade)."""
    now = now or _now()
    payload = env.model_dump(mode="json")
    payload_hash = _sha256(payload)
    with store.pool.connection() as conn, conn.transaction():
        cur = conn.cursor(row_factory=dict_row)
        cur.execute(
            "SELECT pg_advisory_xact_lock(hashtextextended(%s, 3))",
            (f"v2evt|{env.session_id}|{env.event_id}",),
        )
        cur.execute(
            "SELECT pg_advisory_xact_lock(hashtextextended(%s, 4))",
            (f"v2state|{env.session_id}",),
        )
        existing = cur.execute(
            "SELECT payload_hash, received_at, incident_id FROM v2_evidence WHERE session_id=%s AND event_id=%s",
            (env.session_id, env.event_id),
        ).fetchone()
        if existing:
            if existing["payload_hash"] != payload_hash:
                raise HTTPException(status.HTTP_409_CONFLICT, "event_id já usado com conteúdo diferente")
            traces = cur.execute(
                "SELECT agent, rule_version, decision, reasons, data FROM v2_agent_traces "
                "WHERE session_id=%s AND event_id=%s ORDER BY trace_id",
                (env.session_id, env.event_id),
            ).fetchall()
            return (
                {
                    "status": "duplicate",
                    "duplicate": True,
                    "event_id": env.event_id,
                    "received_at": existing["received_at"].isoformat(),
                    "incident_id": existing["incident_id"],
                    "traces": [dict(t) for t in traces],
                },
                200,
            )

        state_row = cur.execute(
            "SELECT state FROM v2_agent_state WHERE session_id=%s", (env.session_id,)
        ).fetchone()
        pipeline = AgentPipeline()
        pipeline.import_state(env.session_id, state_row["state"] if state_row else None)
        inc_rows = cur.execute(
            "SELECT incident_id, status FROM incidents WHERE session_id=%s", (env.session_id,)
        ).fetchall()
        open_incidents = {r["incident_id"]: {"status": r["status"]} for r in inc_rows}
        # Fusão v2 primeiro: pulso+tronco não devem criar um segundo incidente na via v1.
        pre = assess_fusion_v2(env, pipeline.evidence_for(env.session_id), open_incidents)
        if pre.action in ("fuse", "diverge") and pre.incident_id:
            incident_id: str | None = pre.incident_id
        else:
            incident_id = _v1_incident(store, session, env, now)
        result = pipeline.process(payload, now=now, incident_id=incident_id, open_incidents=open_incidents)
        state = pipeline.export_state(env.session_id)

        cur.execute(
            "INSERT INTO v2_evidence (session_id, event_id, subject_ref, device_id, device_kind, body_position, "
            "kind, input_mode, payload_hash, received_at, record, incident_id) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",
            (
                env.session_id,
                env.event_id,
                env.subject_ref,
                env.device_id,
                env.device_kind,
                env.body_position,
                env.kind,
                env.input_mode,
                payload_hash,
                now,
                Jsonb(payload),
                incident_id,
            ),
        )
        if incident_id is not None:
            # v1.2: evento v2 entra na timeline do incidente (append-only; tipo próprio).
            tl = TimelineEntry(
                at=now,
                type="V2_EVIDENCE",
                actor_type="SYSTEM",
                v2_evidence=V2TimelineEvidence(
                    event_id=env.event_id,
                    device_id=env.device_id,
                    device_kind=env.device_kind,
                    body_position=env.body_position,
                    kind=env.kind,
                    input_mode=env.input_mode,
                    source=env.source,
                    source_id=env.source_id,
                    provenance_mode=env.provenance.mode,
                    provenance_ref=env.provenance.ref,
                    quality_state=env.quality.state,
                ),
            )
            cur.execute(
                "INSERT INTO incident_timeline (incident_id, at, entry) VALUES (%s,%s,%s)",
                (incident_id, now, Jsonb(tl.model_dump(mode="json"))),
            )
        if pre.action in ("fuse", "diverge") and pre.incident_id:
            # Evidência nova (o caminho de duplicata retorna antes): registra a regra de
            # fusão v2 na timeline append-only do incidente, como a fusão v1 já faz.
            fusion_tl = TimelineEntry(
                at=now,
                type="FUSION",
                actor_type="SYSTEM",
                rule_version=pre.rule_version,
                reasons=list(pre.reasons),
            )
            cur.execute(
                "INSERT INTO incident_timeline (incident_id, at, entry) VALUES (%s,%s,%s)",
                (pre.incident_id, now, Jsonb(fusion_tl.model_dump(mode="json"))),
            )
        for t in result.traces:
            cur.execute(
                "INSERT INTO v2_agent_traces (session_id, event_id, at, agent, rule_version, decision, reasons, data) "
                "VALUES (%s,%s,%s,%s,%s,%s,%s,%s)",
                (env.session_id, env.event_id, now, t.agent, t.rule_version, t.decision, Jsonb(list(t.reasons)), Jsonb(t.data)),
            )
        cur.execute(
            "INSERT INTO v2_agent_state (session_id, state, updated_at) VALUES (%s,%s,%s) "
            "ON CONFLICT (session_id) DO UPDATE SET state = EXCLUDED.state, updated_at = EXCLUDED.updated_at",
            (env.session_id, Jsonb(state), now),
        )
        for cap in env.capabilities:
            _upsert_heartbeat(
                conn,
                session_id=env.session_id,
                device_id=env.device_id,
                device_kind=env.device_kind,
                body_position=env.body_position,
                sensor=cap.sensor,
                available=cap.available,
                last_seen_at=now,
                active=True,
                quality_state=env.quality.state,
                sampling_effective_hz=cap.sampling_effective_hz,
            )
        _notify(
            conn,
            {
                "session_id": env.session_id,
                "type": "v2_evidence",
                "event_id": env.event_id,
                "kind": env.kind,
                "device_id": env.device_id,
                "device_kind": env.device_kind,
                "body_position": env.body_position,
                "input_mode": env.input_mode,
                "source": env.source,
                "source_id": env.source_id,
                "incident_id": incident_id,
            },
        )
        _notify(conn, {"session_id": env.session_id, "type": "v2_coverage"})
    return (
        {
            "status": "accepted",
            "duplicate": False,
            "event_id": env.event_id,
            "received_at": now.isoformat(),
            "incident_id": incident_id,
            "fusion": result.fusion.as_dict() if result.fusion else None,
            "coverage": result.coverage,
            "traces": [t.as_dict() for t in result.traces],
        },
        201,
    )


def coverage_v2(store: Store, session_id: str, now: datetime | None = None) -> dict[str, Any]:
    """Cobertura adaptativa persistida (v2_heartbeats) por dispositivo+sensor+posição."""
    now = now or _now()
    with store.pool.connection() as conn:
        rows = conn.cursor(row_factory=dict_row).execute(
            "SELECT * FROM v2_heartbeats WHERE session_id=%s ORDER BY device_id, sensor, body_position",
            (session_id,),
        ).fetchall()
    declarations = [
        SensorDeclaration(r["device_id"], r["device_kind"], r["body_position"], r["sensor"], r["available"])
        for r in rows
    ]
    heartbeats = {
        (r["device_id"], r["sensor"], r["body_position"]): SensorHeartbeat(
            last_seen_at=r["last_seen_at"], active=r["active"], quality_state=r["quality_state"]
        )
        for r in rows
        if r["available"]
    }
    report = adaptive_coverage(declarations, heartbeats, now, CoveragePolicyV2())
    return {
        "evaluated_at": now.isoformat(),
        "aggregate": report["aggregate"],
        "coverage": report["coverage"],
        "rule_version": COVERAGE_V2_RULES_VERSION,
    }


def mobility_trends_v2(
    store: Store,
    session: Session,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Últimas janelas GAIT_WINDOW_SUMMARY da sessão + tendência candidata mínima.

    Escopo de sessão (resolvida pelo token), nunca entre sujeitos/sessões. Baseline =
    média das janelas anteriores do mesmo sujeito nesta sessão; tendência = regra
    ``mobility_trend`` (métrica padrão cadence_spm) da janela mais recente contra essa
    baseline. Com menos de 2 janelas, baseline/trend são null (nada é inventado).
    """
    now = now or _now()
    with store.pool.connection() as conn:
        rows = conn.cursor(row_factory=dict_row).execute(
            "SELECT event_id, subject_ref, device_id, device_kind, body_position, input_mode, "
            "received_at, record FROM v2_evidence "
            "WHERE session_id=%s AND kind='GAIT_WINDOW_SUMMARY' "
            "ORDER BY received_at DESC, event_id DESC LIMIT %s",
            (session.session_id, MAX_TREND_WINDOWS),
        ).fetchall()
    rows = list(reversed(rows))  # ordem cronológica (mais antiga → mais recente)
    windows: list[dict[str, Any]] = []
    records: list[dict[str, Any]] = []
    for r in rows:
        record = r["record"] if isinstance(r["record"], dict) else {}
        raw_features = record.get("features") if isinstance(record.get("features"), dict) else {}
        features = {k: raw_features[k] for k in GAIT_SCALAR_KEYS if k in raw_features}
        windows.append(
            {
                "event_id": r["event_id"],
                "observed_at": record.get("observed_at"),
                "received_at": r["received_at"].isoformat(),
                "device_id": r["device_id"],
                "device_kind": r["device_kind"],
                "body_position": r["body_position"],
                "input_mode": r["input_mode"],
                "features": features,
            }
        )
        records.append(
            {
                "subject_ref": r["subject_ref"],
                "session_id": session.session_id,
                "features": features,
            }
        )

    baseline = None
    trend = None
    if len(records) >= 2:
        baseline = mobility_rules.baseline_for_subject(
            records[:-1], session.subject_ref, session_id=session.session_id
        )
        trend = mobility_rules.mobility_trend(
            baseline, records[-1]["features"], subject_ref=session.subject_ref, metric="cadence_spm"
        )
    return {
        "session_id": session.session_id,
        "subject_ref": session.subject_ref,
        "generated_at": now.isoformat(),
        "rule_version": mobility_rules.RULE_VERSION,
        "note": MOBILITY_TREND_NOTE,
        "window_limit": MAX_TREND_WINDOWS,
        "windows": windows,
        "baseline": baseline,
        "trend": trend,
    }


def build_v2_router() -> APIRouter:
    router = APIRouter(prefix="/v1/v2", tags=["v1.2"])

    @router.post("/evidence")
    def post_evidence(
        request: Request,
        body: dict[str, Any],
        principal: tuple[Session, str] = Depends(_v2_auth),
    ) -> dict[str, Any]:
        session = _require_role(principal, "SUBJECT")
        try:
            env = parse_envelope_v2(body)
        except ValidationError as exc:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT,
                {"code": "envelope_v2_invalid", "errors": exc.errors(include_url=False, include_context=False)},
            ) from None
        if env.session_id != session.session_id:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "evidência de outra sessão")
        if env.subject_ref != session.subject_ref:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "subject_ref não pertence a esta sessão")
        payload, code = ingest_v2_envelope(_store(request), session, env)
        return JSONResponse(payload, status_code=code)

    @router.post("/coverage/heartbeat")
    def post_heartbeat(
        request: Request,
        body: dict[str, Any],
        principal: tuple[Session, str] = Depends(_v2_auth),
    ) -> dict[str, Any]:
        session = _require_role(principal, "SUBJECT")
        try:
            hb = HeartbeatV2.model_validate(body)
        except ValidationError as exc:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT,
                {"code": "heartbeat_v2_invalid", "errors": exc.errors(include_url=False, include_context=False)},
            ) from None
        if hb.session_id != session.session_id:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "heartbeat de outra sessão")
        q = hb.quality
        if q.state == "VALID" and q.reasons:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "quality VALID com motivos")
        if q.state != "VALID" and not q.reasons:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "quality não VALID sem motivos")
        now = _now()
        store = _store(request)
        with store.pool.connection() as conn, conn.transaction():
            for s in hb.sensors:
                _upsert_heartbeat(
                    conn,
                    session_id=hb.session_id,
                    device_id=hb.device_id,
                    device_kind=hb.device_kind,
                    body_position=hb.body_position,
                    sensor=s.sensor,
                    available=s.available,
                    last_seen_at=now,
                    active=hb.active,
                    quality_state=q.state,
                    sampling_effective_hz=s.sampling_effective_hz,
                )
            _notify(conn, {"session_id": hb.session_id, "type": "v2_coverage"})
        return {"accepted": True, "received_at": now.isoformat()}

    @router.get("/coverage")
    def get_coverage(
        request: Request,
        principal: tuple[Session, str] = Depends(_v2_auth),
    ) -> dict[str, Any]:
        session, _role = principal
        return coverage_v2(_store(request), session.session_id)

    @router.post("/mobility/analyze")
    def post_mobility_analyze(
        request: Request,
        body: dict[str, Any],
        principal: tuple[Session, str] = Depends(_v2_mobility_auth),
    ) -> dict[str, Any]:
        session = _require_role(principal, "SUBJECT")
        try:
            req = MobilityRequest.model_validate(body)
        except ValidationError as exc:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT,
                {"code": "mobility_request_invalid", "errors": exc.errors(include_url=False, include_context=False)},
            ) from None
        if req.session_id != session.session_id:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "janela de outra sessão")
        now = _now()
        observed_at = req.observed_at or now.isoformat().replace("+00:00", "Z")
        events: list[dict[str, Any]] = []
        try:
            _build_mobility_events(req, session, observed_at, events)
        except (ValueError, ValidationError) as exc:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT,
                {"code": "mobility_request_invalid", "detail": str(exc)[:200]},
            ) from None
        # event_id determinístico por conteúdo (idempotência em retry da mesma janela)
        for ev in events:
            ev["event_id"] = "mob-" + _sha256(ev)[:20]
        store = _store(request)
        results = []
        for ev in events:
            parsed = parse_envelope_v2(ev)
            payload, code = ingest_v2_envelope(store, session, parsed, now=now)
            results.append({"http_status": code, **payload})
        return {
            "rule_version": "mobility-rules-v1",
            "note": "eventos candidatos/experimentais; sem rótulo clínico",
            "events": results,
        }

    @router.get("/mobility/trends")
    def get_mobility_trends(
        request: Request,
        principal: tuple[Session, str] = Depends(_v2_mobility_auth),
    ) -> dict[str, Any]:
        # Escopo de sessão (como GET /v1/v2/coverage): nunca aceita session_id de fora do token.
        session, _role = principal
        return mobility_trends_v2(_store(request), session)

    @router.get("/agents/traces")
    def get_agent_traces(
        request: Request,
        principal: tuple[Session, str] = Depends(_v2_auth),
    ) -> dict[str, Any]:
        """rc30: traces persistidos dos agentes v2 da sessão (somente leitura, papel CAREGIVER)."""
        from .store import agent_traces_for_session

        session, role = principal
        if role != "CAREGIVER":
            raise HTTPException(status.HTTP_403_FORBIDDEN, "papel SUBJECT não autorizado nesta operação")
        return {"session_id": session.session_id, "traces": agent_traces_for_session(_store(request).pool, session.session_id)}

    return router


def _build_mobility_events(
    req: MobilityRequest, session: Session, observed_at: str, events: list[dict[str, Any]]
) -> None:
    common = dict(
        session_id=req.session_id,
        subject_ref=session.subject_ref,
        device_id=req.device_id,
        device_kind=req.device_kind,
        body_position=req.body_position,
        input_mode=req.input_mode,
        source_id=req.source_id,
        provenance=req.provenance,
        capabilities=[c.model_dump() for c in req.capabilities],
        clock_state=req.clock_state,
        sampling_effective_hz=None,
    )
    if mobility_rules.analyze_gait(req.samples)["steps_candidate"] >= 1:
        events.append(
            mobility_rules.gait_summary_event(req.samples, req.refs, observed_at=observed_at, sequence=0, **common)
        )
    stumble = mobility_rules.stumble_candidate_event(req.samples, req.refs, observed_at=observed_at, sequence=1, **common)
    if stumble:
        events.append(stumble)
    stairs = mobility_rules.stair_candidate_event(req.samples, req.refs, observed_at=observed_at, sequence=2, **common)
    if stairs:
        events.append(stairs)
    windows = [
        {
            "samples": req.samples,
            "session_id": req.session_id,
            "device_id": req.device_id,
            "subject_ref": session.subject_ref,
            "refs": req.refs,
            "observed_at": observed_at,
            "stream_id": req.device_id,
        }
    ]
    events.extend(mobility_rules.activity_segment_events(windows, observed_at=observed_at, sequence=3, **common))
