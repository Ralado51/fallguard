"""Cobertura por modalidade (PRD §8.2; RF11, RF12). Regras `coverage-rules-v1`.

Estado calculado por função PURA (relógio injetado):
  UNKNOWN      nenhum heartbeat desta modalidade na sessão
  AVAILABLE    heartbeat recente, fonte ativa e qualidade VALID
  DEGRADED     sem heartbeat há ≥ stale_after_s, ou qualidade DEGRADED/INVALID
  UNAVAILABLE  sem heartbeat há ≥ unavailable_after_s, ou fonte parada explicitamente
Volta a AVAILABLE com novo heartbeat válido. Valores de ENGENHARIA para demo (PRD §8.2:
heartbeat 2 s, stale 6 s, unavailable 12 s), nunca parâmetros clínicos.

Agregado: NO_COVERAGE quando nenhuma modalidade está AVAILABLE ou DEGRADED.
Cobertura NUNCA altera incidentes (RF12: incidente aberto continua aberto).
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from datetime import datetime
from typing import Literal

COVERAGE_RULES_VERSION = "coverage-rules-v1"
MODALITIES = ("VISION", "IMU")

CoverageState = Literal["UNKNOWN", "AVAILABLE", "DEGRADED", "UNAVAILABLE"]


@dataclass(frozen=True)
class CoveragePolicy:
    heartbeat_interval_s: float = float(os.environ.get("FG_HEARTBEAT_INTERVAL_S", "2"))
    stale_after_s: float = float(os.environ.get("FG_COVERAGE_STALE_S", "6"))
    unavailable_after_s: float = float(os.environ.get("FG_COVERAGE_UNAVAILABLE_S", "12"))

    def as_dict(self) -> dict:
        return {
            "rules_version": COVERAGE_RULES_VERSION,
            "heartbeat_interval_s": self.heartbeat_interval_s,
            "stale_after_s": self.stale_after_s,
            "unavailable_after_s": self.unavailable_after_s,
            "note": "valores de engenharia para demo; não são parâmetros clínicos",
        }


@dataclass(frozen=True)
class LastHeartbeat:
    last_seen_at: datetime
    active: bool
    quality_state: str
    quality_reasons: list[str]
    input_mode: str
    source_id: str
    clock_skew_s: float


def modality_state(hb: LastHeartbeat | None, now: datetime, policy: CoveragePolicy) -> tuple[CoverageState, list[str], float | None]:
    """(estado, motivos, idade_s) de uma modalidade no instante `now`."""
    if hb is None:
        return "UNKNOWN", ["no_heartbeat_received"], None
    age = (now - hb.last_seen_at).total_seconds()
    if not hb.active:
        return "UNAVAILABLE", ["source_stopped"], age
    if age >= policy.unavailable_after_s:
        return "UNAVAILABLE", [f"no_heartbeat_for_{policy.unavailable_after_s:g}s"], age
    if age >= policy.stale_after_s:
        return "DEGRADED", [f"stale_heartbeat_{policy.stale_after_s:g}s"], age
    if hb.quality_state != "VALID":
        return "DEGRADED", [f"quality_{hb.quality_state.lower()}", *hb.quality_reasons], age
    return "AVAILABLE", [], age


def aggregate(states: dict[str, CoverageState]) -> Literal["COVERED", "PARTIAL", "NO_COVERAGE"]:
    observing = [s for s in states.values() if s in ("AVAILABLE", "DEGRADED")]
    if not observing:
        return "NO_COVERAGE"
    if all(states[m] == "AVAILABLE" for m in MODALITIES):
        return "COVERED"
    return "PARTIAL"


def coverage_report(last: dict[str, LastHeartbeat], now: datetime, policy: CoveragePolicy) -> dict:
    modalities = {}
    for m in MODALITIES:
        state, reasons, age = modality_state(last.get(m), now, policy)
        hb = last.get(m)
        modalities[m] = {
            "state": state,
            "reasons": reasons,
            "age_s": None if age is None else round(age, 2),
            "input_mode": hb.input_mode if hb else None,
            "source_id": hb.source_id if hb else None,
            "clock_skew_s": hb.clock_skew_s if hb else None,
        }
    return {
        "evaluated_at": now.isoformat(),
        "overall": aggregate({m: v["state"] for m, v in modalities.items()}),
        "modalities": modalities,
        "policy": policy.as_dict(),
    }
