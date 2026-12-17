"""Agentes determinísticos orientados a eventos (v1.2, atrás de FG_V12_AGENTS).

Sem microserviços, sem rede, sem LLM: funções puras + estado em memória do pipeline.
Regras registradas em cada trace (`rule_version`): `agent-device-v1`, `agent-clock-v1`,
`agent-quality-v1`, `agent-dedup-v1`, `coverage-rules-v2`, `fusion-rules-v2`.
Nenhum agente altera status de incidente (divergência nunca cancela — RF10 preservado).
"""

from __future__ import annotations

import threading
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

from .bus import Event, EventBus, Trace
from .envelope import (
    CANDIDATE_KINDS,
    DERIVED_KINDS,
    DIVERGENT_KINDS,
    EnvelopeV2,
    parse_envelope_v2,
)

DEVICE_RULES_VERSION = "agent-device-v1"
CLOCK_RULES_VERSION = "agent-clock-v1"
QUALITY_RULES_VERSION = "agent-quality-v1"
DEDUP_RULES_VERSION = "agent-dedup-v1"
COVERAGE_V2_RULES_VERSION = "coverage-rules-v2"
FUSION_V2_RULES_VERSION = "fusion-rules-v2"

FUSION_V2_WINDOW_S = 2.0
TRUNK_POSITIONS = frozenset({"TRUNK", "CHEST", "WAIST"})


# --- cobertura adaptativa por dispositivo + sensor + posição ------------------------


@dataclass(frozen=True)
class CoveragePolicyV2:
    stale_after_s: float = 6.0
    unavailable_after_s: float = 12.0
    rule_version: str = COVERAGE_V2_RULES_VERSION


@dataclass(frozen=True)
class SensorHeartbeat:
    last_seen_at: datetime
    active: bool = True
    quality_state: str = "VALID"


@dataclass(frozen=True)
class SensorDeclaration:
    device_id: str
    device_kind: str
    body_position: str
    sensor: str
    available: bool


def _sensor_state(
    declared: SensorDeclaration,
    hb: SensorHeartbeat | None,
    now: datetime,
    policy: CoveragePolicyV2,
) -> tuple[str, list[str], float | None]:
    if not declared.available:
        return "NOT_SUPPORTED", ["capability_not_declared"], None
    if hb is None:
        return "UNKNOWN", ["no_heartbeat_received"], None
    age = max(0.0, (now - hb.last_seen_at).total_seconds())
    if not hb.active:
        return "UNAVAILABLE", ["source_stopped"], age
    if age >= policy.unavailable_after_s:
        return "UNAVAILABLE", [f"no_heartbeat_for_{policy.unavailable_after_s:g}s"], age
    if age >= policy.stale_after_s:
        return "DEGRADED", [f"stale_heartbeat_{policy.stale_after_s:g}s"], age
    if hb.quality_state != "VALID":
        return "DEGRADED", [f"quality_{hb.quality_state.lower()}"], age
    return "AVAILABLE", [], age


def adaptive_coverage(
    declarations: list[SensorDeclaration],
    heartbeats: dict[tuple[str, str, str, str], SensorHeartbeat],
    now: datetime,
    policy: CoveragePolicyV2 | None = None,
) -> dict[str, Any]:
    """Cobertura por (device_id, sensor, body_position), conforme capabilities.v2.json.

    Sensor não declarado como disponível é NOT_SUPPORTED (não é falha). Agregado:
    NO_COVERAGE quando nenhum sensor suportado está AVAILABLE/DEGRADED.
    """
    policy = policy or CoveragePolicyV2()
    coverage: list[dict[str, Any]] = []
    reasons: list[str] = []
    for d in declarations:
        hb = heartbeats.get((d.device_id, d.sensor, d.body_position))
        state, why, age = _sensor_state(d, hb, now, policy)
        coverage.append(
            {
                "device_id": d.device_id,
                "device_kind": d.device_kind,
                "sensor": d.sensor,
                "body_position": d.body_position,
                "state": state,
                "age_s": None if age is None else round(age, 2),
                "rule_version": policy.rule_version,
            }
        )
        reasons.extend(f"{d.device_id}:{d.sensor}:{r}" for r in why)
    supported = [c for c in coverage if c["state"] != "NOT_SUPPORTED"]
    observing = [c for c in supported if c["state"] in ("AVAILABLE", "DEGRADED")]
    if not observing:
        aggregate = "NO_COVERAGE"
    elif any(c["state"] == "AVAILABLE" for c in observing):
        aggregate = "AVAILABLE"
    else:
        aggregate = "DEGRADED"
    return {
        "coverage": coverage,
        "aggregate": aggregate,
        "rule_version": policy.rule_version,
        "reasons": reasons,
    }


# --- fusão v2 (pulso + tronco; webcam + IMU) ----------------------------------------


@dataclass(frozen=True)
class FusionV2Assessment:
    action: str  # "fuse" | "diverge" | "none"
    rule_version: str
    reasons: tuple[str, ...]
    incident_id: str | None = None

    def as_dict(self) -> dict[str, Any]:
        return {
            "action": self.action,
            "rule_version": self.rule_version,
            "reasons": list(self.reasons),
            "incident_id": self.incident_id,
        }


def _pair_label(a: EnvelopeV2, b: EnvelopeV2) -> str | None:
    positions = {a.body_position, b.body_position}
    sources = {a.source, b.source}
    if "WRIST" in positions and positions & TRUNK_POSITIONS:
        return "fusion-v2:wrist_trunk_pair"
    if "VISION" in sources and "IMU" in sources:
        return "fusion-v2:vision_imu_pair"
    if a.device_id != b.device_id:
        return "fusion-v2:multi_device_pair"
    return None


def assess_fusion_v2(
    new: EnvelopeV2,
    others: list[tuple[EnvelopeV2, str | None]],
    open_incidents: dict[str, dict[str, str]],
    window_s: float = FUSION_V2_WINDOW_S,
) -> FusionV2Assessment:
    """`others`: [(envelope anterior, incident_id | None)]. `open_incidents`: incident_id → {"status"}.

    Regras: mesma sessão e sujeito; qualidade VALID nas duas; |Δobserved_at| ≤ window_s;
    dispositivos/posições/fontes distintas (mesmo dispositivo não funde consigo mesmo).
    RF10 preservado: divergência registra `fusion-v2:divergent_signal`, `retains_incident`,
    `no_auto_cancel` e nunca muda o status.
    """
    reasons = ["fusion-v2:evaluated"]
    compatible: list[tuple[EnvelopeV2, str | None, str]] = []
    new_t = datetime.fromisoformat(new.observed_at.replace("Z", "+00:00"))
    for other, inc_id in others:
        if (other.session_id, other.event_id) == (new.session_id, new.event_id):
            reasons.append("fusion-v2:duplicate_event_ignored")
            continue
        if other.session_id != new.session_id:
            reasons.append("fusion-v2:session_mismatch")
            continue
        if other.subject_ref != new.subject_ref:
            reasons.append("fusion-v2:identity_mismatch")
            continue
        if other.device_id == new.device_id and other.body_position == new.body_position:
            reasons.append("fusion-v2:same_device_ignored")
            continue
        if other.quality.state != "VALID" or new.quality.state != "VALID":
            reasons.append("fusion-v2:quality_invalid")
            continue
        other_t = datetime.fromisoformat(other.observed_at.replace("Z", "+00:00"))
        if abs((new_t - other_t).total_seconds()) > window_s:
            reasons.append("fusion-v2:outside_temporal_window")
            continue
        label = _pair_label(new, other)
        if label is None:
            reasons.append("fusion-v2:pair_not_supported")
            continue
        compatible.append((other, inc_id, label))

    if not compatible:
        return FusionV2Assessment("none", FUSION_V2_RULES_VERSION, tuple(reasons))

    base = [
        "fusion-v2:same_session",
        "fusion-v2:subject_match",
        f"fusion-v2:temporal_window<={window_s:g}s",
        "fusion-v2:both_valid_quality",
        "fusion-v2:distinct_device_or_position",
    ]
    if new.kind in CANDIDATE_KINDS:
        for other, inc_id, label in compatible:
            inc = open_incidents.get(inc_id) if inc_id else None
            if inc and inc.get("status") != "RESOLVED" and other.kind in CANDIDATE_KINDS:
                return FusionV2Assessment(
                    "fuse",
                    FUSION_V2_RULES_VERSION,
                    (*reasons, *base, label, "fusion-v2:candidate_pair"),
                    incident_id=inc_id,
                )
        return FusionV2Assessment("none", FUSION_V2_RULES_VERSION, (*reasons, *base, "fusion-v2:no_open_incident"))
    if new.kind in DIVERGENT_KINDS:
        for _other, inc_id, label in compatible:
            inc = open_incidents.get(inc_id) if inc_id else None
            if inc and inc.get("status") != "RESOLVED":
                return FusionV2Assessment(
                    "diverge",
                    FUSION_V2_RULES_VERSION,
                    (
                        *reasons,
                        *base,
                        label,
                        "fusion-v2:divergent_signal",
                        "fusion-v2:retains_incident",
                        "fusion-v2:no_auto_cancel",
                    ),
                    incident_id=inc_id,
                )
        return FusionV2Assessment("none", FUSION_V2_RULES_VERSION, reasons)
    return FusionV2Assessment("none", FUSION_V2_RULES_VERSION, tuple(reasons))


# --- pipeline ------------------------------------------------------------------------


@dataclass
class _SessionState:
    evidence: list[tuple[EnvelopeV2, str | None]] = field(default_factory=list)
    declarations: dict[tuple[str, str, str], SensorDeclaration] = field(default_factory=dict)
    heartbeats: dict[tuple[str, str, str, str], SensorHeartbeat] = field(default_factory=dict)
    activity_windows: dict[tuple[Any, ...], str] = field(default_factory=dict)


@dataclass(frozen=True)
class PipelineResult:
    accepted: bool
    duplicate: bool
    event_id: str
    traces: list[Trace]
    fusion: FusionV2Assessment | None = None
    coverage: dict[str, Any] | None = None

    def as_dict(self) -> dict[str, Any]:
        return {
            "accepted": self.accepted,
            "duplicate": self.duplicate,
            "event_id": self.event_id,
            "traces": [t.as_dict() for t in self.traces],
            "fusion": self.fusion.as_dict() if self.fusion else None,
            "coverage": self.coverage,
        }


class AgentPipeline:
    """Agentes determinísticos no mesmo processo: device → clock → quality → dedup → fusion → coverage."""

    def __init__(self, policy: CoveragePolicyV2 | None = None) -> None:
        self.policy = policy or CoveragePolicyV2()
        self.bus = EventBus()
        self._sessions: dict[str, _SessionState] = {}
        self._bus_results: dict[tuple[str, str], dict[str, Any]] = {}
        self._lock = threading.RLock()
        self.bus.subscribe("device", self._device_agent)
        self.bus.subscribe("clock", self._clock_agent)
        self.bus.subscribe("quality", self._quality_agent)
        self.bus.subscribe("dedup", self._dedup_agent)
        self.bus.subscribe("fusion", self._fusion_agent)
        self.bus.subscribe("coverage", self._coverage_agent)

    def _state(self, session_id: str) -> _SessionState:
        return self._sessions.setdefault(session_id, _SessionState())

    def evidence_for(self, session_id: str) -> list[tuple[EnvelopeV2, str | None]]:
        """Evidências v2 já processadas nesta sessão (para fusão v2 antes da ingestão v1)."""
        return list(self._sessions.get(session_id, _SessionState()).evidence)

    def process(
        self,
        data: dict[str, Any],
        *,
        now: datetime | None = None,
        incident_id: str | None = None,
        open_incidents: dict[str, dict[str, str]] | None = None,
    ) -> PipelineResult:
        with self._lock:
            return self._process(data, now=now, incident_id=incident_id, open_incidents=open_incidents)

    def _process(
        self,
        data: dict[str, Any],
        *,
        now: datetime | None,
        incident_id: str | None,
        open_incidents: dict[str, dict[str, str]] | None,
    ) -> PipelineResult:
        now = now or datetime.now(UTC)
        env = parse_envelope_v2(data)
        key = env.idempotency_key
        if self.bus.already_delivered(key):
            return PipelineResult(
                accepted=False,
                duplicate=True,
                event_id=env.event_id,
                traces=[Trace("bus", "agent-bus-v1", "duplicate_ignored", ("bus:already_delivered",))],
            )
        self._pending = {
            "env": env,
            "now": now,
            "incident_id": incident_id,
            "open_incidents": open_incidents or {},
        }
        traces = self.bus.publish(Event(env.session_id, env.event_id, env.kind, env, env.observed_at))
        result = self._bus_results.pop(key, {})
        return PipelineResult(
            accepted=True,
            duplicate=False,
            event_id=env.event_id,
            traces=traces,
            fusion=result.get("fusion"),
            coverage=result.get("coverage"),
        )

    # Cada agente lê o envelope pendente (o barramento é síncrono e com lock).
    def _env(self) -> EnvelopeV2:
        return self._pending["env"]

    def _device_agent(self, _event: Event) -> list[Trace]:
        env = self._env()
        st = self._state(env.session_id)
        for cap in env.capabilities:
            st.declarations[(env.device_id, env.body_position, cap.sensor)] = SensorDeclaration(
                device_id=env.device_id,
                device_kind=env.device_kind,
                body_position=env.body_position,
                sensor=cap.sensor,
                available=cap.available,
            )
        return [
            Trace(
                "device",
                DEVICE_RULES_VERSION,
                "identified",
                ("device:declared", f"device:kind={env.device_kind}", f"position:{env.body_position}"),
                {"device_id": env.device_id, "device_kind": env.device_kind, "body_position": env.body_position},
            )
        ]

    def _clock_agent(self, _event: Event) -> list[Trace]:
        env = self._env()
        reasons = [f"clock_state:{env.clock_state}", f"clock_sync:{env.clock_sync.state}"]
        if env.clock_state != env.clock_sync.state:
            reasons.append("clock:state_mismatch")
        return [Trace("clock", CLOCK_RULES_VERSION, "evaluated", tuple(reasons))]

    def _quality_agent(self, _event: Event) -> list[Trace]:
        env = self._env()
        decision = "pass" if env.quality.state == "VALID" else "flagged"
        reasons = (f"quality:{env.quality.state}", *env.quality.reasons)
        return [Trace("quality", QUALITY_RULES_VERSION, decision, reasons)]

    def _dedup_agent(self, _event: Event) -> list[Trace]:
        env = self._env()
        if env.kind not in DERIVED_KINDS:
            return [Trace("dedup", DEDUP_RULES_VERSION, "not_applicable", ("dedup:not_derived",))]
        st = self._state(env.session_id)
        window_s = env.features.get("window_s")
        if not isinstance(window_s, (int, float)) or window_s <= 0:
            return [Trace("dedup", DEDUP_RULES_VERSION, "counted", ("dedup:no_window",))]
        t = datetime.fromisoformat(env.observed_at.replace("Z", "+00:00"))
        start_bucket = round(t.timestamp() - float(window_s), 1)
        key = (env.kind, start_bucket, round(float(window_s), 1))
        owner = st.activity_windows.get(key)
        if owner is not None and owner != env.device_id:
            return [
                Trace(
                    "dedup",
                    DEDUP_RULES_VERSION,
                    "duplicate_ignored",
                    ("dedup:activity_already_counted", f"dedup:owner={owner}"),
                    {"window_key": list(key)},
                )
            ]
        st.activity_windows[key] = env.device_id
        return [Trace("dedup", DEDUP_RULES_VERSION, "counted", ("dedup:activity_counted",), {"window_key": list(key)})]

    def _fusion_agent(self, _event: Event) -> list[Trace]:
        env = self._env()
        st = self._state(env.session_id)
        open_incidents = self._pending["open_incidents"]
        assessment = assess_fusion_v2(env, st.evidence, open_incidents)
        if assessment.action == "fuse" and assessment.incident_id:
            # Evidência fundida herda o incidente aberto (sem criar outro).
            st.evidence.append((env, assessment.incident_id))
        else:
            st.evidence.append((env, self._pending["incident_id"]))
        self._bus_results.setdefault((env.session_id, env.event_id), {})["fusion"] = assessment
        return [Trace("fusion", FUSION_V2_RULES_VERSION, assessment.action, assessment.reasons, assessment.as_dict())]

    def _coverage_agent(self, _event: Event) -> list[Trace]:
        env = self._env()
        now: datetime = self._pending["now"]
        st = self._state(env.session_id)
        for cap in env.capabilities:
            if cap.available:
                st.heartbeats[(env.device_id, cap.sensor, env.body_position)] = SensorHeartbeat(
                    last_seen_at=now,
                    active=True,
                    quality_state=env.quality.state,
                )
        report = adaptive_coverage(list(st.declarations.values()), st.heartbeats, now, self.policy)
        self._bus_results.setdefault((env.session_id, env.event_id), {})["coverage"] = report
        return [Trace("coverage", COVERAGE_V2_RULES_VERSION, report["aggregate"], tuple(report["reasons"][:8]))]

    # --- persistência do estado (v2_agent_state) ------------------------------------
    def export_state(self, session_id: str) -> dict[str, Any]:
        """Serializa o estado da sessão para JSON (declarações, heartbeats, janelas e evidências)."""
        st = self._sessions.get(session_id, _SessionState())
        return {
            "state_version": "agent-state-v1",
            "declarations": [
                {
                    "device_id": d.device_id,
                    "device_kind": d.device_kind,
                    "body_position": d.body_position,
                    "sensor": d.sensor,
                    "available": d.available,
                }
                for d in st.declarations.values()
            ],
            "heartbeats": [
                {
                    "device_id": k[0],
                    "sensor": k[1],
                    "body_position": k[2],
                    "last_seen_at": v.last_seen_at.isoformat(),
                    "active": v.active,
                    "quality_state": v.quality_state,
                }
                for k, v in st.heartbeats.items()
            ],
            "activity_windows": [
                {"key": list(k), "owner": owner} for k, owner in st.activity_windows.items()
            ],
            "evidence": [
                {"envelope": env.model_dump(mode="json"), "incident_id": inc_id}
                for env, inc_id in st.evidence[-200:]
            ],
        }

    def import_state(self, session_id: str, state: dict[str, Any] | None) -> None:
        """Restaura o estado previamente persistido (tolerante a estado ausente/antigo)."""
        if not state:
            return
        st = _SessionState()
        for d in state.get("declarations", []):
            st.declarations[(d["device_id"], d["body_position"], d["sensor"])] = SensorDeclaration(
                device_id=d["device_id"],
                device_kind=d["device_kind"],
                body_position=d["body_position"],
                sensor=d["sensor"],
                available=bool(d["available"]),
            )
        for hb in state.get("heartbeats", []):
            st.heartbeats[(hb["device_id"], hb["sensor"], hb["body_position"])] = SensorHeartbeat(
                last_seen_at=datetime.fromisoformat(hb["last_seen_at"]),
                active=bool(hb["active"]),
                quality_state=hb["quality_state"],
            )
        for aw in state.get("activity_windows", []):
            key = tuple(aw["key"])
            st.activity_windows[key] = aw["owner"]
        for ev in state.get("evidence", []):
            try:
                st.evidence.append((EnvelopeV2.model_validate(ev["envelope"]), ev.get("incident_id")))
            except Exception:
                continue
        self._sessions[session_id] = st
