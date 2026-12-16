"""Validação SEMÂNTICA de evidências (evidence-validation-v1).

O Pydantic garante o formato (models.EvidenceIn). Aqui garantimos coerência:
fonte × tipo, detector conhecido, features obrigatórias coerentes com as regras
que a própria versão do detector declara, qualidade × motivos, tempo plausível,
modo de entrada × proveniência. Violações → 422 com lista de motivos.

Os limiares de cada versão de detector espelham o cliente (web/src/pose/detector.ts
DETECTOR_DEFAULTS). Mudou um limiar → nova versão do detector, nos dois lados.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta

from .models import EvidenceIn

VALIDATION_VERSION = "evidence-validation-v1"

MAX_FUTURE_SKEW = timedelta(minutes=5)
MAX_PAST_SKEW = timedelta(minutes=5)

KNOWN_QUALITY_RULES = {"quality-v1"}


@dataclass(frozen=True)
class DetectorSpec:
    source: str
    kinds: frozenset[str]
    horizontal_min_deg: float
    min_hip_drop_torso: float
    max_transition_s: float
    min_hold_s: float


DETECTORS: dict[str, DetectorSpec] = {
    "vision-rules-v1": DetectorSpec(
        source="VISION",
        kinds=frozenset({"POSSIBLE_POSTURE_TRANSITION"}),
        horizontal_min_deg=60,
        min_hip_drop_torso=0.5,
        max_transition_s=1.5,
        min_hold_s=1.0,
    ),
}

# Tipo de evidência → fontes que podem emiti-lo.
KIND_SOURCES = {"POSSIBLE_POSTURE_TRANSITION": {"VISION"}}

_TOL = 1e-6


def _num(features: dict, key: str, violations: list[str]) -> float | None:
    v = features.get(key)
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        violations.append(f"feature_missing_or_not_number:{key}")
        return None
    return float(v)


def validate_semantics(ev: EvidenceIn, *, session_created_at: datetime, now: datetime) -> list[str]:
    """Retorna a lista de violações (vazia = válida)."""
    v: list[str] = []

    # 1. fonte × tipo
    if ev.source not in KIND_SOURCES.get(ev.kind, set()):
        v.append(f"source_kind_mismatch:{ev.source}->{ev.kind}")

    # 2. detector conhecido e compatível
    spec = DETECTORS.get(ev.detector_version)
    if spec is None:
        v.append(f"unknown_detector_version:{ev.detector_version}")
    elif spec.source != ev.source or ev.kind not in spec.kinds:
        v.append(f"detector_incompatible:{ev.detector_version}")

    # 3. qualidade × motivos
    if ev.quality.state == "VALID" and ev.quality.reasons:
        v.append("quality_valid_with_failure_reasons")
    if ev.quality.state != "VALID" and not ev.quality.reasons:
        v.append("quality_not_valid_without_reasons")

    # 4. tempo plausível (relógio do servidor é a referência)
    if ev.observed_at > now + MAX_FUTURE_SKEW:
        v.append("observed_at_in_future")
    if ev.observed_at < session_created_at - MAX_PAST_SKEW:
        v.append("observed_at_before_session")

    # 5. modo de entrada × proveniência / tempo de mídia
    f = ev.features
    media = f.get("media_offset_s")
    if ev.input_mode == "LIVE":
        if media is not None:
            v.append("live_with_media_offset")
        if not ev.provenance_ref.startswith("live-"):
            v.append("live_provenance_mismatch")
    else:
        if isinstance(media, bool) or not isinstance(media, (int, float)) or media < 0:
            v.append("replay_requires_media_offset_s")
        if ev.input_mode == "SYNTHETIC" and not ev.provenance_ref.startswith("manifest:"):
            v.append("synthetic_requires_manifest_provenance")
        if ev.input_mode == "REPLAY" and not (
            ev.provenance_ref.startswith("manifest:") or ev.provenance_ref == "unverified-local-file"
        ):
            v.append("replay_provenance_unknown")

    # 6. features do tipo, coerentes com as regras declaradas pela versão do detector
    if ev.kind == "POSSIBLE_POSTURE_TRANSITION" and spec is not None and ev.source == "VISION":
        if f.get("trunk_orientation") != "near_horizontal":
            v.append("feature_invalid:trunk_orientation")
        if f.get("tracking_state") != "adequate":
            v.append("feature_invalid:tracking_state")
        if f.get("quality_rules") not in KNOWN_QUALITY_RULES:
            v.append("feature_invalid:quality_rules")
        incl = _num(f, "trunk_inclination_deg", v)
        drop = _num(f, "hip_drop_torso", v)
        trans = _num(f, "transition_s", v)
        hold = _num(f, "hold_s", v)
        if incl is not None and not (spec.horizontal_min_deg - _TOL <= incl <= 180):
            v.append("feature_inconsistent:trunk_inclination_deg")
        if drop is not None and drop < spec.min_hip_drop_torso - _TOL:
            v.append("feature_inconsistent:hip_drop_torso")
        if trans is not None and not (0 < trans <= spec.max_transition_s + _TOL):
            v.append("feature_inconsistent:transition_s")
        if hold is not None and hold < spec.min_hold_s - _TOL:
            v.append("feature_inconsistent:hold_s")
        # Evidência candidata só existe com tracking adequado.
        if ev.quality.state != "VALID":
            v.append("candidate_requires_valid_quality")

    return v
