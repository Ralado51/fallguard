"""Validação pura do envelope v2 (contracts/v1.2/evidence-envelope.v2.json).

Sem rede, sem LLM, sem banco. `received_at` continua sendo do servidor: um envelope que o
traga é rejeitado (extra=forbid). Idempotência = (session_id, event_id).
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

ID_PATTERN = r"^[A-Za-z0-9._:\-]{1,80}$"

DeviceKind = Literal["PHONE_ANDROID", "WEAR_OS", "ESP32_C3_MPU6050", "WEBCAM", "REPLAY_FIXTURE"]
BodyPosition = Literal["WRIST", "TRUNK", "CHEST", "WAIST", "POCKET", "HAND", "FULL_BODY", "UNKNOWN"]
Sensor = Literal["ACCEL", "GYRO", "BARO", "CAMERA", "POSE"]
Kind = Literal[
    "POSSIBLE_POSTURE_TRANSITION",
    "POSSIBLE_IMPACT_TRANSITION",
    "NO_IMPACT_OBSERVED",
    "POSSIBLE_IMPACT",
    "STAIR_CANDIDATE",
    "STUMBLE_CANDIDATE",
    "GAIT_WINDOW_SUMMARY",
    "ACTIVITY_SEGMENT",
]
DERIVED_KINDS = frozenset({"STAIR_CANDIDATE", "STUMBLE_CANDIDATE", "GAIT_WINDOW_SUMMARY", "ACTIVITY_SEGMENT"})
CANDIDATE_KINDS = frozenset({"POSSIBLE_POSTURE_TRANSITION", "POSSIBLE_IMPACT_TRANSITION", "POSSIBLE_IMPACT"})
DIVERGENT_KINDS = frozenset({"NO_IMPACT_OBSERVED"})
FeatureValue = str | int | float | bool | None


class SensorCapability(BaseModel):
    model_config = ConfigDict(extra="forbid")
    sensor: Sensor
    available: bool
    sampling_effective_hz: float | None = Field(default=None, gt=0, le=1000)
    note: str | None = Field(default=None, max_length=128)


class ClockSync(BaseModel):
    model_config = ConfigDict(extra="forbid")
    state: Literal["SYNCED", "UNSYNCED", "UNKNOWN"]
    source: Literal["NTP", "NETWORK", "DEVICE", "NONE"] | None = None
    offset_ms: float | None = None
    synced_at: str | None = None


class Quality(BaseModel):
    model_config = ConfigDict(extra="forbid")
    state: Literal["VALID", "DEGRADED", "INVALID"]
    reasons: list[str] = Field(default_factory=list, max_length=16)


class Provenance(BaseModel):
    model_config = ConfigDict(extra="forbid")
    mode: Literal["LIVE", "REPLAY", "SYNTHETIC"]
    ref: str = Field(min_length=1, max_length=128)
    dataset: str | None = Field(default=None, max_length=128)
    hardware_verified: bool | None = None


class EnvelopeV2(BaseModel):
    model_config = ConfigDict(extra="forbid")

    schema_version: Literal["2.0"]
    event_id: str = Field(pattern=ID_PATTERN)
    session_id: str = Field(pattern=ID_PATTERN)
    subject_ref: str = Field(pattern=ID_PATTERN)
    device_id: str = Field(min_length=1, max_length=80)
    device_kind: DeviceKind
    body_position: BodyPosition
    source: Literal["VISION", "IMU", "USER", "CAREGIVER", "SYSTEM"]
    input_mode: Literal["LIVE", "REPLAY", "SYNTHETIC"]
    source_id: str = Field(min_length=1, max_length=128)
    observed_at: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$")
    sequence: int = Field(ge=0)
    clock_state: Literal["SYNCED", "UNSYNCED", "UNKNOWN"]
    clock_sync: ClockSync
    capabilities: list[SensorCapability] = Field(min_length=1)
    sampling_effective_hz: float | None = Field(default=None, gt=0, le=1000)
    quality: Quality
    kind: Kind
    features: dict[str, FeatureValue] = Field(default_factory=dict)
    refs: list[str] = Field(default_factory=list)
    detector_version: str = Field(min_length=1, max_length=128)
    rule_version: str | None = Field(default=None, min_length=1, max_length=128)
    provenance: Provenance

    @field_validator("features")
    @classmethod
    def _limit_features(cls, v: dict[str, FeatureValue]) -> dict[str, FeatureValue]:
        if len(v) > 32:
            raise ValueError("no máximo 32 features")
        for k, val in v.items():
            if len(k) > 64 or not k.strip() or any(ord(c) < 32 for c in k):
                raise ValueError("nome de feature inválido")
            if isinstance(val, str) and len(val) > 128:
                raise ValueError(f"feature string longa demais: {k}")
            if isinstance(val, float) and not (val == val and abs(val) != float("inf")):
                raise ValueError(f"feature não finita: {k}")
        return v

    @field_validator("refs")
    @classmethod
    def _valid_refs(cls, v: list[str]) -> list[str]:
        import re

        for r in v:
            if not re.match(ID_PATTERN, r):
                raise ValueError(f"ref inválida: {r!r}")
        return v

    @model_validator(mode="after")
    def _derived_requirements(self) -> "EnvelopeV2":
        if self.kind in DERIVED_KINDS:
            if not self.refs:
                raise ValueError("evento derivado exige refs não vazias")
            if not self.rule_version:
                raise ValueError("evento derivado exige rule_version")
        return self

    @property
    def idempotency_key(self) -> tuple[str, str]:
        return (self.session_id, self.event_id)


def parse_envelope_v2(data: dict) -> EnvelopeV2:
    """Valida contra o contrato v2; levanta ValidationError (pydantic) se inválido."""
    return EnvelopeV2.model_validate(data)
