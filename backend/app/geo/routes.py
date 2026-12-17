"""Comparação determinística de trajetos (distância, inclinação, escadas mapeadas).

Somente fixtures SINTÉTICAS (sem provedor externo, sem rede). Dados com proveniência
diferente de ``SYNTHETIC`` são recusados até aprovação do PO (Q11). Regra: ``geo-rules-v1``.
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from typing import Any

from .config import (
    RULE_VERSION,
    GeoInvalidInputError,
    GeoProvenanceRejectedError,
    reject_continuous_mode,
    require_enabled,
    validate_consent,
)

EARTH_RADIUS_M = 6_371_008.8
SAME_POINT_TOLERANCE_M = 1.0
SAME_ROUTE_TOLERANCE_M = 0.01

_ROUND = 3


def _round(value: float) -> float:
    return round(float(value), _ROUND)


def _validate_point(point: Any, frame: str) -> tuple[float, float, float]:
    if not isinstance(point, Mapping):
        raise GeoInvalidInputError("Ponto deve ser um objeto {lat, lon, ele_m?} ou {x_m, y_m, z_m}.")
    if frame == "WGS84":
        lat, lon = point.get("lat"), point.get("lon")
        if not isinstance(lat, (int, float)) or not isinstance(lon, (int, float)):
            raise GeoInvalidInputError("Ponto WGS84 exige lat e lon numéricos.")
        if not (-90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0):
            raise GeoInvalidInputError("lat/lon fora de faixa.")
        ele = point.get("ele_m", 0.0)
        if not isinstance(ele, (int, float)):
            raise GeoInvalidInputError("ele_m deve ser numérico.")
        return float(lat), float(lon), float(ele)
    if frame == "ENU":
        x, y, z = point.get("x_m"), point.get("y_m"), point.get("z_m")
        if not all(isinstance(v, (int, float)) for v in (x, y, z)):
            raise GeoInvalidInputError("Ponto ENU exige x_m, y_m e z_m numéricos.")
        return float(x), float(y), float(z)
    raise GeoInvalidInputError(f"Frame não suportado: {frame!r} (use WGS84 ou ENU).")


def _haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * EARTH_RADIUS_M * math.asin(min(1.0, math.sqrt(a)))


def _horizontal_m(a: tuple[float, float, float], b: tuple[float, float, float], frame: str) -> float:
    if frame == "WGS84":
        return _haversine_m(a[0], a[1], b[0], b[1])
    return math.hypot(b[0] - a[0], b[1] - a[1])


def _validate_route(route: Any) -> tuple[str, list[tuple[float, float, float]], list[dict[str, Any]]]:
    if not isinstance(route, Mapping):
        raise GeoInvalidInputError("Trajeto deve ser um objeto.")
    provenance = route.get("provenance")
    if provenance != "SYNTHETIC":
        raise GeoProvenanceRejectedError(
            "Somente dados SYNTHETIC são aceitos até aprovação do PO (Q11); "
            f"proveniência recebida: {provenance!r}."
        )
    frame = route.get("frame", "WGS84")
    points_raw = route.get("points")
    if not isinstance(points_raw, Sequence) or isinstance(points_raw, (str, bytes)):
        raise GeoInvalidInputError("Trajeto exige lista 'points'.")
    if len(points_raw) < 2:
        raise GeoInvalidInputError("Trajeto exige ao menos 2 pontos.")
    points = [_validate_point(p, frame) for p in points_raw]
    stairs_raw = route.get("stairs", [])
    if not isinstance(stairs_raw, Sequence) or isinstance(stairs_raw, (str, bytes)):
        raise GeoInvalidInputError("'stairs' deve ser lista de segmentos mapeados.")
    stairs: list[dict[str, Any]] = []
    n = len(points)
    for seg in stairs_raw:
        if not isinstance(seg, Mapping):
            raise GeoInvalidInputError("Segmento de escada deve ser um objeto.")
        start, end = seg.get("start_index"), seg.get("end_index")
        if not isinstance(start, int) or not isinstance(end, int) or not (0 <= start < end < n):
            raise GeoInvalidInputError("Segmento de escada exige 0 <= start_index < end_index < len(points).")
        steps = seg.get("steps")
        if steps is not None and (not isinstance(steps, int) or steps < 0):
            raise GeoInvalidInputError("'steps' deve ser inteiro >= 0 ou ausente.")
        direction = seg.get("direction", "unknown")
        if direction not in ("up", "down", "unknown"):
            raise GeoInvalidInputError("'direction' deve ser up, down ou unknown.")
        stairs.append(
            {
                "start_index": start,
                "end_index": end,
                "steps": steps,
                "direction": direction,
            }
        )
    stairs.sort(key=lambda s: (s["start_index"], s["end_index"]))
    return frame, points, stairs


def summarize_route(route: Mapping[str, Any]) -> dict[str, Any]:
    """Métricas determinísticas de um trajeto sintético (sem consentimento/rede)."""
    frame, points, stairs = _validate_route(route)
    horizontal_total = 0.0
    distance_3d_total = 0.0
    ascent = 0.0
    descent = 0.0
    max_incline_pct = 0.0
    for a, b in zip(points, points[1:]):
        h = _horizontal_m(a, b, frame)
        dz = b[2] - a[2]
        horizontal_total += h
        distance_3d_total += math.hypot(h, dz)
        if dz > 0:
            ascent += dz
        elif dz < 0:
            descent += -dz
        if h > 0:
            max_incline_pct = max(max_incline_pct, abs(dz) / h * 100.0)
    avg_incline_pct = (ascent - descent) / horizontal_total * 100.0 if horizontal_total > 0 else 0.0
    total_steps = sum(s["steps"] for s in stairs if s["steps"] is not None)
    steps_known = any(s["steps"] is not None for s in stairs)
    return {
        "frame": frame,
        "provenance": "SYNTHETIC",
        "point_count": len(points),
        "horizontal_distance_m": _round(horizontal_total),
        "distance_m": _round(distance_3d_total),
        "ascent_m": _round(ascent),
        "descent_m": _round(descent),
        "avg_incline_pct": _round(avg_incline_pct),
        "max_incline_pct": _round(max_incline_pct),
        "stairs": {
            "segment_count": len(stairs),
            "total_steps": total_steps if steps_known else None,
            "segments": stairs,
        },
        "start": [_round(points[0][0]), _round(points[0][1]), _round(points[0][2])],
        "end": [_round(points[-1][0]), _round(points[-1][1]), _round(points[-1][2])],
    }


def _relation(
    frame_a: str,
    pts_a: list[tuple[float, float, float]],
    frame_b: str,
    pts_b: list[tuple[float, float, float]],
) -> str:
    if frame_a != frame_b:
        return "different"
    same_points = len(pts_a) == len(pts_b) and all(
        _horizontal_m(a, b, frame_a) <= SAME_ROUTE_TOLERANCE_M and abs(a[2] - b[2]) <= SAME_ROUTE_TOLERANCE_M
        for a, b in zip(pts_a, pts_b)
    )
    if same_points:
        return "same"
    start_close = _horizontal_m(pts_a[0], pts_b[0], frame_a) <= SAME_POINT_TOLERANCE_M
    end_close = _horizontal_m(pts_a[-1], pts_b[-1], frame_a) <= SAME_POINT_TOLERANCE_M
    if start_close and end_close:
        return "alternative"
    return "different"


def compare_routes(
    route_a: Mapping[str, Any],
    route_b: Mapping[str, Any],
    *,
    consent: Any,
    mode: str = "one_shot",
    env: Mapping[str, str] | None = None,
) -> dict[str, Any]:
    """Compara dois trajetos SINTÉTICOS (pontual, com consentimento explícito).

    Retorna dict determinístico com ``rule_version = geo-rules-v1`` e proveniência
    ``SYNTHETIC``. Recusa: flag desligada, consentimento ausente, modo contínuo e dados
    não sintéticos.
    """
    require_enabled(env)
    consent_norm = validate_consent(consent)
    reject_continuous_mode(mode)
    frame_a, pts_a, _ = _validate_route(route_a)
    frame_b, pts_b, _ = _validate_route(route_b)
    summary_a = summarize_route(route_a)
    summary_b = summarize_route(route_b)
    relation = _relation(frame_a, pts_a, frame_b, pts_b)
    steps_a = summary_a["stairs"]["total_steps"]
    steps_b = summary_b["stairs"]["total_steps"]
    return {
        "rule_version": RULE_VERSION,
        "provenance": "SYNTHETIC",
        "mode": "one_shot",
        "consent": consent_norm,
        "relation": relation,
        "route_a": summary_a,
        "route_b": summary_b,
        "delta": {
            "distance_m": _round(summary_b["distance_m"] - summary_a["distance_m"]),
            "ascent_m": _round(summary_b["ascent_m"] - summary_a["ascent_m"]),
            "max_incline_pct": _round(
                summary_b["max_incline_pct"] - summary_a["max_incline_pct"]
            ),
            "stairs_segments": summary_b["stairs"]["segment_count"]
            - summary_a["stairs"]["segment_count"],
            "stairs_total_steps": (steps_b - steps_a)
            if steps_a is not None and steps_b is not None
            else None,
        },
        "note": (
            "Comparação determinística sobre fixtures SINTÉTICAS; não representa "
            "localização real nem rota validada em campo (HV-14 pendente; Q11 pendente)."
        ),
    }
