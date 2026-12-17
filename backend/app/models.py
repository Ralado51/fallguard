"""Contratos v1 (PRD §8.3 evidências, §8.4 incidentes)."""

from __future__ import annotations

import math
from datetime import datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, AwareDatetime, BaseModel, ConfigDict, Field, StringConstraints

Id = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9._:\-]{1,80}$")]
ShortStr = Annotated[str, StringConstraints(max_length=128)]
NonEmptyStr = Annotated[str, StringConstraints(min_length=1, max_length=128)]
# Features só aceitam escalares curtos: impede imagem/landmarks brutos embutidos (ADR-0003).
FeatureValue = ShortStr | int | float | bool | None

MAX_FEATURES = 32


def _limit_features(v: dict[str, FeatureValue]) -> dict[str, FeatureValue]:
    if len(v) > MAX_FEATURES:
        raise ValueError(f"no máximo {MAX_FEATURES} features")
    for k, val in v.items():
        if len(k) > 64 or not k.strip() or any(ord(c) < 32 for c in k):
            raise ValueError("nome de feature inválido")
        # JSON não-padrão (NaN/Infinity) não pode passar como número "válido".
        if isinstance(val, float) and not math.isfinite(val):
            raise ValueError(f"feature não finita: {k}")
    return v


class Quality(BaseModel):
    model_config = ConfigDict(extra="forbid")
    state: Literal["VALID", "DEGRADED", "INVALID"]
    reasons: list[ShortStr] = Field(default_factory=list, max_length=16)


Source = Literal["VISION", "IMU", "USER", "CAREGIVER", "SYSTEM"]
InputMode = Literal["LIVE", "REPLAY", "SYNTHETIC"]
EvidenceKind = Literal["POSSIBLE_POSTURE_TRANSITION", "POSSIBLE_IMPACT_TRANSITION", "NO_IMPACT_OBSERVED", "POSSIBLE_IMPACT"]


class EvidenceIn(BaseModel):
    """Evidência enviada pelo cliente. `received_at` é do servidor: enviá-lo é rejeitado."""

    model_config = ConfigDict(extra="forbid")

    schema_version: Literal["1.0"]
    event_id: Id
    session_id: Id
    subject_ref: Id
    source: Source
    input_mode: InputMode
    source_id: NonEmptyStr
    observed_at: AwareDatetime
    sequence: int = Field(ge=0)
    quality: Quality
    kind: EvidenceKind
    features: Annotated[dict[str, FeatureValue], AfterValidator(_limit_features)] = Field(default_factory=dict)
    detector_version: NonEmptyStr
    provenance_ref: NonEmptyStr


class EvidenceRecord(EvidenceIn):
    received_at: datetime
    # RF21: atraso medido (servidor − observação) e ordem de chegada no fluxo da fonte.
    delay_s: float
    ordering: Literal["in_order", "out_of_order"]
    validation_version: str


IncidentStatus = Literal[
    "CANDIDATE", "CHECK_IN", "ALERT_PENDING", "ALERT_SENT", "RECEIVED", "ACKNOWLEDGED", "RESOLVED"
]
ActorType = Literal["SYSTEM", "USER", "CAREGIVER"]


class V2TimelineEvidence(BaseModel):
    """Evidência v2 resumida para a timeline do incidente (v1.2; sem mídia nem dados pessoais)."""

    event_id: str
    device_id: str
    device_kind: str
    body_position: str
    kind: str
    input_mode: Literal["LIVE", "REPLAY", "SYNTHETIC"]
    source: str
    source_id: str
    provenance_mode: Literal["LIVE", "REPLAY", "SYNTHETIC"]
    provenance_ref: str
    quality_state: str


class TimelineEntry(BaseModel):
    at: datetime
    type: Literal["EVIDENCE", "TRANSITION", "FUSION", "V2_EVIDENCE"]
    actor_type: ActorType
    # EVIDENCE
    evidence: EvidenceRecord | None = None
    # V2_EVIDENCE (v1.2)
    v2_evidence: V2TimelineEvidence | None = None
    # TRANSITION
    from_status: IncidentStatus | None = None
    to_status: IncidentStatus | None = None
    rule_version: str | None = None
    reasons: list[str] = Field(default_factory=list)


class Incident(BaseModel):
    incident_id: str
    session_id: str
    subject_ref: str
    status: IncidentStatus
    source_event_ids: list[str]
    rule_version: str
    policy_version: str
    coverage_snapshot: dict[str, str]
    reasons: list[str]
    created_at: datetime
    updated_at: datetime
    delivery_status: Literal["NOT_APPLICABLE", "PENDING", "SENT", "FAILED"]
    actor_type: ActorType
    resolution_reason: str | None = None
    audit_version: int
    mode: Literal["TEST"] = "TEST"


class SessionOut(BaseModel):
    session_id: str
    subject_ref: str
    # Credenciais efêmeras distintas por papel de demonstração (RF25):
    # token = pessoa monitorada (SUJEITO); caregiver_token = painel do cuidador (CUIDADOR).
    token: str
    caregiver_token: str
    expires_at: datetime
    mode: Literal["TEST"] = "TEST"


class EvidenceAck(BaseModel):
    status: Literal["accepted", "duplicate"]
    event_id: str
    received_at: datetime
    incident_id: str | None
    note: str | None = None


class ManualIncidentIn(BaseModel):
    """Pedido manual de ajuda em modo TESTE (RF13). Não depende de sensores."""

    model_config = ConfigDict(extra="forbid")

    reason: Annotated[str, StringConstraints(min_length=1, max_length=200)] | None = None


class CheckInIn(BaseModel):
    """Resposta do usuário ao check-in (RF15, RF16)."""

    model_config = ConfigDict(extra="forbid")

    response: Literal["ok", "need_help"]


class ResolveIn(BaseModel):
    """Resolução explícita pelo cuidador, com motivo de teste (RF19)."""

    model_config = ConfigDict(extra="forbid")

    reason: Annotated[str, StringConstraints(min_length=1, max_length=200)]


class HeartbeatIn(BaseModel):
    """Heartbeat de uma modalidade (PRD §8.2, §8.5 POST /v1/coverage/heartbeat)."""

    model_config = ConfigDict(extra="forbid")

    schema_version: Literal["1.0"]
    modality: Literal["VISION", "IMU"]
    input_mode: InputMode
    source_id: NonEmptyStr
    stream_id: Id
    sent_at: AwareDatetime
    sequence: int = Field(ge=0)
    active: bool
    quality: Quality
