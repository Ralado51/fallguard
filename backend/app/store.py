"""Armazenamento EM MEMÓRIA do slice G1 (perde tudo ao reiniciar).

PostgreSQL (PRD §8) fica para depois; ver docs/LIMITATIONS.md. As operações
são serializadas por um lock: idempotência e criação de incidente são atômicas.
"""

from __future__ import annotations

import hashlib
import json
import secrets
import threading
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta

from .models import EvidenceIn, EvidenceRecord, Incident, TimelineEntry
from .validation import VALIDATION_VERSION

SESSION_TTL = timedelta(hours=24)  # limpeza proposta em até 24 h (PRD §10)
INCIDENT_RULE_VERSION = "incident-rules-v1"
POLICY_VERSION = "policy-demo-v1"
CANDIDATE_KINDS = {"POSSIBLE_POSTURE_TRANSITION"}


def _now() -> datetime:
    return datetime.now(UTC)


def _sha256(s: str) -> str:
    return hashlib.sha256(s.encode()).hexdigest()


@dataclass
class Session:
    session_id: str
    subject_ref: str
    token_hash: str
    created_at: datetime
    expires_at: datetime


@dataclass
class StoredEvidence:
    payload_hash: str
    record: EvidenceRecord
    incident_id: str | None


@dataclass
class StoredIncident:
    incident: Incident
    timeline: list[TimelineEntry] = field(default_factory=list)


class Conflict(Exception):
    """Mesmo (session_id, event_id) com conteúdo diferente, ou sequência reutilizada."""


class Store:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.sessions: dict[str, Session] = {}
        self._by_token: dict[str, str] = {}
        self.evidence: dict[tuple[str, str], StoredEvidence] = {}
        self.incidents: dict[str, StoredIncident] = {}
        # Fluxo (sessão, fonte, source_id) → sequências vistas e a maior.
        self._streams: dict[tuple[str, str, str], tuple[int, set[int]]] = {}

    # --- sessões -----------------------------------------------------------
    def create_session(self) -> tuple[Session, str]:
        token = secrets.token_urlsafe(32)
        now = _now()
        s = Session(
            session_id=f"session-{uuid.uuid4().hex[:16]}",
            subject_ref=f"subject-demo-{secrets.token_hex(3)}",
            token_hash=_sha256(token),
            created_at=now,
            expires_at=now + SESSION_TTL,
        )
        with self._lock:
            self.sessions[s.session_id] = s
            self._by_token[s.token_hash] = s.session_id
        return s, token

    def session_for_token(self, token: str) -> Session | None:
        with self._lock:
            sid = self._by_token.get(_sha256(token))
            s = self.sessions.get(sid) if sid else None
        if s is None or s.expires_at <= _now():
            return None
        return s

    # --- evidências --------------------------------------------------------
    def ingest_evidence(self, ev: EvidenceIn) -> tuple[StoredEvidence, bool]:
        """Retorna (registro, criado_agora). Levanta Conflict se o id já existe com outro conteúdo."""
        payload_hash = _sha256(json.dumps(ev.model_dump(mode="json"), sort_keys=True))
        key = (ev.session_id, ev.event_id)
        with self._lock:
            existing = self.evidence.get(key)
            if existing is not None:
                if existing.payload_hash != payload_hash:
                    raise Conflict(ev.event_id)
                return existing, False

            stream = (ev.session_id, ev.source, ev.source_id)
            max_seq, seen = self._streams.get(stream, (-1, set()))
            if ev.sequence in seen:
                raise Conflict(f"sequence_reused:{ev.sequence}")
            ordering = "in_order" if ev.sequence > max_seq else "out_of_order"

            now = _now()
            record = EvidenceRecord(
                **ev.model_dump(),
                received_at=now,
                delay_s=round((now - ev.observed_at).total_seconds(), 3),
                ordering=ordering,
                validation_version=VALIDATION_VERSION,
            )
            self._streams[stream] = (max(max_seq, ev.sequence), seen | {ev.sequence})
            incident_id = None
            if ev.kind in CANDIDATE_KINDS and ev.quality.state == "VALID":
                incident_id = self._create_candidate(record, now)
            stored = StoredEvidence(payload_hash=payload_hash, record=record, incident_id=incident_id)
            self.evidence[key] = stored
            return stored, True

    def _create_candidate(self, record: EvidenceRecord, now: datetime) -> str:
        incident_id = f"inc-{uuid.uuid4().hex[:16]}"
        reasons = [f"{record.source.lower()}:{record.kind}", f"input:{record.input_mode}"]
        if record.provenance_ref == "unverified-local-file":
            reasons.append("source:unverified")
        if record.ordering == "out_of_order":
            reasons.append("arrival:out_of_order")
        inc = Incident(
            incident_id=incident_id,
            session_id=record.session_id,
            subject_ref=record.subject_ref,
            status="CANDIDATE",
            source_event_ids=[record.event_id],
            rule_version=INCIDENT_RULE_VERSION,
            policy_version=POLICY_VERSION,
            # Módulo de cobertura ainda não existe (G2): estado é desconhecido, não "ok".
            coverage_snapshot={"VISION": "UNKNOWN", "IMU": "UNKNOWN"},
            reasons=reasons,
            created_at=now,
            updated_at=now,
            delivery_status="NOT_APPLICABLE",
            actor_type="SYSTEM",
            audit_version=1,
        )
        self.incidents[incident_id] = StoredIncident(
            incident=inc,
            timeline=[
                TimelineEntry(at=record.received_at, type="EVIDENCE", actor_type="SYSTEM", evidence=record),
                TimelineEntry(
                    at=now,
                    type="TRANSITION",
                    actor_type="SYSTEM",
                    from_status=None,
                    to_status="CANDIDATE",
                    rule_version=INCIDENT_RULE_VERSION,
                    reasons=reasons,
                ),
            ],
        )
        return incident_id

    # --- incidentes --------------------------------------------------------
    def list_incidents(self, session_id: str) -> list[Incident]:
        with self._lock:
            items = [s.incident for s in self.incidents.values() if s.incident.session_id == session_id]
        return sorted(items, key=lambda i: i.created_at, reverse=True)

    def get_incident(self, session_id: str, incident_id: str) -> StoredIncident | None:
        with self._lock:
            s = self.incidents.get(incident_id)
        # Incidente de outra sessão é indistinguível de inexistente (RF25).
        if s is None or s.incident.session_id != session_id:
            return None
        return s
