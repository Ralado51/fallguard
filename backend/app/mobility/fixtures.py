"""Deterministic SYNTHETIC IMU fixtures for mobility rules.

All windows generated here are authored synthetic signals, labelled
``SYNTHETIC`` (provenance helper below). They are unit/integration test
fixtures only: they never prove real-world capture and are NOT a dataset.
No dataset is downloaded or bundled in the repository.
"""

from __future__ import annotations

import math
from typing import Any

SYNTHETIC_REF = "fixture-sintetica-mobilidade"


def synthetic_provenance(ref: str = SYNTHETIC_REF) -> dict[str, Any]:
    """Provenance block for synthetic mobility fixtures (envelope v2 shape)."""
    return {"mode": "SYNTHETIC", "ref": ref, "hardware_verified": False}


def _gaussian(t: float, center: float, sigma: float) -> float:
    z = (t - center) / sigma
    return math.exp(-0.5 * z * z)


def _render(
    peak_times: list[float],
    *,
    duration_s: float,
    hz: float,
    amplitude_g: float,
    horizontal_g: float,
    start_s: float = 0.0,
    pressure_start_hpa: float | None = None,
    pressure_end_hpa: float | None = None,
    pulse_sigma_s: float = 0.09,
) -> list[dict[str, float]]:
    n = int(round(duration_s * hz))
    samples: list[dict[str, float]] = []
    for i in range(n + 1):
        t_local = i / hz
        t = start_s + t_local
        dyn = 0.0
        for tp in peak_times:
            dyn += amplitude_g * _gaussian(t_local, tp, pulse_sigma_s)
        # Lateral sway at half the step frequency, small and deterministic.
        phase = 2.0 * math.pi * t_local * 0.8
        ax = horizontal_g * math.sin(phase)
        ay = horizontal_g * 0.5 * math.cos(phase * 0.5)
        az = 1.0 + dyn
        sample: dict[str, float] = {
            "t_s": round(t, 4),
            "ax": round(ax, 4),
            "ay": round(ay, 4),
            "az": round(az, 4),
        }
        if pressure_start_hpa is not None:
            if pressure_end_hpa is not None and duration_s > 0:
                frac = t_local / duration_s
                sample["pressure_hpa"] = round(
                    pressure_start_hpa + (pressure_end_hpa - pressure_start_hpa) * frac, 4
                )
            else:
                sample["pressure_hpa"] = round(pressure_start_hpa, 4)
        samples.append(sample)
    return samples


def _step_times(
    duration_s: float,
    cadence_spm: float,
    *,
    pause_at_s: float | None = None,
    pause_duration_s: float = 1.0,
    asymmetric: bool = False,
) -> list[float]:
    base_iv = 60.0 / cadence_spm
    times: list[float] = []
    t = min(0.5, base_iv)
    idx = 0
    while t < duration_s:
        if not (pause_at_s is not None and pause_at_s <= t < pause_at_s + pause_duration_s):
            times.append(t)
        if asymmetric:
            t += base_iv * (0.7 if idx % 2 == 0 else 1.3)
        else:
            t += base_iv
        idx += 1
    return times


def walking_window(
    *,
    duration_s: float = 10.0,
    cadence_spm: float = 110.0,
    hz: float = 50.0,
    amplitude_g: float = 0.22,
    horizontal_g: float = 0.06,
    start_s: float = 0.0,
    pause_at_s: float | None = None,
    pause_duration_s: float = 1.0,
    asymmetric: bool = False,
    pressure_start_hpa: float | None = None,
    pressure_end_hpa: float | None = None,
) -> list[dict[str, float]]:
    """Synthetic walking window (deterministic)."""
    peaks = _step_times(
        duration_s,
        cadence_spm,
        pause_at_s=pause_at_s,
        pause_duration_s=pause_duration_s,
        asymmetric=asymmetric,
    )
    return _render(
        peaks,
        duration_s=duration_s,
        hz=hz,
        amplitude_g=amplitude_g,
        horizontal_g=horizontal_g,
        start_s=start_s,
        pressure_start_hpa=pressure_start_hpa,
        pressure_end_hpa=pressure_end_hpa,
    )


def still_window(
    *,
    duration_s: float = 30.0,
    hz: float = 25.0,
    start_s: float = 0.0,
    noise_g: float = 0.002,
) -> list[dict[str, float]]:
    """Synthetic stillness window with tiny deterministic sensor noise."""
    n = int(round(duration_s * hz))
    samples: list[dict[str, float]] = []
    for i in range(n + 1):
        t_local = i / hz
        t = start_s + t_local
        ax = noise_g * math.sin(2.0 * math.pi * 0.3 * t_local)
        ay = noise_g * math.cos(2.0 * math.pi * 0.2 * t_local)
        az = 1.0 + noise_g * math.sin(2.0 * math.pi * 0.1 * t_local)
        samples.append(
            {"t_s": round(t, 4), "ax": round(ax, 5), "ay": round(ay, 5), "az": round(az, 5)}
        )
    return samples


def stairs_window(
    *,
    duration_s: float = 12.0,
    cadence_spm: float = 100.0,
    hz: float = 50.0,
    amplitude_g: float = 0.45,
    horizontal_g: float = 0.04,
    start_s: float = 0.0,
    direction: str = "UP",
    flights: float = 2.0,
    baro: bool = True,
    pressure_hpa: float = 1013.25,
) -> list[dict[str, float]]:
    """Synthetic stair-climbing/descending window (deterministic).

    With ``baro=True`` a linear pressure trend corresponds to ``flights``
    flights of 3 m (UP => pressure drops, DOWN => pressure rises).
    """
    peaks = _step_times(duration_s, cadence_spm)
    pressure_end: float | None = None
    if baro:
        delta_h_m = 3.0 * flights * (1.0 if direction == "UP" else -1.0)
        # 1 hPa ~= 8.4 m near sea level; ascent lowers pressure.
        pressure_end = pressure_hpa - delta_h_m / 8.4
    return _render(
        peaks,
        duration_s=duration_s,
        hz=hz,
        amplitude_g=amplitude_g,
        horizontal_g=horizontal_g,
        start_s=start_s,
        pressure_start_hpa=pressure_hpa if baro else None,
        pressure_end_hpa=pressure_end,
    )
