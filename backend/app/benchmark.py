"""Benchmark mínimo e reprodutível (RF26; PRD §9.2).

AVISO: os cenários são SINTÉTICOS e autorais (`benchmark_scenarios.v1.json`). Não há dataset
licenciado nem participantes reais; os números medem apenas a coerência das regras
determinísticas sobre essas fixtures e NÃO são desempenho clínico nem validação em humanos.

Determinístico: mesma fixture + mesmo código → mesmo relatório. Sem números inventados:
métricas derivadas de contagens (TP/FP/FN/TN); denominador zero → null.

Uso:
    cd backend && uv run python -m app.benchmark [arquivo_de_saida.json]
"""

from __future__ import annotations

import hashlib
import json
import os
import subprocess
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path

from .fusion import FUSION_RULES_VERSION, FUSION_WINDOW_S, assess as fusion_assess
from .models import EvidenceIn
from .validation import DETECTORS, IMU_DETECTORS, VALIDATION_VERSION, validate_semantics

BENCHMARK_VERSION = "benchmark-v1"
SCENARIOS_FILE = Path(__file__).with_name("benchmark_scenarios.v1.json")
T0 = datetime(2026, 12, 16, 12, 0, 0, tzinfo=UTC)


def _file_sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _commit() -> str:
    env = os.environ.get("FG_GIT_COMMIT")
    if env:
        return env
    try:
        root = Path(__file__).resolve().parents[2]
        out = subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=root, capture_output=True, text=True, timeout=5)
        return out.stdout.strip() if out.returncode == 0 and out.stdout.strip() else "unknown"
    except Exception:
        return "unknown"


def _make_vision(scenario: dict, session_id: str, subject_ref: str, manifest_ref: str) -> EvidenceIn | None:
    v = scenario.get("vision")
    if not v or not v.get("candidate"):
        return None
    return EvidenceIn.model_validate(
        {
            "schema_version": "1.0",
            "event_id": f"{scenario['id']}-vision",
            "session_id": session_id,
            "subject_ref": subject_ref,
            "source": "VISION",
            "input_mode": "SYNTHETIC",
            "source_id": "synthetic-benchmark-scenarios-v1",
            "observed_at": T0 + timedelta(seconds=float(scenario.get("vision_offset_s", 0.0))),
            "sequence": 1,
            "quality": {"state": "VALID", "reasons": []},
            "kind": "POSSIBLE_POSTURE_TRANSITION",
            "features": {
                "trunk_orientation": "near_horizontal",
                "tracking_state": "adequate",
                "trunk_inclination_deg": 84.2,
                "hip_drop_torso": 1.07,
                "transition_s": 0.6,
                "hold_s": 1.0,
                "media_offset_s": 0.0,
                "quality_rules": "quality-v1",
            },
            "detector_version": "vision-rules-v1",
            "provenance_ref": manifest_ref,
        }
    )


def _make_imu(scenario: dict, session_id: str, subject_ref: str, manifest_ref: str) -> EvidenceIn | None:
    spec = scenario.get("imu")
    if not spec:
        return None
    kind = spec["kind"]
    base = {
        "schema_version": "1.0",
        "event_id": f"{scenario['id']}-imu",
        "session_id": session_id,
        "subject_ref": subject_ref,
        "source": "IMU",
        "input_mode": "SYNTHETIC",
        "source_id": "synthetic-benchmark-scenarios-v1",
        "observed_at": T0 + timedelta(seconds=float(spec.get("offset_s", 0.0))),
        "sequence": 1,
        "detector_version": "imu-rules-v1",
        "provenance_ref": manifest_ref,
    }
    if kind == "INVALID_WINDOW":
        base.update(
            quality={"state": "INVALID", "reasons": ["gap_exceeds_max:0.600s"]},
            kind="NO_IMPACT_OBSERVED",
            features={
                "unit_normalization": "SI",
                "sampling_rate_hz": 0.0,
                "window_s": 0.0,
                "magnitude_peak_ms2": 0.0,
                "angular_velocity_peak_rad_s": 0.0,
                "energy": 0.0,
                "recovery_s": -1,
                "media_offset_s": 0.0,
            },
        )
    elif kind == "POSSIBLE_IMPACT_TRANSITION":
        base.update(
            quality={"state": "VALID", "reasons": []},
            kind=kind,
            features={
                "unit_normalization": "SI",
                "sampling_rate_hz": 50.0,
                "window_s": 5.0,
                "magnitude_peak_ms2": 42.3,
                "angular_velocity_peak_rad_s": 6.5,
                "energy": 980.0,
                "recovery_s": 0.4,
                "media_offset_s": 0.0,
            },
        )
    else:  # NO_IMPACT_OBSERVED
        base.update(
            quality={"state": "VALID", "reasons": []},
            kind="NO_IMPACT_OBSERVED",
            features={
                "unit_normalization": "SI",
                "sampling_rate_hz": 50.0,
                "window_s": 5.0,
                "magnitude_peak_ms2": 10.2,
                "angular_velocity_peak_rad_s": 0.4,
                "energy": 480.0,
                "recovery_s": -1,
                "media_offset_s": 0.0,
            },
        )
    return EvidenceIn.model_validate(base)


def _fires(ev: EvidenceIn, *, session_created_at: datetime, now: datetime) -> bool:
    """Regra determinística: evidência candidata, qualidade VALID e sem violação semântica."""
    if ev.kind not in {"POSSIBLE_POSTURE_TRANSITION", "POSSIBLE_IMPACT_TRANSITION"}:
        return False
    if ev.quality.state != "VALID":
        return False
    return not validate_semantics(ev, session_created_at=session_created_at, now=now)


def _metrics(tp: int, fp: int, fn: int, tn: int) -> dict:
    precision = tp / (tp + fp) if (tp + fp) else None
    recall = tp / (tp + fn) if (tp + fn) else None
    if precision is None or recall is None:
        f1 = None
    elif precision + recall == 0:
        f1 = 0.0
    else:
        f1 = 2 * precision * recall / (precision + recall)
    return {
        "tp": tp,
        "fp": fp,
        "fn": fn,
        "tn": tn,
        "precision": None if precision is None else round(precision, 4),
        "recall": None if recall is None else round(recall, 4),
        "f1": None if f1 is None else round(f1, 4),
    }


def run_benchmark(scenarios_path: Path = SCENARIOS_FILE) -> dict:
    raw = json.loads(scenarios_path.read_text(encoding="utf-8"))
    sha = _file_sha256(scenarios_path)
    manifest_ref = f"manifest:{raw['name']}@sha256:{sha[:12]}"
    session_id = "session-benchmark-synthetic"
    subject_ref = "subject-benchmark-synthetic"
    session_created_at = T0 - timedelta(hours=1)
    now = T0 + timedelta(hours=1)

    scenarios = raw["scenarios"]
    counts = {d: {"tp": 0, "fp": 0, "fn": 0, "tn": 0} for d in ("VISION", "IMU", "FUSION")}
    errors: list[dict] = []
    fused_pairs = 0
    divergence_retained = 0
    denominators = {"FALL": 0, "ADL": 0, "total": len(scenarios)}

    for sc in scenarios:
        label = sc["label"]
        assert label in ("FALL", "ADL"), f"rótulo inválido: {label}"
        denominators[label] += 1
        vision = _make_vision(sc, session_id, subject_ref, manifest_ref)
        imu = _make_imu(sc, session_id, subject_ref, manifest_ref)
        v_fire = vision is not None and _fires(vision, session_created_at=session_created_at, now=now)
        i_fire = imu is not None and _fires(imu, session_created_at=session_created_at, now=now)

        # Fusão: associação só com mesma sessão/sujeito, ambas VALID e dentro da janela.
        if vision is not None and imu is not None:
            others = [
                {
                    "session_id": imu.session_id,
                    "subject_ref": imu.subject_ref,
                    "source": imu.source,
                    "kind": imu.kind,
                    "quality_state": imu.quality.state,
                    "observed_at": imu.observed_at,
                    "incident_id": "inc-1",
                }
            ]
            if vision.kind in ("POSSIBLE_POSTURE_TRANSITION", "POSSIBLE_IMPACT_TRANSITION"):
                a = fusion_assess(
                    session_id=vision.session_id,
                    subject_ref=vision.subject_ref,
                    source=vision.source,
                    kind=vision.kind,
                    quality_state=vision.quality.state,
                    observed_at=vision.observed_at,
                    other_evidence=others,
                    open_incidents={"inc-1": {"status": "CHECK_IN"}},
                )
                if a.action == "fuse":
                    fused_pairs += 1
            if imu.kind == "NO_IMPACT_OBSERVED":
                a = fusion_assess(
                    session_id=imu.session_id,
                    subject_ref=imu.subject_ref,
                    source=imu.source,
                    kind=imu.kind,
                    quality_state=imu.quality.state,
                    observed_at=imu.observed_at,
                    other_evidence=[
                        {
                            "session_id": vision.session_id,
                            "subject_ref": vision.subject_ref,
                            "source": vision.source,
                            "kind": vision.kind,
                            "quality_state": vision.quality.state,
                            "observed_at": vision.observed_at,
                            "incident_id": "inc-1",
                        }
                    ],
                    open_incidents={"inc-1": {"status": "CHECK_IN"}},
                )
                if a.action == "diverge":
                    divergence_retained += 1

        f_fire = v_fire or i_fire  # regra de alerta de TESTE: qualquer modalidade candidata
        for detector, fired in (("VISION", v_fire), ("IMU", i_fire), ("FUSION", f_fire)):
            if label == "FALL":
                key = "tp" if fired else "fn"
            else:
                key = "fp" if fired else "tn"
            counts[detector][key] += 1
            if (label == "FALL" and not fired) or (label == "ADL" and fired):
                errors.append(
                    {
                        "scenario_id": sc["id"],
                        "detector": detector,
                        "type": "FN" if label == "FALL" else "FP",
                        "description": sc["description"],
                    }
                )

    detectors = {}
    for d, c in counts.items():
        detectors[d] = {
            **_metrics(c["tp"], c["fp"], c["fn"], c["tn"]),
            "denominators": {"FALL": denominators["FALL"], "ADL": denominators["ADL"]},
        }

    return {
        "benchmark_version": BENCHMARK_VERSION,
        "input_mode": "SYNTHETIC",
        "dataset": {
            "name": raw["name"],
            "file": scenarios_path.name,
            "sha256": sha,
            "label": "SYNTHETIC",
            "note": "cenários sintéticos autorais; não é dataset clínico nem validação em humanos",
        },
        "splits": {
            "strategy": "nenhum — cenários sintéticos sem participantes reais",
            "note": "PRD §9.2.2 (separar por participante) não se aplica a fixtures sintéticas",
        },
        "config": {
            "validation_version": VALIDATION_VERSION,
            "fusion_rules_version": FUSION_RULES_VERSION,
            "fusion_window_s": FUSION_WINDOW_S,
            "detectors": {
                **{
                    k: {
                        "source": v.source,
                        "horizontal_min_deg": v.horizontal_min_deg,
                        "min_hip_drop_torso": v.min_hip_drop_torso,
                        "max_transition_s": v.max_transition_s,
                        "min_hold_s": v.min_hold_s,
                    }
                    for k, v in DETECTORS.items()
                },
                **{
                    k: {
                        "source": v.source,
                        "magnitude_min_ms2": v.magnitude_min_ms2,
                        "angular_velocity_min_rad_s": v.angular_velocity_min_rad_s,
                    }
                    for k, v in IMU_DETECTORS.items()
                },
            },
            "fusion_alert_rule": "alerta de TESTE se qualquer modalidade candidata (VISION ou IMU)",
            "seed": 0,
            "randomness": "nenhuma (determinístico)",
        },
        "reproduce": {
            "command": "cd backend && uv run python -m app.benchmark",
            "commit": _commit(),
            "manifest_ref": manifest_ref,
        },
        "denominators": denominators,
        "detectors": detectors,
        "fusion": {"fused_pairs": fused_pairs, "divergence_retained": divergence_retained},
        "errors": errors,
        "latency": {"status": "not_measured", "note": "latência end-to-end não medida neste benchmark"},
        "limitations": [
            "Todos os cenários são SYNTHETIC e autorais; sem dados reais ou licenciados.",
            "Métricas descrevem coerência das regras sobre fixtures, não desempenho clínico.",
            "Sem split por participante (não há participantes).",
        ],
    }


def main() -> None:
    report = run_benchmark()
    out = json.dumps(report, indent=2, ensure_ascii=False)
    if len(sys.argv) > 1:
        path = Path(sys.argv[1])
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(out + "\n", encoding="utf-8")
        print(f"relatório gravado em {path}")
    else:
        print(out)


if __name__ == "__main__":
    main()
