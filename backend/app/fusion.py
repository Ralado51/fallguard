"""Fusão tardia determinística (PRD §8.1; RF08, RF09, RF10). Regras `fusion-rules-v1`.

Associa evidências de modalidades diferentes APENAS quando:
  - mesma sessão e mesmo sujeito conhecido (RF09);
  - janela temporal compatível (|observed_at| ≤ FUSION_WINDOW_S, padrão 2 s);
  - ambas com qualidade VALID e origem explicitada;
  - fontes diferentes (VISION + IMU).

RF10: um sinal contrário (ex.: IMU válido sem impacto) mantém as evidências e a incerteza;
NUNCA cancela ou resolve um incidente automaticamente.

Regras usadas são registradas na timeline (`FUSION`) com a versão `fusion-rules-v1`.
"""

from __future__ import annotations

import json
import os
from dataclasses import dataclass
from datetime import datetime

from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool

from .common import EVENTS_CHANNEL
from .models import EvidenceRecord, Incident, TimelineEntry

FUSION_RULES_VERSION = "fusion-rules-v1"
FUSION_WINDOW_S = float(os.environ.get("FG_FUSION_WINDOW_S", "2.0"))

# Tipos que representam candidato a evento (podem ser fundidos num mesmo incidente).
CANDIDATE_KINDS = frozenset({"POSSIBLE_POSTURE_TRANSITION", "POSSIBLE_IMPACT_TRANSITION", "POSSIBLE_IMPACT"})
# Sinal válido contrário: não altera o incidente aberto (RF10).
DIVERGENT_KINDS = frozenset({"NO_IMPACT_OBSERVED"})


@dataclass(frozen=True)
class FusionAssessment:
    """Resultado puro da avaliação de fusão para uma evidência nova."""

    action: str  # "fuse" | "diverge" | "none"
    rules_used: list[str]
    incident_id: str | None = None


def assess(
    *,
    session_id: str,
    subject_ref: str,
    source: str,
    kind: str,
    quality_state: str,
    observed_at,
    other_evidence: list[dict],
    open_incidents: dict[str, dict],
) -> FusionAssessment:
    """Avalia a evidência nova contra evidências de OUTRA modalidade já registradas.

    `other_evidence`: lista de dicts com session_id, subject_ref, source, kind,
    quality_state, observed_at (datetime), incident_id.
    `open_incidents`: incident_id → {"status": str}.
    """
    rules = ["fusion:evaluated"]
    compatible = []
    for e in other_evidence:
        if e["source"] == source:
            continue
        if e["session_id"] != session_id:
            continue
        if e["subject_ref"] != subject_ref:
            rules.append("fusion:identity_mismatch")
            continue  # RF09: identidade diferente não correlaciona
        if e["quality_state"] != "VALID" or quality_state != "VALID":
            rules.append("fusion:quality_invalid")
            continue
        delta = abs((observed_at - e["observed_at"]).total_seconds())
        if delta > FUSION_WINDOW_S:
            rules.append("fusion:outside_temporal_window")
            continue
        compatible.append(e)

    if not compatible:
        return FusionAssessment("none", rules)

    base = [
        "fusion:same_session",
        "fusion:subject_match",
        f"fusion:temporal_window<={FUSION_WINDOW_S:g}s",
        "fusion:both_valid_quality",
        "fusion:sources_distinct",
    ]

    if kind in CANDIDATE_KINDS:
        # Junta ao incidente aberto de outra modalidade compatível, se houver.
        for e in compatible:
            inc_id = e.get("incident_id")
            inc = open_incidents.get(inc_id) if inc_id else None
            if inc and inc["status"] != "RESOLVED" and e["kind"] in CANDIDATE_KINDS:
                return FusionAssessment("fuse", [*rules, *base, "fusion:candidate_pair"], incident_id=inc_id)
        return FusionAssessment("none", [*rules, *base, "fusion:no_open_incident"])

    if kind in DIVERGENT_KINDS:
        # RF10: registra divergência no incidente aberto, sem mudar o estado.
        for e in compatible:
            inc_id = e.get("incident_id")
            inc = open_incidents.get(inc_id) if inc_id else None
            if inc and inc["status"] != "RESOLVED":
                return FusionAssessment(
                    "diverge",
                    [*rules, *base, "fusion:divergent_signal", "fusion:retains_incident", "fusion:no_auto_cancel"],
                    incident_id=inc_id,
                )
        return FusionAssessment("none", rules)

    return FusionAssessment("none", rules)


class FusionMixin:
    """Persistência da fusão tardia (RF08–RF10): avaliação e anexação ao incidente."""

    pool: ConnectionPool

    def _assess_fusion(self, cur, record: EvidenceRecord) -> FusionAssessment:
        rows = cur.execute(
            "SELECT incident_id, record FROM evidence WHERE session_id=%s AND source<>%s",
            (record.session_id, record.source),
        ).fetchall()
        others = []
        for row in rows:
            incident_id = row["incident_id"]
            r = EvidenceRecord.model_validate(row["record"])
            others.append(
                {
                    "session_id": r.session_id,
                    "subject_ref": r.subject_ref,
                    "source": r.source,
                    "kind": r.kind,
                    "quality_state": r.quality.state,
                    "observed_at": r.observed_at,
                    "incident_id": incident_id,
                }
            )
        candidate_ids = {o["incident_id"] for o in others if o["incident_id"]}
        open_incidents: dict[str, dict] = {}
        if candidate_ids:
            inc_rows = cur.execute(
                "SELECT incident_id, status FROM incidents WHERE session_id=%s AND incident_id = ANY(%s)",
                (record.session_id, list(candidate_ids)),
            ).fetchall()
            open_incidents = {r["incident_id"]: {"status": r["status"]} for r in inc_rows}
        return assess(
            session_id=record.session_id,
            subject_ref=record.subject_ref,
            source=record.source,
            kind=record.kind,
            quality_state=record.quality.state,
            observed_at=record.observed_at,
            other_evidence=others,
            open_incidents=open_incidents,
        )

    def _attach_fusion(self, cur, incident_id: str, record: EvidenceRecord, assessment: FusionAssessment, now: datetime) -> None:
        """Associa a evidência a um incidente aberto existente e registra as regras usadas.
        RF10: divergência NUNCA altera o status do incidente."""
        row = cur.execute(
            "SELECT data FROM incidents WHERE incident_id=%s AND session_id=%s FOR UPDATE",
            (incident_id, record.session_id),
        ).fetchone()
        inc = Incident.model_validate(row["data"])
        new = inc.model_copy(
            update={
                "source_event_ids": [*inc.source_event_ids, record.event_id],
                "updated_at": now,
                "audit_version": inc.audit_version + 1,
            }
        )
        cur.execute(
            "UPDATE incidents SET audit_version=%s, updated_at=%s, data=%s WHERE incident_id=%s",
            (new.audit_version, now, Jsonb(new.model_dump(mode="json")), incident_id),
        )
        entries = [
            TimelineEntry(at=record.received_at, type="EVIDENCE", actor_type="SYSTEM", evidence=record),
            TimelineEntry(
                at=now,
                type="FUSION",
                actor_type="SYSTEM",
                rule_version=FUSION_RULES_VERSION,
                reasons=assessment.rules_used,
            ),
        ]
        for entry in entries:
            cur.execute(
                "INSERT INTO incident_timeline (incident_id, at, entry) VALUES (%s,%s,%s)",
                (incident_id, entry.at, Jsonb(entry.model_dump(mode="json"))),
            )
        cur.execute(
            "SELECT pg_notify(%s, %s)",
            (EVENTS_CHANNEL, json.dumps({"session_id": new.session_id, "incident_id": incident_id, "type": "incident"})),
        )

