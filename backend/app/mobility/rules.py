"""Deterministic mobility rules (``mobility-rules-v1``).

Pure Python stdlib. Every output is a **candidate / experimental** feature set:
no clinical label, no diagnosis, no population comparison, no predictive claim.

Input window: list of dicts ``{t_s, ax, ay, az, gx?, gy?, gz?, pressure_hpa?}``
with acceleration in g (1 g = 9.81 m/s^2 nominal) and pressure in hPa.
"""

from __future__ import annotations

import math
import statistics
from typing import Any, Iterable, Mapping, Sequence

from . import RULE_VERSION
from .envelope import build_event

SAMPLE_T: dict[str, Any] = {"t_s", "ax", "ay", "az", "gx", "gy", "gz", "pressure_hpa"}

# Detection thresholds (documented constants; experimental tuning).
STEP_THRESHOLD_G = 0.12
STEP_REFRACTORY_S = 0.25
GRAVITY_TAU_S = 1.0
STILL_MOTION_RMS_G = 0.02
REGULARITY_HIGH_CV = 0.10
REGULARITY_MEDIUM_CV = 0.25
STUMBLE_ASYMMETRY_REL = 0.20
STUMBLE_PAUSE_FACTOR = 2.0
STUMBLE_PAUSE_MIN_S = 0.80
STUMBLE_OSCILLATION_MIN = 0.55
STAIR_FLIGHT_M = 3.0
STAIR_BARO_MIN_M = 1.5
STAIR_ACCEL_MIN_AMP_G = 0.20
STAIR_ACCEL_CADENCE_RANGE = (60.0, 140.0)
STAIR_ACCEL_MIN_STEPS = 4
BASELINE_METRICS = ("steps_candidate", "cadence_spm", "oscillation_index")


# ---------------------------------------------------------------------------
# Signal helpers
# ---------------------------------------------------------------------------

def _sample_t(sample: Mapping[str, Any]) -> float:
    return float(sample["t_s"])


def _magnitude(sample: Mapping[str, Any]) -> float:
    ax = float(sample.get("ax", 0.0))
    ay = float(sample.get("ay", 0.0))
    az = float(sample.get("az", 0.0))
    return math.sqrt(ax * ax + ay * ay + az * az)


def _horizontal(sample: Mapping[str, Any]) -> float:
    ax = float(sample.get("ax", 0.0))
    ay = float(sample.get("ay", 0.0))
    return math.sqrt(ax * ax + ay * ay)


def _ordered(samples: Sequence[Mapping[str, Any]]) -> list[Mapping[str, Any]]:
    return sorted(samples, key=_sample_t)


def _window_span(samples: Sequence[Mapping[str, Any]], window_s: float | None = None) -> float:
    if window_s is not None:
        span = float(window_s)
    elif len(samples) >= 2:
        span = _sample_t(samples[-1]) - _sample_t(samples[0])
    else:
        span = 0.0
    if span <= 0:
        span = 1.0
    return round(span, 3)


def _dynamic(values: Sequence[float], times: Sequence[float], tau_s: float = GRAVITY_TAU_S) -> list[float]:
    """Remove a slow gravity baseline with a causal EMA (deterministic)."""
    if not values:
        return []
    gravity = values[0]
    out: list[float] = []
    prev_t = times[0]
    for i, (v, t) in enumerate(zip(values, times)):
        dt = max(0.0, t - prev_t)
        alpha = 1.0 - math.exp(-dt / tau_s) if dt > 0 else 0.0
        gravity = gravity + alpha * (v - gravity)
        out.append(v - gravity)
        prev_t = t
    return out


def _dynamic_series(samples: Sequence[Mapping[str, Any]]) -> tuple[list[float], list[float]]:
    """Return (total dynamic, horizontal dynamic) series aligned with samples."""
    times = [_sample_t(s) for s in samples]
    total = _dynamic([_magnitude(s) for s in samples], times)
    horiz = _dynamic([_horizontal(s) for s in samples], times)
    return total, horiz


def _detect_peaks(
    samples: Sequence[Mapping[str, Any]],
    *,
    threshold_g: float = STEP_THRESHOLD_G,
    refractory_s: float = STEP_REFRACTORY_S,
) -> tuple[list[int], list[float]]:
    """Local maxima of the dynamic magnitude with a refractory period.

    Returns (indices of accepted peaks, dynamic series).
    """
    dyn, _ = _dynamic_series(samples)
    peaks: list[int] = []
    last_t: float | None = None
    for i in range(1, len(samples) - 1):
        if dyn[i] <= threshold_g:
            continue
        if not (dyn[i] >= dyn[i - 1] and dyn[i] > dyn[i + 1]):
            continue
        t = _sample_t(samples[i])
        if last_t is not None and (t - last_t) < refractory_s:
            continue
        peaks.append(i)
        last_t = t
    return peaks, dyn


def _rms(values: Sequence[float]) -> float:
    if not values:
        return 0.0
    return math.sqrt(sum(v * v for v in values) / len(values))


def _clamp(value: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, value))


# ---------------------------------------------------------------------------
# Gait window summary (RF35)
# ---------------------------------------------------------------------------

def analyze_gait(
    samples: Sequence[Mapping[str, Any]],
    *,
    window_s: float | None = None,
) -> dict[str, Any]:
    """Steps candidate, cadence, regularity band and oscillation index."""
    ordered = _ordered(samples)
    span = _window_span(ordered, window_s)
    peaks, dyn = _detect_peaks(ordered)
    times = [_sample_t(ordered[i]) for i in peaks]
    intervals = [b - a for a, b in zip(times, times[1:])]

    if intervals:
        median_iv = statistics.median(intervals)
        cadence = 60.0 / median_iv if median_iv > 0 else 0.0
    elif len(peaks) == 1:
        cadence = 60.0 / span
    else:
        cadence = 0.0
    cadence = _clamp(cadence, 0.0, 300.0)

    if len(intervals) < 2:
        regularity = "LOW"
    else:
        mean_iv = statistics.fmean(intervals)
        sd = statistics.pstdev(intervals)
        cv = sd / mean_iv if mean_iv > 0 else 1.0
        if cv <= REGULARITY_HIGH_CV:
            regularity = "HIGH"
        elif cv <= REGULARITY_MEDIUM_CV:
            regularity = "MEDIUM"
        else:
            regularity = "LOW"

    _, horiz = _dynamic_series(ordered)
    rms_tot = _rms(dyn)
    rms_h = _rms(horiz)
    if rms_tot < 1e-9 and rms_h < 1e-9:
        osc = 0.0
    else:
        osc = _clamp(rms_h / (rms_h + rms_tot), 0.0, 1.0)

    return {
        "steps_candidate": len(peaks),
        "cadence_spm": round(cadence, 1),
        "regularity_band": regularity,
        "oscillation_index": round(osc, 3),
        "window_s": span,
        "candidate": True,
    }


def gait_summary_event(
    samples: Sequence[Mapping[str, Any]],
    refs: Sequence[str],
    *,
    observed_at: str,
    sequence: int,
    **envelope_kwargs: Any,
) -> dict[str, Any]:
    """Build a GAIT_WINDOW_SUMMARY event (envelope v2) from an IMU window."""
    features = analyze_gait(samples)
    return build_event(
        "GAIT_WINDOW_SUMMARY",
        features,
        list(refs),
        observed_at=observed_at,
        sequence=sequence,
        **envelope_kwargs,
    )


# ---------------------------------------------------------------------------
# Stumble candidate (RF35)
# ---------------------------------------------------------------------------

def analyze_stumble(
    samples: Sequence[Mapping[str, Any]],
    *,
    window_s: float | None = None,
) -> dict[str, Any] | None:
    """Return STUMBLE_CANDIDATE features, or None when no pattern is present.

    Patterns are non-clinical candidate heuristics: ASYMMETRY (alternating step
    intervals), PAUSE (a long gap between steps), OSCILLATION (high horizontal
    oscillation index). Always a candidate; never a diagnosis.
    """
    ordered = _ordered(samples)
    span = _window_span(ordered, window_s)
    peaks, _ = _detect_peaks(ordered)
    if len(peaks) < 3:
        return None
    times = [_sample_t(ordered[i]) for i in peaks]
    intervals = [b - a for a, b in zip(times, times[1:])]
    if not intervals:
        return None
    median_iv = statistics.median(intervals)

    pause_count = sum(
        1 for iv in intervals if iv > STUMBLE_PAUSE_MIN_S and iv > STUMBLE_PAUSE_FACTOR * median_iv
    )

    asym_count = 0
    asym_ratio = 0.0
    if len(intervals) >= 4:
        odd = intervals[0::2]
        even = intervals[1::2]
        mean_odd = statistics.fmean(odd)
        mean_even = statistics.fmean(even)
        overall = statistics.fmean(intervals)
        if overall > 0:
            asym_ratio = abs(mean_odd - mean_even) / overall
        if asym_ratio > STUMBLE_ASYMMETRY_REL:
            asym_count = sum(
                1 for iv in intervals if median_iv > 0 and abs(iv - median_iv) / median_iv > STUMBLE_ASYMMETRY_REL
            )
            asym_count = max(1, asym_count)

    gait = analyze_gait(ordered, window_s=span)
    osc_count = 1 if float(gait["oscillation_index"]) >= STUMBLE_OSCILLATION_MIN and len(peaks) >= 2 else 0

    if pause_count > 0:
        pattern, count = "PAUSE", pause_count
    elif asym_count > 0:
        pattern, count = "ASYMMETRY", asym_count
    elif osc_count > 0:
        pattern, count = "OSCILLATION", osc_count
    else:
        return None

    if count >= 3:
        confidence = "HIGH"
    elif count == 2:
        confidence = "MEDIUM"
    else:
        confidence = "LOW"

    return {
        "pattern": pattern,
        "candidate_count": int(min(count, 1000)),
        "window_s": span,
        "confidence_band": confidence,
        "candidate": True,
    }


def stumble_candidate_event(
    samples: Sequence[Mapping[str, Any]],
    refs: Sequence[str],
    *,
    observed_at: str,
    sequence: int,
    **envelope_kwargs: Any,
) -> dict[str, Any] | None:
    """Build a STUMBLE_CANDIDATE event, or None when no candidate is detected."""
    features = analyze_stumble(samples)
    if features is None:
        return None
    return build_event(
        "STUMBLE_CANDIDATE",
        features,
        list(refs),
        observed_at=observed_at,
        sequence=sequence,
        **envelope_kwargs,
    )


# ---------------------------------------------------------------------------
# Stairs candidate (RF34)
# ---------------------------------------------------------------------------

def _pressure_to_altitude_m(pressure_hpa: float) -> float:
    return 44330.0 * (1.0 - (pressure_hpa / 1013.25) ** (1.0 / 5.255))


def _barometric_delta_m(ordered: Sequence[Mapping[str, Any]]) -> float | None:
    pressures = [
        float(s["pressure_hpa"])
        for s in ordered
        if s.get("pressure_hpa") is not None
    ]
    if len(pressures) < 2:
        return None
    head = pressures[: min(5, len(pressures))]
    tail = pressures[-min(5, len(pressures)) :]
    delta = _pressure_to_altitude_m(statistics.fmean(tail)) - _pressure_to_altitude_m(
        statistics.fmean(head)
    )
    return round(_clamp(delta, -200.0, 200.0), 2)


def analyze_stairs(
    samples: Sequence[Mapping[str, Any]],
    *,
    window_s: float | None = None,
    flight_m: float = STAIR_FLIGHT_M,
) -> dict[str, Any] | None:
    """Return STAIR_CANDIDATE features, or None when evidence is insufficient.

    With barometer: a pressure-derived altitude change >= 1.5 m gives direction
    (pressure drop = UP) and flights candidate; accel confirmation raises the
    confidence band. Without barometer: conservative ACCEL_ONLY, LOW confidence,
    direction UNKNOWN, flights_candidate 0, barometric_delta_m null — and only
    when the accel pattern is strongly stair-like; otherwise no candidate.
    """
    ordered = _ordered(samples)
    span = _window_span(ordered, window_s)
    baro_delta = _barometric_delta_m(ordered)
    has_baro = baro_delta is not None

    peaks, dyn = _detect_peaks(ordered)
    gait = analyze_gait(ordered, window_s=span)
    amps = [dyn[i] for i in peaks]
    median_amp = statistics.median(amps) if amps else 0.0
    cadence = float(gait["cadence_spm"])
    accel_stair_like = (
        len(peaks) >= STAIR_ACCEL_MIN_STEPS
        and STAIR_ACCEL_CADENCE_RANGE[0] <= cadence <= STAIR_ACCEL_CADENCE_RANGE[1]
        and median_amp >= STAIR_ACCEL_MIN_AMP_G
        and gait["regularity_band"] != "LOW"
    )

    if has_baro:
        assert baro_delta is not None
        if baro_delta >= STAIR_BARO_MIN_M:
            direction = "UP"
        elif baro_delta <= -STAIR_BARO_MIN_M:
            direction = "DOWN"
        else:
            return None
        flights = int(_clamp(round(abs(baro_delta) / flight_m), 1, 20))
        if accel_stair_like:
            basis = "ACCEL+BARO"
            if abs(baro_delta) >= 6.0:
                confidence = "HIGH"
            elif abs(baro_delta) >= 2.5:
                confidence = "MEDIUM"
            else:
                confidence = "LOW"
        else:
            basis = "BARO_ONLY"
            confidence = "LOW"
        return {
            "direction": direction,
            "flights_candidate": flights,
            "barometric_delta_m": baro_delta,
            "window_s": span,
            "sensor_basis": basis,
            "confidence_band": confidence,
            "candidate": True,
        }

    if accel_stair_like:
        return {
            "direction": "UNKNOWN",
            "flights_candidate": 0,
            "barometric_delta_m": None,
            "window_s": span,
            "sensor_basis": "ACCEL_ONLY",
            "confidence_band": "LOW",
            "candidate": True,
        }
    return None


def stair_candidate_event(
    samples: Sequence[Mapping[str, Any]],
    refs: Sequence[str],
    *,
    observed_at: str,
    sequence: int,
    **envelope_kwargs: Any,
) -> dict[str, Any] | None:
    """Build a STAIR_CANDIDATE event, or None when no candidate is detected."""
    features = analyze_stairs(samples)
    if features is None:
        return None
    return build_event(
        "STAIR_CANDIDATE",
        features,
        list(refs),
        observed_at=observed_at,
        sequence=sequence,
        **envelope_kwargs,
    )


# ---------------------------------------------------------------------------
# Activity segments (RF35) with dedup
# ---------------------------------------------------------------------------

def _classify_window(samples: Sequence[Mapping[str, Any]]) -> tuple[str, int]:
    ordered = _ordered(samples)
    gait = analyze_gait(ordered)
    steps = int(gait["steps_candidate"])
    if steps >= 3:
        if analyze_stairs(ordered) is not None:
            return "STAIRS_CANDIDATE", steps
        return "WALKING", steps
    if steps == 0:
        _, dyn = _dynamic_series(ordered)
        if _rms(dyn) < STILL_MOTION_RMS_G:
            return "STILL", 0
    return "UNKNOWN", steps


def activity_segments(
    windows: Sequence[Mapping[str, Any]],
) -> list[dict[str, Any]]:
    """Classify IMU windows into activity segments, deduplicated.

    Each window dict must carry ``samples`` and either ``event_id`` or ``refs``
    (non-empty source event_ids). Dedup rules:
    - idempotent by (session_id, event_id) / window key;
    - overlapping time ranges from the same stream/device are skipped, so the
      same physical activity is never double counted;
    - steps_candidate is taken from each accepted window exactly once.
    """
    seen_keys: set[tuple[str, str]] = set()
    accepted_ranges: dict[str, list[tuple[float, float]]] = {}
    segments: list[dict[str, Any]] = []

    for w in windows:
        samples = list(w.get("samples", []))
        if not samples:
            raise ValueError("window has no samples")
        ordered = _ordered(samples)
        t0 = _sample_t(ordered[0])
        t1 = _sample_t(ordered[-1])
        session = str(w.get("session_id", ""))
        event_id = w.get("event_id") or w.get("key") or w.get("window_id")
        if event_id is None:
            refs_raw = w.get("refs")
            if not refs_raw:
                raise ValueError("window must carry event_id/key or non-empty refs")
            event_id = str(refs_raw[0])
        event_id = str(event_id)
        key = (session, event_id)
        if key in seen_keys:
            continue
        seen_keys.add(key)

        stream = str(w.get("stream_id") or w.get("device_id") or session)
        ranges = accepted_ranges.setdefault(stream, [])
        overlaps = any(t0 < prev_t1 - 1e-6 and t1 > prev_t0 + 1e-6 for prev_t0, prev_t1 in ranges)
        if overlaps:
            continue
        ranges.append((t0, t1))

        activity, steps = _classify_window(ordered)
        span = _window_span(ordered, w.get("duration_s"))
        refs_raw = w.get("refs")
        if refs_raw:
            refs = [str(r) for r in refs_raw]
        else:
            refs = [event_id]
        segments.append(
            {
                "activity": activity,
                "duration_s": span,
                "steps_candidate": steps,
                "candidate": True,
                "key": event_id,
                "refs": refs,
                "subject_ref": w.get("subject_ref"),
                "session_id": w.get("session_id"),
                "device_id": w.get("device_id"),
                "observed_at": w.get("observed_at"),
                "t0": t0,
                "t1": t1,
            }
        )
    return segments


def activity_segment_events(
    windows: Sequence[Mapping[str, Any]],
    *,
    observed_at: str,
    sequence: int,
    **envelope_kwargs: Any,
) -> list[dict[str, Any]]:
    """Build deduplicated ACTIVITY_SEGMENT events (envelope v2)."""
    events: list[dict[str, Any]] = []
    for i, seg in enumerate(activity_segments(windows)):
        features: dict[str, Any] = {
            "activity": seg["activity"],
            "duration_s": seg["duration_s"],
            "steps_candidate": seg["steps_candidate"],
            "candidate": True,
        }
        events.append(
            build_event(
                "ACTIVITY_SEGMENT",
                features,
                seg["refs"],
                observed_at=seg.get("observed_at") or observed_at,
                sequence=sequence + i,
                **envelope_kwargs,
            )
        )
    return events


# ---------------------------------------------------------------------------
# Individual baseline and trends (RF36)
# ---------------------------------------------------------------------------

def _record_features(record: Mapping[str, Any]) -> Mapping[str, Any]:
    feats = record.get("features")
    return feats if isinstance(feats, Mapping) else record


def baseline_for_subject(
    records: Iterable[Mapping[str, Any]],
    subject_ref: str,
    *,
    session_id: str | None = None,
) -> dict[str, Any] | None:
    """Individual baseline using ONLY records of ``subject_ref``.

    Optionally restrict further to a single session. Never mixes subjects and
    never compares to a population. Returns None if no same-subject record.
    """
    selected: list[Mapping[str, Any]] = []
    for rec in records:
        if rec.get("subject_ref") != subject_ref:
            continue
        if session_id is not None and rec.get("session_id") != session_id:
            continue
        selected.append(rec)
    if not selected:
        return None

    sessions = {rec.get("session_id") for rec in selected if rec.get("session_id") is not None}
    metrics: dict[str, float | None] = {}
    for metric in BASELINE_METRICS:
        values: list[float] = []
        for rec in selected:
            feats = _record_features(rec)
            val = feats.get(metric)
            if isinstance(val, (int, float)) and not isinstance(val, bool):
                values.append(float(val))
        metrics[metric] = round(statistics.fmean(values), 3) if values else None

    return {
        "subject_ref": subject_ref,
        "session_id": session_id,
        "basis": "same_subject_only",
        "windows": len(selected),
        "sessions": len(sessions),
        "metrics": metrics,
        "candidate": True,
        "rule_version": RULE_VERSION,
    }


def mobility_trend(
    baseline: Mapping[str, Any] | None,
    current_features: Mapping[str, Any],
    *,
    subject_ref: str,
    metric: str = "cadence_spm",
    threshold_rel: float = 0.05,
) -> dict[str, Any] | None:
    """Candidate trend of ``metric`` against the same subject's own baseline.

    Raises ValueError if the baseline belongs to a different subject. Never a
    population comparison and never a diagnosis.
    """
    if baseline is None:
        return None
    if baseline.get("subject_ref") != subject_ref:
        raise ValueError("baseline belongs to a different subject; cross-subject comparison forbidden")
    if metric not in BASELINE_METRICS:
        raise ValueError(f"unsupported baseline metric: {metric!r}")
    base_val = (baseline.get("metrics") or {}).get(metric)
    cur_val = current_features.get(metric)
    if base_val is None or cur_val is None or isinstance(cur_val, bool):
        return None
    if not isinstance(cur_val, (int, float)):
        return None
    base_f = float(base_val)
    cur_f = float(cur_val)
    delta = cur_f - base_f
    if base_f == 0:
        direction = "STABLE" if abs(delta) < 1e-9 else ("UP" if delta > 0 else "DOWN")
    elif abs(delta) / abs(base_f) <= threshold_rel:
        direction = "STABLE"
    else:
        direction = "UP" if delta > 0 else "DOWN"
    return {
        "subject_ref": subject_ref,
        "metric": metric,
        "baseline_value": round(base_f, 3),
        "current_value": round(cur_f, 3),
        "delta": round(delta, 3),
        "direction": direction,
        "basis": "same_subject_only",
        "observation": "candidate observation from same-subject sessions; experimental",
        "candidate": True,
        "rule_version": RULE_VERSION,
    }
