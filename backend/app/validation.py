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

@dataclass(frozen=True)
class ImuSpec:
    source: str
    kinds: frozenset[str]
    magnitude_min_ms2: float
    angular_velocity_min_rad_s: float


# Limiares espelham web/src/imu/imu.ts (IMU_THRESHOLDS). Engenharia, não clínicos.
IMU_DETECTORS: dict[str, ImuSpec] = {
    "imu-rules-v1": ImuSpec(
        source="IMU",
        kinds=frozenset({"POSSIBLE_IMPACT_TRANSITION", "NO_IMPACT_OBSERVED", "POSSIBLE_IMPACT"}),
        magnitude_min_ms2=25.0,
        angular_velocity_min_rad_s=3.0,
    ),
}

# Tipo de evidência → fontes que podem emiti-lo.
KIND_SOURCES = {
    "POSSIBLE_POSTURE_TRANSITION": {"VISION"},
    "POSSIBLE_IMPACT_TRANSITION": {"IMU"},
    "NO_IMPACT_OBSERVED": {"IMU"},
    "POSSIBLE_IMPACT": {"IMU"},
}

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
    imu_spec = IMU_DETECTORS.get(ev.detector_version)
    if spec is None and imu_spec is None:
        v.append(f"unknown_detector_version:{ev.detector_version}")
    elif spec is not None and (spec.source != ev.source or ev.kind not in spec.kinds):
        v.append(f"detector_incompatible:{ev.detector_version}")
    elif imu_spec is not None and (imu_spec.source != ev.source or ev.kind not in imu_spec.kinds):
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

    # 7. features IMU coerentes com imu-rules-v1 (RF06/RF07)
    if ev.source == "IMU" and imu_spec is not None and ev.kind == "POSSIBLE_IMPACT":
        # Envelope do contrato de hardware (contracts/imu-evidence.v1.json): placa/firmware
        # ainda não validados; só o formato/coerência básica é aceito aqui.
        boot = f.get("boot_id")
        if not isinstance(boot, str) or not boot:
            v.append("feature_missing_or_invalid:boot_id")
        if f.get("clock_state") not in {"SYNCED", "UNSYNCED", "UNKNOWN"}:
            v.append("feature_invalid:clock_state")
        if f.get("accel_unit") not in {"g", "m/s2"}:
            v.append("feature_invalid:accel_unit")
        window = _num(f, "window_s", v)
        rate = _num(f, "sample_rate_hz", v)
        peak = _num(f, "peak_accel_g", v)
        free_fall = _num(f, "free_fall_s", v)
        still = _num(f, "post_impact_still_s", v)
        orient = _num(f, "orientation_change_deg", v)
        if window is not None and window <= 0:
            v.append("feature_inconsistent:window_s")
        if rate is not None and not (0 < rate <= 1000):
            v.append("feature_inconsistent:sample_rate_hz")
        if peak is not None and peak < 0:
            v.append("feature_inconsistent:peak_accel_g")
        if free_fall is not None and free_fall < 0:
            v.append("feature_inconsistent:free_fall_s")
        if still is not None and still < 0:
            v.append("feature_inconsistent:post_impact_still_s")
        if orient is not None and not (0 <= orient <= 180):
            v.append("feature_inconsistent:orientation_change_deg")
        if ev.quality.state != "VALID":
            v.append("candidate_requires_valid_quality")
    elif ev.source == "IMU" and imu_spec is not None:
        unit = f.get("unit_normalization")
        if unit not in {"SI", "unknown"}:
            v.append("feature_invalid:unit_normalization")
        rate = _num(f, "sampling_rate_hz", v)
        window = _num(f, "window_s", v)
        mag = _num(f, "magnitude_peak_ms2", v)
        ang = _num(f, "angular_velocity_peak_rad_s", v)
        energy = _num(f, "energy", v)
        _num(f, "recovery_s", v)
        if ev.quality.state != "VALID":
            # Janela inválida (gap/unidade desconhecida) é aceita como registro com motivo (RF07);
            # os números podem vir zerados porque não há janela válida.
            if ev.kind != "NO_IMPACT_OBSERVED":
                v.append("invalid_window_must_be_observation_only")
        else:
            if rate is not None and not (0 < rate <= 1000):
                v.append("feature_inconsistent:sampling_rate_hz")
            if window is not None and window <= 0:
                v.append("feature_inconsistent:window_s")
            if mag is not None and mag < 0:
                v.append("feature_inconsistent:magnitude_peak_ms2")
            if ang is not None and ang < 0:
                v.append("feature_inconsistent:angular_velocity_peak_rad_s")
            if energy is not None and energy < 0:
                v.append("feature_inconsistent:energy")
            if unit == "unknown":
                v.append("feature_inconsistent:unit_normalization")
            elif mag is not None and ang is not None:
                if ev.kind == "POSSIBLE_IMPACT_TRANSITION":
                    if mag < imu_spec.magnitude_min_ms2 - _TOL:
                        v.append("feature_inconsistent:magnitude_peak_ms2")
                    if ang < imu_spec.angular_velocity_min_rad_s - _TOL:
                        v.append("feature_inconsistent:angular_velocity_peak_rad_s")
                elif ev.kind == "NO_IMPACT_OBSERVED":
                    if mag >= imu_spec.magnitude_min_ms2 + _TOL and ang >= imu_spec.angular_velocity_min_rad_s + _TOL:
                        v.append("feature_inconsistent:no_impact_but_above_thresholds")

    return v
