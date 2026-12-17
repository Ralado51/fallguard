"""Envelope v2 derived-event builder for mobility candidates.

Builds dicts shaped exactly like ``contracts/v1.2/evidence-envelope.v2.json``
with ``features`` matching ``contracts/v1.2/events.v2.json``. Extra keys in
features are rejected; refs must be a non-empty list of source event_ids.
"""

from __future__ import annotations

import re
from typing import Any

from . import RULE_VERSION

SCHEMA_VERSION = "2.0"
DERIVED_KINDS = (
    "STAIR_CANDIDATE",
    "STUMBLE_CANDIDATE",
    "GAIT_WINDOW_SUMMARY",
    "ACTIVITY_SEGMENT",
)

_ID_RE = re.compile(r"^[A-Za-z0-9._:\-]{1,80}$")
_DATETIME_RE = re.compile(
    r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$"
)

DEVICE_KINDS = ("PHONE_ANDROID", "WEAR_OS", "ESP32_C3_MPU6050", "WEBCAM", "REPLAY_FIXTURE")
BODY_POSITIONS = ("WRIST", "TRUNK", "CHEST", "WAIST", "POCKET", "HAND", "FULL_BODY", "UNKNOWN")
SOURCES = ("VISION", "IMU", "USER", "CAREGIVER", "SYSTEM")
INPUT_MODES = ("LIVE", "REPLAY", "SYNTHETIC")
CLOCK_STATES = ("SYNCED", "UNSYNCED", "UNKNOWN")
CLOCK_SOURCES = ("NTP", "NETWORK", "DEVICE", "NONE")
QUALITY_STATES = ("VALID", "DEGRADED", "INVALID")
SENSORS = ("ACCEL", "GYRO", "BARO", "CAMERA", "POSE")
PROVENANCE_MODES = ("LIVE", "REPLAY", "SYNTHETIC")

# Feature constraints mirrored from contracts/v1.2/events.v2.json.
# Each field: (types, required, constraints). Types use JSON Schema names.
_FEATURE_SPECS: dict[str, dict[str, Any]] = {
    "STAIR_CANDIDATE": {
        "required": ["direction", "flights_candidate", "window_s", "sensor_basis"],
        "fields": {
            "direction": {"types": ["string"], "enum": ["UP", "DOWN", "UNKNOWN"]},
            "flights_candidate": {"types": ["integer"], "minimum": 0, "maximum": 20},
            "barometric_delta_m": {
                "types": ["number", "null"],
                "minimum": -200,
                "maximum": 200,
            },
            "window_s": {"types": ["number"], "exclusiveMinimum": 0, "maximum": 600},
            "sensor_basis": {"types": ["string"], "enum": ["ACCEL+BARO", "ACCEL_ONLY", "BARO_ONLY"]},
            "confidence_band": {"types": ["string"], "enum": ["LOW", "MEDIUM", "HIGH"]},
            "candidate": {"types": ["boolean"], "const": True},
        },
    },
    "STUMBLE_CANDIDATE": {
        "required": ["pattern", "candidate_count", "window_s", "confidence_band"],
        "fields": {
            "pattern": {"types": ["string"], "enum": ["ASYMMETRY", "PAUSE", "OSCILLATION", "UNKNOWN"]},
            "candidate_count": {"types": ["integer"], "minimum": 0, "maximum": 1000},
            "window_s": {"types": ["number"], "exclusiveMinimum": 0, "maximum": 600},
            "confidence_band": {"types": ["string"], "enum": ["LOW", "MEDIUM", "HIGH"]},
            "candidate": {"types": ["boolean"], "const": True},
        },
    },
    "GAIT_WINDOW_SUMMARY": {
        "required": ["steps_candidate", "cadence_spm", "regularity_band", "window_s"],
        "fields": {
            "steps_candidate": {"types": ["integer"], "minimum": 0, "maximum": 10000},
            "cadence_spm": {"types": ["number"], "minimum": 0, "maximum": 300},
            "regularity_band": {"types": ["string"], "enum": ["LOW", "MEDIUM", "HIGH"]},
            "oscillation_index": {"types": ["number", "null"], "minimum": 0, "maximum": 1},
            "window_s": {"types": ["number"], "exclusiveMinimum": 0, "maximum": 600},
            "candidate": {"types": ["boolean"], "const": True},
        },
    },
    "ACTIVITY_SEGMENT": {
        "required": ["activity", "duration_s"],
        "fields": {
            "activity": {
                "types": ["string"],
                "enum": ["STILL", "WALKING", "STAIRS_CANDIDATE", "UNKNOWN"],
            },
            "duration_s": {"types": ["number"], "exclusiveMinimum": 0, "maximum": 86400},
            "steps_candidate": {"types": ["integer"], "minimum": 0, "maximum": 100000},
            "candidate": {"types": ["boolean"], "const": True},
        },
    },
}


def _type_ok(value: Any, expected: str) -> bool:
    if expected == "string":
        return isinstance(value, str)
    if expected == "integer":
        return isinstance(value, int) and not isinstance(value, bool)
    if expected == "number":
        return isinstance(value, (int, float)) and not isinstance(value, bool)
    if expected == "boolean":
        return isinstance(value, bool)
    if expected == "null":
        return value is None
    raise ValueError(f"unsupported type in spec: {expected}")


def validate_features(kind: str, features: dict[str, Any]) -> None:
    """Raise ValueError if ``features`` does not match events.v2.json for ``kind``."""
    if kind not in _FEATURE_SPECS:
        raise ValueError(f"unknown derived event kind: {kind!r}")
    if not isinstance(features, dict):
        raise ValueError("features must be a dict")
    spec = _FEATURE_SPECS[kind]
    fields = spec["fields"]
    for key in spec["required"]:
        if key not in features:
            raise ValueError(f"{kind}: missing required feature {key!r}")
    for key, value in features.items():
        if key not in fields:
            raise ValueError(f"{kind}: feature {key!r} is not allowed by contract")
        fspec = fields[key]
        if not any(_type_ok(value, t) for t in fspec["types"]):
            raise ValueError(
                f"{kind}.{key}: type {type(value).__name__} not in {fspec['types']}"
            )
        if "const" in fspec and value != fspec["const"]:
            raise ValueError(f"{kind}.{key}: expected const {fspec['const']!r}")
        if "enum" in fspec and value not in fspec["enum"]:
            raise ValueError(f"{kind}.{key}: {value!r} not in enum")
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            if "minimum" in fspec and value < fspec["minimum"]:
                raise ValueError(f"{kind}.{key}: below minimum")
            if "maximum" in fspec and value > fspec["maximum"]:
                raise ValueError(f"{kind}.{key}: above maximum")
            if "exclusiveMinimum" in fspec and value <= fspec["exclusiveMinimum"]:
                raise ValueError(f"{kind}.{key}: must be > exclusiveMinimum")


def _validate_capabilities(capabilities: Any) -> None:
    if not isinstance(capabilities, list) or not capabilities:
        raise ValueError("capabilities must be a non-empty list")
    for cap in capabilities:
        if not isinstance(cap, dict):
            raise ValueError("capability entries must be dicts")
        allowed = {"sensor", "available", "sampling_effective_hz", "note"}
        if set(cap) - allowed:
            raise ValueError(f"capability has unexpected keys: {sorted(set(cap) - allowed)}")
        if cap.get("sensor") not in SENSORS:
            raise ValueError(f"invalid sensor capability: {cap.get('sensor')!r}")
        if not isinstance(cap.get("available"), bool):
            raise ValueError("capability.available must be bool")
        hz = cap.get("sampling_effective_hz")
        if hz is not None:
            if not isinstance(hz, (int, float)) or isinstance(hz, bool) or not (0 < hz <= 1000):
                raise ValueError("capability.sampling_effective_hz out of range")


def _validate_provenance(provenance: Any) -> None:
    if not isinstance(provenance, dict):
        raise ValueError("provenance must be a dict")
    allowed = {"mode", "ref", "dataset", "hardware_verified"}
    if set(provenance) - allowed:
        raise ValueError("provenance has unexpected keys")
    if provenance.get("mode") not in PROVENANCE_MODES:
        raise ValueError("provenance.mode must be LIVE, REPLAY or SYNTHETIC")
    ref = provenance.get("ref")
    if not isinstance(ref, str) or not (1 <= len(ref) <= 128):
        raise ValueError("provenance.ref must be a non-empty string <=128 chars")
    if "dataset" in provenance:
        ds = provenance["dataset"]
        if not isinstance(ds, str) or len(ds) > 128:
            raise ValueError("provenance.dataset must be a string <=128 chars")
    if "hardware_verified" in provenance and not isinstance(provenance["hardware_verified"], bool):
        raise ValueError("provenance.hardware_verified must be bool")


def build_event(
    kind: str,
    features: dict[str, Any],
    refs: list[str],
    *,
    session_id: str,
    subject_ref: str,
    device_id: str,
    device_kind: str,
    body_position: str,
    input_mode: str,
    observed_at: str,
    sequence: int,
    provenance: dict[str, Any],
    capabilities: list[dict[str, Any]],
    source: str = "SYSTEM",
    source_id: str = "mobility-rules",
    event_id: str | None = None,
    clock_state: str = "UNKNOWN",
    clock_sync: dict[str, Any] | None = None,
    sampling_effective_hz: float | int | None = None,
    quality: dict[str, Any] | None = None,
    detector_version: str = RULE_VERSION,
    rule_version: str = RULE_VERSION,
) -> dict[str, Any]:
    """Build a derived mobility event dict validated against contracts v1.2."""
    if kind not in DERIVED_KINDS:
        raise ValueError(f"not a derived mobility kind: {kind!r}")
    validate_features(kind, features)
    if not isinstance(refs, list) or not refs:
        raise ValueError("refs must be a non-empty list of source event_ids")
    for ref in refs:
        if not isinstance(ref, str) or not _ID_RE.match(ref):
            raise ValueError(f"invalid ref event_id: {ref!r}")

    if not isinstance(session_id, str) or not _ID_RE.match(session_id):
        raise ValueError("invalid session_id")
    if not isinstance(subject_ref, str) or not _ID_RE.match(subject_ref):
        raise ValueError("invalid subject_ref")
    if not isinstance(device_id, str) or not (1 <= len(device_id) <= 80):
        raise ValueError("invalid device_id")
    if device_kind not in DEVICE_KINDS:
        raise ValueError(f"invalid device_kind: {device_kind!r}")
    if body_position not in BODY_POSITIONS:
        raise ValueError(f"invalid body_position: {body_position!r}")
    if source not in SOURCES:
        raise ValueError(f"invalid source: {source!r}")
    if input_mode not in INPUT_MODES:
        raise ValueError(f"invalid input_mode: {input_mode!r}")
    if not isinstance(source_id, str) or not (1 <= len(source_id) <= 128):
        raise ValueError("invalid source_id")
    if not isinstance(observed_at, str) or not _DATETIME_RE.match(observed_at):
        raise ValueError(f"invalid observed_at: {observed_at!r}")
    if not isinstance(sequence, int) or isinstance(sequence, bool) or sequence < 0:
        raise ValueError("sequence must be a non-negative integer")
    if clock_state not in CLOCK_STATES:
        raise ValueError(f"invalid clock_state: {clock_state!r}")
    if clock_sync is None:
        clock_sync = {"state": clock_state}
    if not isinstance(clock_sync, dict) or "state" not in clock_sync:
        raise ValueError("clock_sync must be a dict with 'state'")
    if set(clock_sync) - {"state", "source", "offset_ms", "synced_at"}:
        raise ValueError("clock_sync has unexpected keys")
    if clock_sync["state"] not in CLOCK_STATES:
        raise ValueError("clock_sync.state invalid")
    if "source" in clock_sync and clock_sync["source"] not in CLOCK_SOURCES:
        raise ValueError("clock_sync.source invalid")
    _validate_capabilities(capabilities)
    if sampling_effective_hz is not None:
        if (
            not isinstance(sampling_effective_hz, (int, float))
            or isinstance(sampling_effective_hz, bool)
            or not (0 < sampling_effective_hz <= 1000)
        ):
            raise ValueError("sampling_effective_hz out of range")
    if quality is None:
        quality = {"state": "VALID", "reasons": []}
    if not isinstance(quality, dict) or quality.get("state") not in QUALITY_STATES:
        raise ValueError("invalid quality")
    if set(quality) - {"state", "reasons"}:
        raise ValueError("quality has unexpected keys")
    _validate_provenance(provenance)
    if not isinstance(detector_version, str) or not (1 <= len(detector_version) <= 128):
        raise ValueError("invalid detector_version")
    if not isinstance(rule_version, str) or not (1 <= len(rule_version) <= 128):
        raise ValueError("invalid rule_version")

    if event_id is None:
        suffix = kind.lower().replace("_", "-")
        candidate = f"{session_id}-{suffix}-{sequence}"
        if len(candidate) > 80:
            candidate = f"{suffix}-{sequence}"
        event_id = candidate
    if not isinstance(event_id, str) or not _ID_RE.match(event_id):
        raise ValueError(f"invalid event_id: {event_id!r}")

    return {
        "schema_version": SCHEMA_VERSION,
        "event_id": event_id,
        "session_id": session_id,
        "subject_ref": subject_ref,
        "device_id": device_id,
        "device_kind": device_kind,
        "body_position": body_position,
        "source": source,
        "input_mode": input_mode,
        "source_id": source_id,
        "observed_at": observed_at,
        "sequence": sequence,
        "clock_state": clock_state,
        "clock_sync": dict(clock_sync),
        "capabilities": [dict(c) for c in capabilities],
        "sampling_effective_hz": sampling_effective_hz,
        "quality": dict(quality),
        "kind": kind,
        "features": dict(features),
        "refs": list(refs),
        "detector_version": detector_version,
        "rule_version": rule_version,
        "provenance": dict(provenance),
    }
