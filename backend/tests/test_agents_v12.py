"""Frente 4 — agentes determinísticos, fusion-rules-v2 e cobertura adaptativa (v1.2).

Fixtures SINTÉTICAS de contrato; sem rede, sem LLM, sem banco. Flag FG_V12_AGENTS desligada
por padrão. Nenhum teste alega validação em hardware ou em pessoas.
"""

from __future__ import annotations

import copy
import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.agents import (
    COVERAGE_V2_RULES_VERSION,
    FUSION_V2_RULES_VERSION,
    AgentPipeline,
    CoveragePolicyV2,
    SensorDeclaration,
    SensorHeartbeat,
    adaptive_coverage,
    agents_enabled,
    assess_fusion_v2,
    parse_envelope_v2,
)
from app.agents.router import build_router

CONTRACT = Path(__file__).resolve().parents[2] / "contracts" / "v1.2" / "evidence-envelope.v2.json"
BASE = json.loads(CONTRACT.read_text())["examples"][0]
T0 = datetime(2026, 12, 17, 12, 0, 0, tzinfo=UTC)


def env(**overrides) -> dict:
    e = copy.deepcopy(BASE)
    e["observed_at"] = T0.isoformat().replace("+00:00", "Z")
    e.update(overrides)
    return e


def wrist_env(**overrides) -> dict:
    e = env(
        event_id="evt-wrist-0001",
        device_id="watch-demo",
        device_kind="WEAR_OS",
        body_position="WRIST",
        capabilities=[
            {"sensor": "ACCEL", "available": True, "sampling_effective_hz": 50},
            {"sensor": "GYRO", "available": True, "sampling_effective_hz": 50},
        ],
    )
    e.update(overrides)
    return e


def test_agents_flag_is_off_by_default(monkeypatch):
    monkeypatch.delenv("FG_V12_AGENTS", raising=False)
    assert agents_enabled() is False
    monkeypatch.setenv("FG_V12_AGENTS", "1")
    assert agents_enabled() is True


def test_envelope_v2_contract_fixture_is_valid():
    parsed = parse_envelope_v2(env())
    assert parsed.idempotency_key == (parsed.session_id, parsed.event_id)


@pytest.mark.parametrize(
    "mutate",
    [
        lambda e: e.pop("clock_sync"),
        lambda e: e.update(body_position="KNEE"),
        lambda e: e.update(received_at="2026-12-17T12:00:01Z"),
        lambda e: e.update(kind="STAIR_CANDIDATE", refs=[], rule_version="mobility-rules-v1"),
        lambda e: e.update(kind="STAIR_CANDIDATE", refs=["evt-x"], rule_version=None),
    ],
)
def test_envelope_v2_rejects_contract_violations(mutate):
    e = env()
    mutate(e)
    with pytest.raises(ValidationError):
        parse_envelope_v2(e)


def test_pipeline_is_idempotent_by_session_and_event_id():
    p = AgentPipeline()
    first = p.process(env())
    second = p.process(env())
    assert first.accepted and not first.duplicate
    assert not second.accepted and second.duplicate
    assert any(t.decision == "duplicate_ignored" for t in second.traces)


def test_trace_carries_rule_version_and_device_position_identification():
    p = AgentPipeline()
    res = p.process(env())
    by_agent = {t.agent: t for t in res.traces}
    assert by_agent["device"].rule_version == "agent-device-v1"
    assert "position:POCKET" in by_agent["device"].reasons
    assert by_agent["device"].data["device_kind"] == "PHONE_ANDROID"
    assert by_agent["clock"].rule_version == "agent-clock-v1"
    assert by_agent["quality"].rule_version == "agent-quality-v1"
    assert by_agent["fusion"].rule_version == FUSION_V2_RULES_VERSION
    assert by_agent["coverage"].rule_version == COVERAGE_V2_RULES_VERSION


def test_adaptive_coverage_marks_missing_sensor_as_not_supported():
    decls = [
        SensorDeclaration("phone", "PHONE_ANDROID", "POCKET", "ACCEL", True),
        SensorDeclaration("phone", "PHONE_ANDROID", "POCKET", "BARO", False),
    ]
    hbs = {("phone", "ACCEL", "POCKET"): SensorHeartbeat(T0, quality_state="VALID")}
    rep = adaptive_coverage(decls, hbs, T0, CoveragePolicyV2())
    states = {(c["device_id"], c["sensor"]): c["state"] for c in rep["coverage"]}
    assert states[("phone", "ACCEL")] == "AVAILABLE"
    assert states[("phone", "BARO")] == "NOT_SUPPORTED"
    assert rep["aggregate"] == "AVAILABLE"
    assert rep["rule_version"] == COVERAGE_V2_RULES_VERSION


def test_adaptive_coverage_thresholds_and_no_coverage():
    decls = [SensorDeclaration("phone", "PHONE_ANDROID", "POCKET", "ACCEL", True)]
    policy = CoveragePolicyV2(stale_after_s=6, unavailable_after_s=12)
    assert adaptive_coverage(decls, {}, T0, policy)["coverage"][0]["state"] == "UNKNOWN"
    hb = {("phone", "ACCEL", "POCKET"): SensorHeartbeat(T0)}
    assert adaptive_coverage(decls, hb, T0 + timedelta(seconds=5.9), policy)["coverage"][0]["state"] == "AVAILABLE"
    assert adaptive_coverage(decls, hb, T0 + timedelta(seconds=6.0), policy)["coverage"][0]["state"] == "DEGRADED"
    assert adaptive_coverage(decls, hb, T0 + timedelta(seconds=12.0), policy)["coverage"][0]["state"] == "UNAVAILABLE"
    assert adaptive_coverage(decls, hb, T0 + timedelta(seconds=12.0), policy)["aggregate"] == "NO_COVERAGE"
    only_unsupported = [SensorDeclaration("phone", "PHONE_ANDROID", "POCKET", "BARO", False)]
    rep = adaptive_coverage(only_unsupported, {}, T0, policy)
    assert rep["aggregate"] == "NO_COVERAGE"
    assert rep["coverage"][0]["state"] == "NOT_SUPPORTED"


def test_fusion_v2_combines_wrist_and_trunk_within_window():
    trunk = parse_envelope_v2(env(event_id="evt-trunk-0001", body_position="CHEST"))
    wrist = parse_envelope_v2(wrist_env(observed_at=(T0 + timedelta(seconds=1)).isoformat().replace("+00:00", "Z")))
    a = assess_fusion_v2(wrist, [(trunk, "inc-1")], {"inc-1": {"status": "CHECK_IN"}})
    assert a.action == "fuse" and a.incident_id == "inc-1"
    assert "fusion-v2:wrist_trunk_pair" in a.reasons
    assert a.rule_version == FUSION_V2_RULES_VERSION


def test_fusion_v2_ignores_same_device_other_session_window_and_quality():
    phone = parse_envelope_v2(env(event_id="evt-p1"))
    same_device = parse_envelope_v2(env(event_id="evt-p2"))
    assert assess_fusion_v2(same_device, [(phone, "inc-1")], {"inc-1": {"status": "CHECK_IN"}}).action == "none"
    wrist = parse_envelope_v2(wrist_env())
    other_session = parse_envelope_v2(env(event_id="evt-trunk-2", session_id="session-other"))
    assert assess_fusion_v2(wrist, [(other_session, "inc-1")], {"inc-1": {"status": "CHECK_IN"}}).action == "none"
    late = parse_envelope_v2(wrist_env(observed_at=(T0 + timedelta(seconds=2.1)).isoformat().replace("+00:00", "Z")))
    assert assess_fusion_v2(late, [(phone, "inc-1")], {"inc-1": {"status": "CHECK_IN"}}).action == "none"
    degraded = parse_envelope_v2(wrist_env(quality={"state": "DEGRADED", "reasons": ["noise"]}))
    assert assess_fusion_v2(degraded, [(phone, "inc-1")], {"inc-1": {"status": "CHECK_IN"}}).action == "none"
    resolved = assess_fusion_v2(wrist, [(phone, "inc-1")], {"inc-1": {"status": "RESOLVED"}})
    assert resolved.action == "none"


def test_fusion_v2_divergent_retains_incident_and_never_cancels():
    phone = parse_envelope_v2(env(event_id="evt-p1"))
    wrist = parse_envelope_v2(
        wrist_env(
            event_id="evt-wrist-div",
            kind="NO_IMPACT_OBSERVED",
            features={"window_s": 1.5},
        )
    )
    open_incidents = {"inc-1": {"status": "CHECK_IN"}}
    a = assess_fusion_v2(wrist, [(phone, "inc-1")], open_incidents)
    assert a.action == "diverge" and a.incident_id == "inc-1"
    assert "fusion-v2:retains_incident" in a.reasons
    assert "fusion-v2:no_auto_cancel" in a.reasons
    assert open_incidents["inc-1"]["status"] == "CHECK_IN"  # status intocado


def test_pipeline_does_not_duplicate_activity_across_devices():
    p = AgentPipeline()
    gait = {
        "steps_candidate": 12,
        "cadence_spm": 104.0,
        "regularity_band": "MEDIUM",
        "oscillation_index": 0.2,
        "window_s": 8.0,
    }
    refs = ["evt-phone-0001"]
    a = env(
        event_id="evt-gait-phone",
        kind="GAIT_WINDOW_SUMMARY",
        source="SYSTEM",
        features=gait,
        refs=refs,
        rule_version="mobility-rules-v1",
    )
    b = wrist_env(
        event_id="evt-gait-watch",
        kind="GAIT_WINDOW_SUMMARY",
        source="SYSTEM",
        features=gait,
        refs=refs,
        rule_version="mobility-rules-v1",
    )
    ra = p.process(a, now=T0)
    rb = p.process(b, now=T0)
    da = next(t for t in ra.traces if t.agent == "dedup")
    db = next(t for t in rb.traces if t.agent == "dedup")
    assert da.decision == "counted"
    assert db.decision == "duplicate_ignored"
    assert "dedup:activity_already_counted" in db.reasons


def test_router_returns_404_when_flag_off_and_evaluates_when_on(monkeypatch):
    app = FastAPI()
    app.include_router(build_router())
    client = TestClient(app)
    monkeypatch.delenv("FG_V12_AGENTS", raising=False)
    assert client.get("/v1/v2/agents/status").status_code == 404
    assert client.post("/v1/v2/agents/evaluate", json=env()).status_code == 404
    monkeypatch.setenv("FG_V12_AGENTS", "1")
    st = client.get("/v1/v2/agents/status")
    assert st.status_code == 200 and st.json()["enabled"] is True
    r = client.post("/v1/v2/agents/evaluate", json=env(event_id="evt-router-0001"))
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["accepted"] is True
    assert body["fusion"]["rule_version"] == FUSION_V2_RULES_VERSION
    assert body["coverage"]["rule_version"] == COVERAGE_V2_RULES_VERSION
    bad = client.post("/v1/v2/agents/evaluate", json={"schema_version": "2.0"})
    assert bad.status_code == 422


def test_agents_module_has_no_llm_or_network_imports():
    pkg = Path(__file__).resolve().parents[1] / "app" / "agents"
    src = "\n".join(p.read_text() for p in pkg.glob("*.py"))
    for forbidden in ("google.generativeai", "genai", "openai", "urllib.request", "httpx", "requests", "socket"):
        assert forbidden not in src
