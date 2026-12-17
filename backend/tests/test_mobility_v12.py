"""Tests for the experimental v1.2 mobility module (RF34-RF36).

All fixtures are SINTÉTICAS (authored in backend/app/mobility/fixtures.py).
No dataset is downloaded or used here. Outputs are candidates only.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import pytest

from app.mobility import FLAG_ENV, RULE_VERSION, mobility_enabled
from app.mobility.envelope import DERIVED_KINDS, build_event
from app.mobility.fixtures import (
    stairs_window,
    still_window,
    synthetic_provenance,
    walking_window,
)
from app.mobility.rules import (
    activity_segment_events,
    activity_segments,
    analyze_gait,
    analyze_stairs,
    analyze_stumble,
    baseline_for_subject,
    gait_summary_event,
    mobility_trend,
    stair_candidate_event,
    stumble_candidate_event,
)

ROOT = Path(__file__).resolve().parents[2]
CONTRACTS = ROOT / "contracts" / "v1.2"
ENVELOPE = json.loads((CONTRACTS / "evidence-envelope.v2.json").read_text())
EVENTS = json.loads((CONTRACTS / "events.v2.json").read_text())

OBSERVED_AT = "2026-12-17T12:00:10.000Z"

ENV: dict[str, Any] = {
    "session_id": "sess-mob-synth",
    "subject_ref": "subj-synth-1",
    "device_id": "synth-phone-1",
    "device_kind": "PHONE_ANDROID",
    "body_position": "POCKET",
    "input_mode": "SYNTHETIC",
    "provenance": synthetic_provenance(),
    "capabilities": [
        {"sensor": "ACCEL", "available": True, "sampling_effective_hz": 50},
        {"sensor": "BARO", "available": False},
    ],
    "clock_state": "UNSYNCED",
}

FORBIDDEN_CLINICAL_TERMS = (
    "diagnos",
    "diagnóstic",
    "diagnostic",
    "parkinson",
    "dementia",
    "demência",
    "fall risk",
    "risco de queda",
    "prescri",
    "treatment",
    "tratamento",
    "clinical",
    "clínico",
    "clínica",
    "pathology",
    "patologia",
    "disease",
    "doença",
    "medical",
    "médic",
)


# ---------------------------------------------------------------------------
# Minimal contract validator (subset of JSON Schema used by contracts/v1.2)
# ---------------------------------------------------------------------------

def _type_ok(value: Any, expected: str) -> bool:
    if expected == "object":
        return isinstance(value, dict)
    if expected == "array":
        return isinstance(value, list)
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
    raise AssertionError(f"unsupported type {expected}")


def _resolve(ref: str, root: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
    if ref.startswith("#/"):
        node: Any = root
        for part in ref[2:].split("/"):
            node = node[part]
        return node, root
    file_part, _, fragment = ref.partition("#")
    target = json.loads((CONTRACTS / file_part).read_text())
    if fragment:
        return _resolve("#" + fragment, target)
    return target, target


def _validate(schema: dict[str, Any], value: Any, root: dict[str, Any], path: str = "$") -> None:
    if "$ref" in schema:
        target, target_root = _resolve(schema["$ref"], root)
        _validate(target, value, target_root, path)
        return
    if "const" in schema:
        assert value == schema["const"], f"{path}: expected const {schema['const']!r}"
    if "enum" in schema:
        assert value in schema["enum"], f"{path}: {value!r} not in enum"
    if "type" in schema:
        types = schema["type"] if isinstance(schema["type"], list) else [schema["type"]]
        assert any(_type_ok(value, t) for t in types), f"{path}: bad type {type(value).__name__}"
    if isinstance(value, str):
        if "pattern" in schema:
            assert re.search(schema["pattern"], value), f"{path}: {value!r} !~ {schema['pattern']}"
        if "minLength" in schema:
            assert len(value) >= schema["minLength"], f"{path}: too short"
        if "maxLength" in schema:
            assert len(value) <= schema["maxLength"], f"{path}: too long"
        if schema.get("format") == "date-time":
            assert re.match(
                r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$", value
            ), f"{path}: bad date-time {value!r}"
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        if "minimum" in schema:
            assert value >= schema["minimum"], f"{path}: below minimum"
        if "maximum" in schema:
            assert value <= schema["maximum"], f"{path}: above maximum"
        if "exclusiveMinimum" in schema:
            assert value > schema["exclusiveMinimum"], f"{path}: not > exclusiveMinimum"
    if isinstance(value, list):
        if "minItems" in schema:
            assert len(value) >= schema["minItems"], f"{path}: too few items"
        if "maxItems" in schema:
            assert len(value) <= schema["maxItems"], f"{path}: too many items"
        if "items" in schema:
            for i, item in enumerate(value):
                _validate(schema["items"], item, root, f"{path}[{i}]")
    if isinstance(value, dict):
        if "minProperties" in schema:
            assert len(value) >= schema["minProperties"], f"{path}: too few properties"
        if "maxProperties" in schema:
            assert len(value) <= schema["maxProperties"], f"{path}: too many properties"
        for key in schema.get("required", []):
            assert key in value, f"{path}: missing required {key!r}"
        props = schema.get("properties", {})
        extra = schema.get("additionalProperties", True)
        for key, val in value.items():
            if key in props:
                _validate(props[key], val, root, f"{path}.{key}")
            elif extra is False:
                raise AssertionError(f"{path}: unexpected field {key!r}")
            elif isinstance(extra, dict):
                _validate(extra, val, root, f"{path}.{key}")
    for sub in schema.get("allOf", []):
        _validate(sub, value, root, path)
    if "if" in schema:
        try:
            _validate(schema["if"], value, root, path)
            matched = True
        except AssertionError:
            matched = False
        if matched and "then" in schema:
            _validate(schema["then"], value, root, path)


def assert_valid_event(event: dict[str, Any]) -> None:
    _validate(ENVELOPE, event, ENVELOPE)
    kind = event["kind"]
    assert kind in DERIVED_KINDS
    _validate(EVENTS["$defs"][kind], event["features"], EVENTS)
    assert event["refs"], "derived events require non-empty refs"
    assert event["rule_version"] == RULE_VERSION
    assert event["detector_version"] == RULE_VERSION
    assert event["features"]["candidate"] is True


def _gait_event(samples: list[dict[str, float]], refs: list[str] | None = None, seq: int = 1):
    return gait_summary_event(
        samples, refs or ["evt-src-0001"], observed_at=OBSERVED_AT, sequence=seq, **ENV
    )


# ---------------------------------------------------------------------------
# Flag and fixtures
# ---------------------------------------------------------------------------

def test_flag_off_by_default(monkeypatch):
    monkeypatch.delenv(FLAG_ENV, raising=False)
    assert mobility_enabled() is False
    monkeypatch.setenv(FLAG_ENV, "0")
    assert mobility_enabled() is False
    monkeypatch.setenv(FLAG_ENV, "false")
    assert mobility_enabled() is False
    monkeypatch.setenv(FLAG_ENV, "1")
    assert mobility_enabled() is True
    monkeypatch.setenv(FLAG_ENV, "true")
    assert mobility_enabled() is True


def test_fixtures_are_labelled_synthetic():
    prov = synthetic_provenance()
    assert prov["mode"] == "SYNTHETIC"
    assert prov["hardware_verified"] is False
    assert prov["ref"]
    window = walking_window(duration_s=2.0)
    assert window[0]["t_s"] == 0.0
    assert {"t_s", "ax", "ay", "az"} <= set(window[0])
    # Deterministic: same call gives identical samples.
    assert walking_window(duration_s=2.0) == window


# ---------------------------------------------------------------------------
# Gait window summary
# ---------------------------------------------------------------------------

def test_walking_window_gives_plausible_gait_summary():
    window = walking_window(duration_s=10.0, cadence_spm=110.0)
    features = analyze_gait(window)
    assert 14 <= features["steps_candidate"] <= 22
    assert 90.0 <= features["cadence_spm"] <= 130.0
    assert features["regularity_band"] in ("LOW", "MEDIUM", "HIGH")
    assert 0.0 <= features["oscillation_index"] <= 1.0
    assert features["window_s"] == pytest.approx(10.0, abs=0.05)
    assert features["candidate"] is True

    event = _gait_event(window)
    assert_valid_event(event)
    assert event["kind"] == "GAIT_WINDOW_SUMMARY"
    assert event["refs"] == ["evt-src-0001"]
    assert event["features"]["steps_candidate"] == features["steps_candidate"]
    # Feature keys exactly match the contract (no extra keys).
    allowed = set(EVENTS["$defs"]["GAIT_WINDOW_SUMMARY"]["properties"])
    assert set(event["features"]) <= allowed


def test_gait_is_deterministic():
    window = walking_window(duration_s=8.0, cadence_spm=100.0)
    assert analyze_gait(window) == analyze_gait(window)


# ---------------------------------------------------------------------------
# Stillness / activity segments
# ---------------------------------------------------------------------------

def test_stillness_gives_still_segment():
    window = still_window(duration_s=30.0)
    segments = activity_segments(
        [{"event_id": "evt-still-1", "samples": window, "session_id": "s1", "device_id": "d1"}]
    )
    assert len(segments) == 1
    seg = segments[0]
    assert seg["activity"] == "STILL"
    assert seg["steps_candidate"] == 0
    assert seg["duration_s"] == pytest.approx(30.0, abs=0.05)
    assert seg["candidate"] is True

    events = activity_segment_events(
        [{"event_id": "evt-still-1", "samples": window, "session_id": "s1", "device_id": "d1"}],
        observed_at=OBSERVED_AT,
        sequence=1,
        **ENV,
    )
    assert len(events) == 1
    assert_valid_event(events[0])
    assert events[0]["kind"] == "ACTIVITY_SEGMENT"
    assert events[0]["features"]["activity"] == "STILL"
    assert events[0]["refs"] == ["evt-still-1"]


def test_activity_segments_do_not_double_count():
    w1 = walking_window(duration_s=10.0, start_s=0.0)
    w1_overlap = walking_window(duration_s=10.0, start_s=5.0)
    w3 = still_window(duration_s=30.0, start_s=20.0)
    windows = [
        {"event_id": "evt-w1", "samples": w1, "session_id": "s1", "device_id": "d1"},
        # Exact duplicate (same event_id) -> idempotent skip.
        {"event_id": "evt-w1", "samples": w1, "session_id": "s1", "device_id": "d1"},
        # Overlapping time range from the same stream -> skip (no double count).
        {"event_id": "evt-w2", "samples": w1_overlap, "session_id": "s1", "device_id": "d1"},
        # Non-overlapping stillness -> accepted.
        {"event_id": "evt-w3", "samples": w3, "session_id": "s1", "device_id": "d1"},
    ]
    segments = activity_segments(windows)
    assert [s["activity"] for s in segments] == ["WALKING", "STILL"]
    assert [s["key"] for s in segments] == ["evt-w1", "evt-w3"]
    # Steps counted once: only the accepted walking window contributes.
    walking_steps = analyze_gait(w1)["steps_candidate"]
    assert sum(s["steps_candidate"] for s in segments) == walking_steps

    events = activity_segment_events(windows, observed_at=OBSERVED_AT, sequence=10, **ENV)
    assert len(events) == 2
    assert [e["event_id"] for e in events] == sorted({e["event_id"] for e in events})
    for ev in events:
        assert_valid_event(ev)


# ---------------------------------------------------------------------------
# Stumble candidates
# ---------------------------------------------------------------------------

def test_stumble_candidate_pause_and_asymmetry_are_candidates():
    pause_window = walking_window(
        duration_s=10.0, cadence_spm=110.0, pause_at_s=4.0, pause_duration_s=1.2
    )
    pause = analyze_stumble(pause_window)
    assert pause is not None
    assert pause["pattern"] == "PAUSE"
    assert pause["candidate_count"] >= 1
    assert pause["confidence_band"] in ("LOW", "MEDIUM", "HIGH")
    assert pause["candidate"] is True
    ev = stumble_candidate_event(
        pause_window, ["evt-src-pause"], observed_at=OBSERVED_AT, sequence=2, **ENV
    )
    assert ev is not None
    assert_valid_event(ev)
    assert ev["kind"] == "STUMBLE_CANDIDATE"
    assert ev["features"]["candidate"] is True

    asym_window = walking_window(duration_s=12.0, cadence_spm=100.0, asymmetric=True)
    asym = analyze_stumble(asym_window)
    assert asym is not None
    assert asym["pattern"] == "ASYMMETRY"
    assert asym["candidate_count"] >= 1
    assert asym["candidate"] is True

    # Stillness produces no stumble candidate.
    assert analyze_stumble(still_window(duration_s=10.0)) is None


# ---------------------------------------------------------------------------
# Stairs candidates
# ---------------------------------------------------------------------------

def test_stairs_with_barometer_vs_without():
    with_baro = stairs_window(direction="UP", flights=2.0, baro=True)
    up = analyze_stairs(with_baro)
    assert up is not None
    assert up["direction"] == "UP"
    assert up["flights_candidate"] == 2
    assert up["sensor_basis"] == "ACCEL+BARO"
    assert up["barometric_delta_m"] is not None and up["barometric_delta_m"] > 1.5
    assert up["confidence_band"] in ("MEDIUM", "HIGH")
    assert up["candidate"] is True
    ev = stair_candidate_event(with_baro, ["evt-src-stairs"], observed_at=OBSERVED_AT, sequence=3, **ENV)
    assert ev is not None
    assert_valid_event(ev)
    assert ev["kind"] == "STAIR_CANDIDATE"

    down = analyze_stairs(stairs_window(direction="DOWN", flights=1.0, baro=True))
    assert down is not None
    assert down["direction"] == "DOWN"
    assert down["barometric_delta_m"] is not None and down["barometric_delta_m"] < -1.5
    assert down["flights_candidate"] == 1

    # Without barometer: conservative ACCEL_ONLY, LOW confidence, no direction/flights.
    no_baro = analyze_stairs(stairs_window(direction="UP", flights=2.0, baro=False))
    assert no_baro is not None
    assert no_baro["sensor_basis"] == "ACCEL_ONLY"
    assert no_baro["confidence_band"] == "LOW"
    assert no_baro["direction"] == "UNKNOWN"
    assert no_baro["flights_candidate"] == 0
    assert no_baro["barometric_delta_m"] is None
    assert no_baro["candidate"] is True

    # Flat walking without barometer is not a stair candidate.
    assert analyze_stairs(walking_window(duration_s=10.0, cadence_spm=110.0)) is None
    # Barometer flat (no altitude change) is not a stair candidate either.
    flat_baro = walking_window(
        duration_s=10.0,
        cadence_spm=110.0,
        amplitude_g=0.45,
        pressure_start_hpa=1013.25,
        pressure_end_hpa=1013.25,
    )
    assert analyze_stairs(flat_baro) is None


# ---------------------------------------------------------------------------
# Individual baseline / trends (same subject only)
# ---------------------------------------------------------------------------

def test_baseline_and_trend_only_same_subject():
    gait_a1 = analyze_gait(walking_window(duration_s=10.0, cadence_spm=100.0))
    gait_a2 = analyze_gait(walking_window(duration_s=10.0, cadence_spm=110.0))
    gait_b = analyze_gait(walking_window(duration_s=10.0, cadence_spm=140.0))
    records = [
        {"subject_ref": "A", "session_id": "sa1", "features": gait_a1},
        {"subject_ref": "A", "session_id": "sa2", "features": gait_a2},
        {"subject_ref": "B", "session_id": "sb1", "features": gait_b},
    ]
    base_a = baseline_for_subject(records, "A")
    assert base_a is not None
    assert base_a["subject_ref"] == "A"
    assert base_a["basis"] == "same_subject_only"
    assert base_a["windows"] == 2
    expected_cadence = round(
        (gait_a1["cadence_spm"] + gait_a2["cadence_spm"]) / 2.0, 3
    )
    assert base_a["metrics"]["cadence_spm"] == pytest.approx(expected_cadence, abs=0.01)
    # Subject B's value (140) did not leak into A's baseline.
    assert base_a["metrics"]["cadence_spm"] < 140.0
    assert base_a["candidate"] is True

    base_b = baseline_for_subject(records, "B")
    assert base_b is not None and base_b["windows"] == 1
    assert base_b["metrics"]["cadence_spm"] == pytest.approx(gait_b["cadence_spm"], abs=0.01)
    assert baseline_for_subject(records, "C") is None
    # Session-scoped baseline only uses that session.
    base_a_s1 = baseline_for_subject(records, "A", session_id="sa1")
    assert base_a_s1 is not None and base_a_s1["windows"] == 1

    trend = mobility_trend(base_a, gait_b, subject_ref="A")
    assert trend is not None
    assert trend["subject_ref"] == "A"
    assert trend["basis"] == "same_subject_only"
    assert trend["candidate"] is True
    assert trend["direction"] in ("UP", "DOWN", "STABLE")
    assert trend["rule_version"] == RULE_VERSION

    # Cross-subject trend is refused.
    with pytest.raises(ValueError):
        mobility_trend(base_a, gait_b, subject_ref="B")
    # No baseline -> no trend.
    assert mobility_trend(None, gait_a1, subject_ref="A") is None


# ---------------------------------------------------------------------------
# Contract, candidate semantics and forbidden clinical language
# ---------------------------------------------------------------------------

def test_all_generated_events_validate_contract():
    walk = walking_window(duration_s=10.0, cadence_spm=110.0)
    pause = walking_window(duration_s=10.0, cadence_spm=110.0, pause_at_s=4.0, pause_duration_s=1.2)
    stairs = stairs_window(direction="UP", flights=2.0, baro=True)
    still = still_window(duration_s=30.0)

    events = [
        _gait_event(walk, ["evt-a"], 1),
        _gait_event(pause, ["evt-b"], 2),
        stumble_candidate_event(pause, ["evt-b"], observed_at=OBSERVED_AT, sequence=3, **ENV),
        stair_candidate_event(stairs, ["evt-c"], observed_at=OBSERVED_AT, sequence=4, **ENV),
        *activity_segment_events(
            [
                {"event_id": "evt-d", "samples": walk, "session_id": "s1", "device_id": "d1"},
                {"event_id": "evt-e", "samples": still, "session_id": "s1", "device_id": "d1", "duration_s": 30.0},
            ],
            observed_at=OBSERVED_AT,
            sequence=5,
            **ENV,
        ),
    ]
    assert all(ev is not None for ev in events)
    kinds = {ev["kind"] for ev in events if ev is not None}
    assert kinds == set(DERIVED_KINDS)
    for ev in events:
        assert ev is not None
        assert_valid_event(ev)
        assert set(ev["features"]) <= set(EVENTS["$defs"][ev["kind"]]["properties"])


def test_build_event_rejects_contract_violations():
    good_features = {
        "direction": "UP",
        "flights_candidate": 1,
        "barometric_delta_m": 2.8,
        "window_s": 12.0,
        "sensor_basis": "ACCEL+BARO",
        "confidence_band": "LOW",
        "candidate": True,
    }
    ev = build_event(
        "STAIR_CANDIDATE", good_features, ["evt-src"], observed_at=OBSERVED_AT, sequence=1, **ENV
    )
    assert_valid_event(ev)

    # Extra feature key forbidden.
    with pytest.raises(ValueError):
        build_event(
            "STAIR_CANDIDATE",
            {**good_features, "extra_key": 1},
            ["evt-src"],
            observed_at=OBSERVED_AT,
            sequence=2,
            **ENV,
        )
    # Empty refs forbidden.
    with pytest.raises(ValueError):
        build_event(
            "STAIR_CANDIDATE", good_features, [], observed_at=OBSERVED_AT, sequence=3, **ENV
        )
    # candidate must be true (no non-candidate derived event).
    with pytest.raises(ValueError):
        build_event(
            "STAIR_CANDIDATE",
            {**good_features, "candidate": False},
            ["evt-src"],
            observed_at=OBSERVED_AT,
            sequence=4,
            **ENV,
        )
    # Bad enum.
    with pytest.raises(ValueError):
        build_event(
            "STAIR_CANDIDATE",
            {**good_features, "direction": "SIDEWAYS"},
            ["evt-src"],
            observed_at=OBSERVED_AT,
            sequence=5,
            **ENV,
        )


def _walk_strings(obj: Any) -> list[str]:
    if isinstance(obj, dict):
        out: list[str] = []
        for k, v in obj.items():
            out.append(str(k))
            out.extend(_walk_strings(v))
        return out
    if isinstance(obj, list):
        out = []
        for item in obj:
            out.extend(_walk_strings(item))
        return out
    if isinstance(obj, str):
        return [obj]
    return []


def test_no_forbidden_clinical_terms_in_outputs():
    walk = walking_window(duration_s=10.0, cadence_spm=110.0)
    pause = walking_window(duration_s=10.0, cadence_spm=110.0, pause_at_s=4.0, pause_duration_s=1.2)
    stairs = stairs_window(direction="UP", flights=2.0, baro=True)
    still = still_window(duration_s=30.0)

    gait_features = analyze_gait(walk)
    events = [
        _gait_event(walk, ["evt-a"], 1),
        stumble_candidate_event(pause, ["evt-b"], observed_at=OBSERVED_AT, sequence=2, **ENV),
        stair_candidate_event(stairs, ["evt-c"], observed_at=OBSERVED_AT, sequence=3, **ENV),
        *activity_segment_events(
            [
                {"event_id": "evt-d", "samples": walk, "session_id": "s1", "device_id": "d1"},
                {"event_id": "evt-e", "samples": still, "session_id": "s1", "device_id": "d1"},
            ],
            observed_at=OBSERVED_AT,
            sequence=4,
            **ENV,
        ),
    ]
    base = baseline_for_subject(
        [{"subject_ref": "A", "session_id": "s1", "features": gait_features}], "A"
    )
    trend = mobility_trend(base, gait_features, subject_ref="A")

    strings: list[str] = []
    for ev in events:
        if ev is not None:
            strings.extend(_walk_strings(ev))
    strings.extend(_walk_strings(base))
    strings.extend(_walk_strings(trend))
    for text in strings:
        lowered = text.lower()
        for term in FORBIDDEN_CLINICAL_TERMS:
            assert term not in lowered, f"forbidden clinical term {term!r} in {text!r}"
