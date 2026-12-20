"""Persistência em PostgreSQL (PRD §8).

Mesma interface do slice G1, agora durável. Atomicidade por transação; locks
consultivos por evento (idempotência, RF20) e por fluxo da fonte (ordem e
sequência, RF21), para valer também com várias requisições concorrentes e
vários processos.
"""

from __future__ import annotations

import hashlib
import json
import logging
import os
import secrets
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta

from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool

from . import fusion
from .alerts import AlertsMixin
from .common import EVENTS_CHANNEL, _now  # reexportados para compatibilidade
from .fusion import FusionMixin
from .incidents import INCIDENT_RULE_VERSION, POLICY_VERSION, IncidentsMixin, StoredIncident  # noqa: F401 — compatibilidade
from .coverage import CoveragePolicy, LastHeartbeat, coverage_report
from .models import EvidenceIn, EvidenceRecord, HeartbeatIn, Incident, TimelineEntry
from .validation import VALIDATION_VERSION

DEFAULT_SESSION_TTL_HOURS = 24
MIN_SESSION_TTL_HOURS = 1
MAX_SESSION_TTL_HOURS = 720
SESSION_TTL = timedelta(hours=DEFAULT_SESSION_TTL_HOURS)  # padrão; create_session usa FG_SESSION_TTL_HOURS
CANDIDATE_KINDS = fusion.CANDIDATE_KINDS

logger = logging.getLogger(__name__)


def session_ttl_hours() -> int:
    """Validade da sessão demo: FG_SESSION_TTL_HOURS (padrão 24; 1..720).

    Valor inválido ou fora dos limites cai no padrão 24 h com aviso no log. Variável
    ausente ou vazia mantém o padrão silenciosamente (v1.1 inalterada).
    """
    raw = os.environ.get("FG_SESSION_TTL_HOURS")
    if raw is None or not raw.strip():
        return DEFAULT_SESSION_TTL_HOURS
    try:
        hours = int(raw.strip())
    except ValueError:
        logger.warning(
            "FG_SESSION_TTL_HOURS inválido (%r); usando padrão de %s h", raw, DEFAULT_SESSION_TTL_HOURS
        )
        return DEFAULT_SESSION_TTL_HOURS
    if not (MIN_SESSION_TTL_HOURS <= hours <= MAX_SESSION_TTL_HOURS):
        logger.warning(
            "FG_SESSION_TTL_HOURS fora dos limites (%r; %s..%s); usando padrão de %s h",
            raw,
            MIN_SESSION_TTL_HOURS,
            MAX_SESSION_TTL_HOURS,
            DEFAULT_SESSION_TTL_HOURS,
        )
        return DEFAULT_SESSION_TTL_HOURS
    return hours


def session_ttl() -> timedelta:
    return timedelta(hours=session_ttl_hours())


def _sha256(s: str) -> str:
    return hashlib.sha256(s.encode()).hexdigest()


@dataclass
class Session:
    session_id: str
    subject_ref: str
    token_hash: str
    created_at: datetime
    expires_at: datetime
    caregiver_token_hash: str | None = None


@dataclass
class StoredEvidence:
    payload_hash: str
    record: EvidenceRecord
    incident_id: str | None


class Conflict(Exception):
    """Mesmo (session_id, event_id) com conteúdo diferente, ou sequência reutilizada."""


class Store(AlertsMixin, IncidentsMixin, FusionMixin):
    def __init__(self, pool: ConnectionPool, policy: CoveragePolicy | None = None) -> None:
        self.pool = pool
        self.policy = policy or CoveragePolicy()
        # v1.2 (rc16): camada de avisos ao cuidador (None = desligada em testes unitários).
        self.notifier = None

    # --- sessões -----------------------------------------------------------
    def create_session(self) -> tuple[Session, str, str]:
        """Cria sessão efêmera com DUAS credenciais distintas: sujeito e cuidador (RF25)."""
        token = secrets.token_urlsafe(32)
        caregiver_token = secrets.token_urlsafe(32)
        now = _now()
        s = Session(
            session_id=f"session-{uuid.uuid4().hex[:16]}",
            subject_ref=f"subject-demo-{secrets.token_hex(4)}",
            token_hash=_sha256(token),
            created_at=now,
            expires_at=now + session_ttl(),
            caregiver_token_hash=_sha256(caregiver_token),
        )
        with self.pool.connection() as conn:
            conn.execute(
                "INSERT INTO sessions (session_id, subject_ref, token_hash, caregiver_token_hash, created_at, expires_at) "
                "VALUES (%s,%s,%s,%s,%s,%s)",
                (s.session_id, s.subject_ref, s.token_hash, s.caregiver_token_hash, s.created_at, s.expires_at),
            )
        return s, token, caregiver_token

    def principal_for_token(self, token: str) -> tuple[Session, str] | None:
        """Resolve o token efêmero para (sessão, papel): SUBJECT ou CAREGIVER."""
        h = _sha256(token)
        with self.pool.connection() as conn:
            row = (
                conn.cursor(row_factory=dict_row)
                .execute(
                    "SELECT session_id, subject_ref, token_hash, caregiver_token_hash, created_at, expires_at FROM sessions "
                    "WHERE (token_hash = %s OR caregiver_token_hash = %s) AND expires_at > now()",
                    (h, h),
                )
                .fetchone()
            )
        if not row:
            return None
        role = "SUBJECT" if row["token_hash"] == h else "CAREGIVER"
        return Session(**row), role

    def session_alive(self, session_id: str) -> bool:
        with self.pool.connection() as conn:
            return (
                conn.execute(
                    "SELECT 1 FROM sessions WHERE session_id = %s AND expires_at > now()", (session_id,)
                ).fetchone()
                is not None
            )

    # --- cobertura (RF11, RF12) --------------------------------------------
    def record_heartbeat(self, session_id: str, hb: HeartbeatIn, now: datetime) -> bool:
        """Guarda o heartbeat se for mais novo no mesmo stream (ou de um stream novo).
        Retorna False se foi ignorado (fora de ordem)."""
        with self.pool.connection() as conn, conn.transaction():
            cur = conn.execute(
                """
                INSERT INTO coverage AS c (session_id, modality, last_seen_at, client_sent_at, stream_id, sequence,
                                           active, quality_state, quality_reasons, input_mode, source_id)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                ON CONFLICT (session_id, modality) DO UPDATE SET
                    last_seen_at = EXCLUDED.last_seen_at, client_sent_at = EXCLUDED.client_sent_at,
                    stream_id = EXCLUDED.stream_id, sequence = EXCLUDED.sequence, active = EXCLUDED.active,
                    quality_state = EXCLUDED.quality_state, quality_reasons = EXCLUDED.quality_reasons,
                    input_mode = EXCLUDED.input_mode, source_id = EXCLUDED.source_id
                WHERE c.stream_id <> EXCLUDED.stream_id OR EXCLUDED.sequence > c.sequence
                """,
                (
                    session_id, hb.modality, now, hb.sent_at, hb.stream_id, hb.sequence, hb.active,
                    hb.quality.state, Jsonb(hb.quality.reasons), hb.input_mode, hb.source_id,
                ),
            )
            accepted = cur.rowcount == 1
            if accepted:
                conn.execute(
                    "SELECT pg_notify(%s, %s)",
                    (EVENTS_CHANNEL, json.dumps({"session_id": session_id, "type": "coverage"})),
                )
            return accepted

    def _last_heartbeats(self, conn, session_id: str) -> dict[str, LastHeartbeat]:
        rows = conn.cursor(row_factory=dict_row).execute(
            "SELECT * FROM coverage WHERE session_id = %s", (session_id,)
        ).fetchall()
        return {
            r["modality"]: LastHeartbeat(
                last_seen_at=r["last_seen_at"],
                active=r["active"],
                quality_state=r["quality_state"],
                quality_reasons=list(r["quality_reasons"]),
                input_mode=r["input_mode"],
                source_id=r["source_id"],
                clock_skew_s=round((r["last_seen_at"] - r["client_sent_at"]).total_seconds(), 3),
            )
            for r in rows
        }

    def coverage(self, session_id: str, now: datetime, policy: CoveragePolicy) -> dict:
        with self.pool.connection() as conn:
            return coverage_report(self._last_heartbeats(conn, session_id), now, policy)

    def delete_session(self, session_id: str) -> bool:
        """Encerra a sessão e apaga TUDO dela (evidências, incidentes, timeline) em cascata (RF24)."""
        with self.pool.connection() as conn:
            return conn.execute("DELETE FROM sessions WHERE session_id = %s", (session_id,)).rowcount == 1

    def purge_expired(self) -> int:
        """Apaga sessões expiradas e todos os seus dados (PRD §10: limpeza periódica)."""
        with self.pool.connection() as conn:
            return conn.execute("DELETE FROM sessions WHERE expires_at <= now()").rowcount

    # --- evidências --------------------------------------------------------
    def ingest_evidence(self, ev: EvidenceIn) -> tuple[StoredEvidence, bool]:
        """Retorna (registro, criado_agora). Levanta Conflict se o id já existe com outro conteúdo
        ou se a sequência do fluxo já foi usada por outro evento."""
        payload_hash = _sha256(json.dumps(ev.model_dump(mode="json"), sort_keys=True))
        with self.pool.connection() as conn, conn.transaction():
            cur = conn.cursor(row_factory=dict_row)
            # Ordem fixa dos locks (evento → fluxo) evita deadlock.
            cur.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 1))", (f"evt|{ev.session_id}|{ev.event_id}",))
            cur.execute(
                "SELECT pg_advisory_xact_lock(hashtextextended(%s, 2))",
                (f"stream|{ev.session_id}|{ev.source}|{ev.source_id}",),
            )
            existing = cur.execute(
                "SELECT payload_hash, record, incident_id FROM evidence WHERE session_id = %s AND event_id = %s",
                (ev.session_id, ev.event_id),
            ).fetchone()
            if existing:
                if existing["payload_hash"] != payload_hash:
                    raise Conflict(ev.event_id)
                return (
                    StoredEvidence(
                        payload_hash=payload_hash,
                        record=EvidenceRecord.model_validate(existing["record"]),
                        incident_id=existing["incident_id"],
                    ),
                    False,
                )

            stream = (ev.session_id, ev.source, ev.source_id)
            if cur.execute(
                "SELECT 1 FROM evidence WHERE session_id=%s AND source=%s AND source_id=%s AND sequence=%s",
                (*stream, ev.sequence),
            ).fetchone():
                raise Conflict(f"sequence_reused:{ev.sequence}")
            max_seq = cur.execute(
                "SELECT coalesce(max(sequence), -1) AS m FROM evidence WHERE session_id=%s AND source=%s AND source_id=%s",
                stream,
            ).fetchone()["m"]

            now = _now()
            record = EvidenceRecord(
                **ev.model_dump(),
                received_at=now,
                delay_s=round((now - ev.observed_at).total_seconds(), 3),
                ordering="in_order" if ev.sequence > max_seq else "out_of_order",
                validation_version=VALIDATION_VERSION,
            )
            incident_id = None
            if record.source in ("VISION", "IMU"):
                assessment = self._assess_fusion(cur, record)
                if assessment.action in ("fuse", "diverge") and assessment.incident_id:
                    incident_id = assessment.incident_id
                    self._attach_fusion(cur, incident_id, record, assessment, now)
                elif record.kind in CANDIDATE_KINDS and record.quality.state == "VALID":
                    snapshot = coverage_report(self._last_heartbeats(conn, ev.session_id), now, self.policy)
                    incident_id = self._create_candidate(cur, record, now, snapshot)
            cur.execute(
                "INSERT INTO evidence (session_id, event_id, payload_hash, source, source_id, sequence, received_at, record, incident_id) "
                "VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                (
                    ev.session_id,
                    ev.event_id,
                    payload_hash,
                    ev.source,
                    ev.source_id,
                    ev.sequence,
                    now,
                    Jsonb(record.model_dump(mode="json")),
                    incident_id,
                ),
            )
            return StoredEvidence(payload_hash=payload_hash, record=record, incident_id=incident_id), True

    # --- fusão tardia (RF08–RF10) -------------------------------------------
    # --- ciclo de vida do incidente (RF13–RF19) ----------------------------
    # --- incidentes --------------------------------------------------------


def agent_traces_for_session(pool: ConnectionPool, session_id: str, limit: int = 500) -> list[dict]:
    """rc30: leitura somente leitura dos traces persistidos dos agentes v2 (escopo de sessão)."""
    from psycopg.rows import dict_row

    with pool.connection() as conn:
        rows = conn.cursor(row_factory=dict_row).execute(
            "SELECT trace_id, event_id, at, agent, rule_version, decision, reasons, data "
            "FROM v2_agent_traces WHERE session_id=%s ORDER BY trace_id LIMIT %s",
            (session_id, limit),
        ).fetchall()
    out = []
    for r in rows:
        out.append(
            {
                "event_id": r["event_id"],
                "at": r["at"].isoformat(),
                "agent": r["agent"],
                "rule_version": r["rule_version"],
                "decision": r["decision"],
                "reasons": r["reasons"],
                "data": r["data"],
            }
        )
    return out


def agent_traces_for_incident(pool: ConnectionPool, session_id: str, incident_id: str) -> list[dict]:
    """rc30: traces dos eventos v2 ligados a um incidente da própria sessão (somente leitura)."""
    from psycopg.rows import dict_row

    with pool.connection() as conn:
        rows = conn.cursor(row_factory=dict_row).execute(
            "SELECT t.event_id, t.at, t.agent, t.rule_version, t.decision, t.reasons, t.data "
            "FROM v2_agent_traces t JOIN v2_evidence e "
            "ON e.session_id = t.session_id AND e.event_id = t.event_id "
            "WHERE t.session_id=%s AND e.incident_id=%s ORDER BY t.trace_id",
            (session_id, incident_id),
        ).fetchall()
    return [
        {
            "event_id": r["event_id"],
            "at": r["at"].isoformat(),
            "agent": r["agent"],
            "rule_version": r["rule_version"],
            "decision": r["decision"],
            "reasons": r["reasons"],
            "data": r["data"],
        }
        for r in rows
    ]
