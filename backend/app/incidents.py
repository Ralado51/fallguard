"""Ciclo de vida do incidente (PRD §8.2; RF13–RF19). Regras determinísticas, versão explícita.

Estados: CANDIDATE → CHECK_IN → ALERT_PENDING → ALERT_SENT → RECEIVED → ACKNOWLEDGED → RESOLVED.
- Pedido manual (RF13) começa em ALERT_PENDING e segue a política de alerta de TESTE (RF15):
  nenhum contato real é acionado.
- Recebimento (RF17) só existe após confirmação técnica; reconhecimento (RF18) é outro fato.
- Resolução (RF19) exige ação explícita e motivo.
- Evento tardio nunca regride estado já reconhecido/resolvido (RF21): transições inválidas → 409.
"""

from __future__ import annotations

import json
import os
import uuid
from dataclasses import dataclass, field
from datetime import datetime
from typing import TYPE_CHECKING, Literal

from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool

from . import fusion
from .common import EVENTS_CHANNEL
from .coverage import coverage_report
from .models import EvidenceRecord, Incident, TimelineEntry

if TYPE_CHECKING:
    from .store import StoredEvidence  # noqa: F401

LIFECYCLE_RULES_VERSION = "incident-lifecycle-v1"
MANUAL_RULE_VERSION = "manual-help-v1"
CHECKIN_RULE_VERSION = "checkin-rules-v1"
ALERT_POLICY_VERSION = "alert-test-policy-v1"
INCIDENT_RULE_VERSION = "incident-rules-v1"
POLICY_VERSION = "policy-demo-v1"
RECEIPT_RULE_VERSION = "receipt-rules-v1"
ACK_RULE_VERSION = "ack-rules-v1"
RESOLVE_RULE_VERSION = "resolve-rules-v1"

# Timeout de check-in de demonstração (PRD §8.2): padrão 10 s, não é recomendação real.
CHECKIN_TIMEOUT_S = float(os.environ.get("FG_CHECKIN_TIMEOUT_S", "10"))

OPEN_STATUSES = frozenset(
    {"CANDIDATE", "CHECK_IN", "ALERT_PENDING", "ALERT_SENT", "RECEIVED", "ACKNOWLEDGED"}
)

# Transições permitidas (from → to). RESOLVED é terminal.
ALLOWED: dict[str, frozenset[str]] = {
    "CANDIDATE": frozenset({"CHECK_IN", "RESOLVED"}),
    "CHECK_IN": frozenset({"ALERT_PENDING", "RESOLVED"}),
    "ALERT_PENDING": frozenset({"ALERT_SENT", "RESOLVED"}),
    "ALERT_SENT": frozenset({"RECEIVED", "RESOLVED"}),
    "RECEIVED": frozenset({"ACKNOWLEDGED", "RESOLVED"}),
    "ACKNOWLEDGED": frozenset({"RESOLVED"}),
    "RESOLVED": frozenset(),
}

CheckInResponse = Literal["ok", "need_help"]


class InvalidTransition(Exception):
    """Transição não permitida a partir do estado atual (ex.: ack antes de recebimento)."""

    def __init__(self, current: str, to: str) -> None:
        super().__init__(f"transição inválida: {current} → {to}")
        self.current = current
        self.to = to


def can_transition(current: str, to: str) -> bool:
    return to in ALLOWED.get(current, frozenset())


@dataclass
class StoredIncident:
    incident: Incident
    timeline: list[TimelineEntry] = field(default_factory=list)




class IncidentsMixin:
    """Ledger de incidentes em PostgreSQL (PRD §8.4; RF23): criação, leitura e timeline."""

    pool: ConnectionPool

    def get_incident_data(self, session_id: str, incident_id: str) -> Incident | None:
        with self.pool.connection() as conn:
            row = conn.execute(
                "SELECT data FROM incidents WHERE incident_id = %s AND session_id = %s", (incident_id, session_id)
            ).fetchone()
        return Incident.model_validate(row[0]) if row else None

    def _create_candidate(self, cur, record: EvidenceRecord, now: datetime, coverage: dict) -> str:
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
            # Cobertura conhecida no instante da criação (UNKNOWN quando não há heartbeat; nunca "ok").
            coverage_snapshot={m: v["state"] for m, v in coverage["modalities"].items()},
            reasons=reasons,
            created_at=now,
            updated_at=now,
            delivery_status="NOT_APPLICABLE",
            actor_type="SYSTEM",
            audit_version=1,
        )
        cur.execute(
            "INSERT INTO incidents (incident_id, session_id, status, audit_version, created_at, updated_at, data) "
            "VALUES (%s,%s,%s,%s,%s,%s,%s)",
            (incident_id, inc.session_id, inc.status, inc.audit_version, now, now, Jsonb(inc.model_dump(mode="json"))),
        )
        # Notificação entregue só no COMMIT (nunca anuncia incidente não persistido).
        cur.execute(
            "SELECT pg_notify(%s, %s)",
            (EVENTS_CHANNEL, json.dumps({"session_id": inc.session_id, "incident_id": incident_id, "type": "incident"})),
        )
        for entry in (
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
        ):
            cur.execute(
                "INSERT INTO incident_timeline (incident_id, at, entry) VALUES (%s,%s,%s)",
                (incident_id, entry.at, Jsonb(entry.model_dump(mode="json"))),
            )
        # RF14: evento candidato atende a regra de check-in → solicita confirmação e registra horário.
        inc = self._transition(
            cur, inc, "CHECK_IN", "SYSTEM", CHECKIN_RULE_VERSION,
            ["candidate_requires_check_in", "check_in_requested"], now,
        )
        # v1.2 (rc16): aviso ao cuidador fora da tela, na mesma transação (idempotente).
        notifier = getattr(self, "notifier", None)
        if notifier is not None:
            notifier.enqueue(cur, inc, now)
        return incident_id

    def list_incidents(self, session_id: str) -> list[Incident]:
        with self.pool.connection() as conn:
            rows = conn.execute(
                "SELECT data FROM incidents WHERE session_id = %s ORDER BY created_at DESC", (session_id,)
            ).fetchall()
        return [Incident.model_validate(r[0]) for r in rows]

    def get_incident(self, session_id: str, incident_id: str) -> StoredIncident | None:
        with self.pool.connection() as conn:
            row = conn.execute(
                "SELECT data FROM incidents WHERE incident_id = %s AND session_id = %s", (incident_id, session_id)
            ).fetchone()
            # Incidente de outra sessão é indistinguível de inexistente (RF25).
            if row is None:
                return None
            entries = conn.execute(
                "SELECT entry FROM incident_timeline WHERE incident_id = %s ORDER BY entry_id", (incident_id,)
            ).fetchall()
        return StoredIncident(
            incident=Incident.model_validate(row[0]),
            timeline=[TimelineEntry.model_validate(e[0]) for e in entries],
        )
