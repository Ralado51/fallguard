"""Agentes determinísticos da v1.2 (atrás de FG_V12_AGENTS, padrão desligado)."""

from .agents import (
    COVERAGE_V2_RULES_VERSION,
    FUSION_V2_RULES_VERSION,
    AgentPipeline,
    CoveragePolicyV2,
    PipelineResult,
    SensorDeclaration,
    SensorHeartbeat,
    adaptive_coverage,
    assess_fusion_v2,
)
from .bus import BUS_RULES_VERSION, Event, EventBus, Trace
from .envelope import EnvelopeV2, parse_envelope_v2
from .flags import agents_enabled

__all__ = [
    "BUS_RULES_VERSION",
    "COVERAGE_V2_RULES_VERSION",
    "FUSION_V2_RULES_VERSION",
    "AgentPipeline",
    "CoveragePolicyV2",
    "EnvelopeV2",
    "Event",
    "EventBus",
    "PipelineResult",
    "SensorDeclaration",
    "SensorHeartbeat",
    "Trace",
    "adaptive_coverage",
    "agents_enabled",
    "assess_fusion_v2",
    "parse_envelope_v2",
]
