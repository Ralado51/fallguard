"""Gateway v2 ponta a ponta (v1.2): envelope v2 → PostgreSQL → agentes → SSE → cobertura.

Fixtures SINTÉTICAS. Flags FG_V12_AGENTS / FG_V12_MOBILITY desligadas por padrão; cada teste
liga via monkeypatch quando precisa. Nenhuma chamada de rede/LLM.
"""

from __future__ import annotations

import copy
import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

import psycopg
import pytest

from .test_api import auth, care_auth, new_session, now_iso

CONTRACT = Path(__file__).resolve().parents[2] / "contracts" / "v1.2" / "evidence-envelope.v2.json"
HEARTBEAT = Path(__file__).resolve().parents[2] / "contracts" / "v1.2" / "heartbeat.v2.json"
BASE = json.loads(CONTRACT.read_text())["examples"][0]


def envelope(session: dict, **overrides) -> dict:
    e = copy.deepcopy(BASE)
    e.update(
        event_id="evt-phone-0001",
        session_id=session["session_id"],
        subject_ref=session["subject_ref"],
        observed_at=now_iso(),
        provenance={"mode": "SYNTHETIC", "ref": "fixture-gateway-v2", "hardware_verified": False},
    )
    e.update(overrides)
    return e


def wrist_env(session: dict, **overrides) -> dict:
    e = envelope(
        session,
        event_id="evt-wrist-0001",
        device_id="watch-demo",
        device_kind="WEAR_OS",
        body_position="WRIST",
        sequence=2,
        source_id="watch-imu-contract",
        capabilities=[
            {"sensor": "ACCEL", "available": True, "sampling_effective_hz": 50},
            {"sensor": "GYRO", "available": True, "sampling_effective_hz": 50},
        ],
    )
    e.update(overrides)
    return e


def heartbeat(session: dict, **overrides) -> dict:
    hb = copy.deepcopy(json.loads(HEARTBEAT.read_text())["examples"][0])
    hb.update(session_id=session["session_id"], sent_at=now_iso())
    hb.update(overrides)
    return hb


def test_flag_off_returns_404_before_auth(client, monkeypatch):
    monkeypatch.delenv("FG_V12_AGENTS", raising=False)
    s = new_session(client)
    assert client.post("/v1/v2/evidence", json=envelope(s)).status_code == 404
    assert client.post("/v1/v2/evidence", json=envelope(s), headers=auth(s)).status_code == 404
    assert client.post("/v1/v2/coverage/heartbeat", json=heartbeat(s)).status_code == 404
    assert client.get("/v1/v2/coverage").status_code == 404
    assert client.post("/v1/v2/mobility/analyze", json={}).status_code == 404


def test_flag_on_auth_and_role_checks(client, monkeypatch):
    monkeypatch.setenv("FG_V12_AGENTS", "1")
    s = new_session(client)
    assert client.post("/v1/v2/evidence", json=envelope(s)).status_code == 401
    assert client.post("/v1/v2/evidence", json=envelope(s), headers={"Authorization": "Bearer invalido"}).status_code == 401
    assert client.post("/v1/v2/evidence", json=envelope(s), headers=care_auth(s)).status_code == 403
    assert client.get("/v1/v2/coverage").status_code == 401
    assert client.get("/v1/v2/coverage", headers=care_auth(s)).status_code == 200
    other = new_session(client)
    assert client.post("/v1/v2/evidence", json=envelope(other), headers=auth(s)).status_code == 403


def test_evidence_v2_persists_idempotent_and_feeds_agents_sse(client, db, database_url, monkeypatch):
    monkeypatch.setenv("FG_V12_AGENTS", "1")
    s = new_session(client)
    env = envelope(s)
    with psycopg.connect(database_url, autocommit=True) as lconn:
        lconn.execute("LISTEN fg_events")
        r = client.post("/v1/v2/evidence", json=env, headers=auth(s))
        assert r.status_code == 201, r.text
        body = r.json()
        assert body["status"] == "accepted" and body["duplicate"] is False
        assert body["incident_id"]  # kind POSSIBLE_IMPACT válido cria incidente via via v1
        agents = {t["agent"] for t in body["traces"]}
        assert {"device", "clock", "quality", "dedup", "fusion", "coverage"} <= agents
        assert any(t["rule_version"] == "fusion-rules-v2" for t in body["traces"])
        payloads = [json.loads(n.payload) for n in lconn.notifies(timeout=0.8)]
    types = {p.get("type") for p in payloads if p.get("session_id") == s["session_id"]}
    assert "v2_evidence" in types and "v2_coverage" in types
    ev_payload = next(
        p for p in payloads if p.get("type") == "v2_evidence" and p.get("session_id") == s["session_id"]
    )
    assert ev_payload["source"] == env["source"] == "IMU"
    assert ev_payload["source_id"] == env["source_id"] == "phone-imu-contract"

    # Duplicata idêntica → 200 duplicate, sem novas linhas.
    r2 = client.post("/v1/v2/evidence", json=env, headers=auth(s))
    assert r2.status_code == 200 and r2.json()["duplicate"] is True
    # Mesmo event_id com conteúdo diferente → 409.
    changed = envelope(s, features={**env["features"], "peak_accel_g": 9.9})
    assert client.post("/v1/v2/evidence", json=changed, headers=auth(s)).status_code == 409

    rows = db.execute("SELECT count(*) FROM v2_evidence WHERE session_id=%s", (s["session_id"],)).fetchone()
    assert rows[0] == 1
    traces = db.execute("SELECT count(*) FROM v2_agent_traces WHERE session_id=%s", (s["session_id"],)).fetchone()
    assert traces[0] >= 7
    state = db.execute("SELECT state FROM v2_agent_state WHERE session_id=%s", (s["session_id"],)).fetchone()
    assert state and state[0]["state_version"] == "agent-state-v1"
    assert len(state[0]["evidence"]) == 1
    hb = db.execute(
        "SELECT sensor, available FROM v2_heartbeats WHERE session_id=%s ORDER BY sensor", (s["session_id"],)
    ).fetchall()
    assert ("BARO", False) in hb and ("ACCEL", True) in hb


def test_fusion_v2_wrist_trunk_single_incident_and_divergence_retains(client, db, monkeypatch):
    monkeypatch.setenv("FG_V12_AGENTS", "1")
    s = new_session(client)
    trunk = envelope(s, event_id="evt-trunk-0001", sequence=1)
    r1 = client.post("/v1/v2/evidence", json=trunk, headers=auth(s))
    assert r1.status_code == 201
    inc_id = r1.json()["incident_id"]
    assert inc_id
    wrist = wrist_env(s, observed_at=now_iso())
    r2 = client.post("/v1/v2/evidence", json=wrist, headers=auth(s))
    assert r2.status_code == 201, r2.text
    b2 = r2.json()
    assert b2["fusion"]["action"] == "fuse"
    assert b2["fusion"]["rule_version"] == "fusion-rules-v2"
    assert b2["fusion"]["incident_id"] == inc_id
    assert b2["incident_id"] == inc_id
    # Nenhum incidente duplicado criado pela via v1.
    count = db.execute("SELECT count(*) FROM incidents WHERE session_id=%s", (s["session_id"],)).fetchone()[0]
    assert count == 1

    div = wrist_env(
        s,
        event_id="evt-wrist-div",
        kind="NO_IMPACT_OBSERVED",
        sequence=3,
        source_id="watch-imu-div",
        observed_at=now_iso(),
    )
    r3 = client.post("/v1/v2/evidence", json=div, headers=auth(s))
    assert r3.status_code == 201, r3.text
    b3 = r3.json()
    assert b3["fusion"]["action"] == "diverge"
    assert "fusion-v2:retains_incident" in b3["fusion"]["reasons"]
    status_after = db.execute("SELECT status FROM incidents WHERE incident_id=%s", (inc_id,)).fetchone()[0]
    assert status_after == "CHECK_IN"  # divergência não cancela nem resolve


def test_fusion_v2_timeline_and_summary_without_duplicate(client, db, monkeypatch):
    monkeypatch.setenv("FG_V12_AGENTS", "1")
    s = new_session(client)
    trunk = envelope(s, event_id="evt-trunk-fusion-1", body_position="CHEST", sequence=1)
    r1 = client.post("/v1/v2/evidence", json=trunk, headers=auth(s))
    assert r1.status_code == 201, r1.text
    inc_id = r1.json()["incident_id"]
    assert inc_id

    wrist = wrist_env(s, event_id="evt-wrist-fusion-1", observed_at=now_iso(), sequence=2)
    r2 = client.post("/v1/v2/evidence", json=wrist, headers=auth(s))
    assert r2.status_code == 201, r2.text
    assert r2.json()["fusion"]["action"] == "fuse"
    assert r2.json()["incident_id"] == inc_id

    tl = client.get(f"/v1/incidents/{inc_id}/timeline", headers=care_auth(s)).json()["timeline"]
    fusions = [e for e in tl if e["type"] == "FUSION"]
    assert len(fusions) == 1
    assert fusions[0]["rule_version"] == "fusion-rules-v2"
    assert fusions[0]["actor_type"] == "SYSTEM"
    assert "fusion-v2:wrist_trunk_pair" in fusions[0]["reasons"]

    # Retry idêntico (200 duplicate) não duplica a entrada FUSION.
    r2b = client.post("/v1/v2/evidence", json=wrist, headers=auth(s))
    assert r2b.status_code == 200 and r2b.json()["duplicate"] is True
    tl2 = client.get(f"/v1/incidents/{inc_id}/timeline", headers=care_auth(s)).json()["timeline"]
    assert sum(1 for e in tl2 if e["type"] == "FUSION") == 1

    # Divergência registra nova FUSION v2 sem alterar o status.
    div = wrist_env(
        s,
        event_id="evt-wrist-fusion-div",
        kind="NO_IMPACT_OBSERVED",
        features={"window_s": 1.5},
        sequence=3,
        observed_at=now_iso(),
    )
    r3 = client.post("/v1/v2/evidence", json=div, headers=auth(s))
    assert r3.status_code == 201, r3.text
    assert r3.json()["fusion"]["action"] == "diverge"
    tl3 = client.get(f"/v1/incidents/{inc_id}/timeline", headers=care_auth(s)).json()["timeline"]
    fusions3 = [e for e in tl3 if e["type"] == "FUSION"]
    assert len(fusions3) == 2
    assert all(f["rule_version"] == "fusion-rules-v2" for f in fusions3)
    assert "fusion-v2:retains_incident" in fusions3[-1]["reasons"]
    assert client.get(f"/v1/incidents/{inc_id}/timeline", headers=care_auth(s)).json()["incident"]["status"] == "CHECK_IN"

    sm = client.get(f"/v1/incidents/{inc_id}/summary", headers=care_auth(s)).json()
    assert any("fusion-rules-v2" in f["text"] for f in sm["facts"])


def test_heartbeat_v2_and_adaptive_coverage_thresholds(client, db, monkeypatch):
    monkeypatch.setenv("FG_V12_AGENTS", "1")
    s = new_session(client)
    r = client.post("/v1/v2/coverage/heartbeat", json=heartbeat(s), headers=auth(s))
    assert r.status_code == 200, r.text
    assert r.json()["accepted"] is True
    bad = heartbeat(s, received_at=now_iso())
    assert client.post("/v1/v2/coverage/heartbeat", json=bad, headers=auth(s)).status_code == 422

    cov = client.get("/v1/v2/coverage", headers=care_auth(s)).json()
    assert cov["rule_version"] == "coverage-rules-v2"
    states = {(c["device_id"], c["sensor"]): c["state"] for c in cov["coverage"]}
    assert states[("galaxy-a54-demo", "ACCEL")] == "AVAILABLE"
    assert states[("galaxy-a54-demo", "BARO")] == "NOT_SUPPORTED"
    assert cov["aggregate"] == "AVAILABLE"

    # Envelhece o heartbeat no banco para testar os limiares (6 s / 12 s).
    old = datetime.now(UTC) - timedelta(seconds=7)
    db.execute("UPDATE v2_heartbeats SET last_seen_at=%s WHERE session_id=%s", (old, s["session_id"]))
    cov = client.get("/v1/v2/coverage", headers=auth(s)).json()
    states = {(c["device_id"], c["sensor"]): c["state"] for c in cov["coverage"]}
    assert states[("galaxy-a54-demo", "ACCEL")] == "DEGRADED"

    older = datetime.now(UTC) - timedelta(seconds=13)
    db.execute("UPDATE v2_heartbeats SET last_seen_at=%s WHERE session_id=%s", (older, s["session_id"]))
    cov = client.get("/v1/v2/coverage", headers=auth(s)).json()
    assert cov["aggregate"] == "NO_COVERAGE"
    assert all(c["state"] in ("UNAVAILABLE", "NOT_SUPPORTED") for c in cov["coverage"])

    # Novo heartbeat recupera.
    assert client.post("/v1/v2/coverage/heartbeat", json=heartbeat(s, sequence=2), headers=auth(s)).status_code == 200
    cov = client.get("/v1/v2/coverage", headers=auth(s)).json()
    assert cov["aggregate"] == "AVAILABLE"


def test_mobility_flag_off_404_and_production_path_persists_candidates(client, db, monkeypatch):
    monkeypatch.setenv("FG_V12_AGENTS", "1")
    monkeypatch.delenv("FG_V12_MOBILITY", raising=False)
    s = new_session(client)
    from app.mobility.fixtures import synthetic_provenance, walking_window

    body = {
        "session_id": s["session_id"],
        "device_id": "galaxy-a54-demo",
        "device_kind": "PHONE_ANDROID",
        "body_position": "POCKET",
        "input_mode": "SYNTHETIC",
        "provenance": synthetic_provenance("fixture-mobility-v2"),
        "capabilities": [
            {"sensor": "ACCEL", "available": True, "sampling_effective_hz": 50},
            {"sensor": "GYRO", "available": True, "sampling_effective_hz": 50},
        ],
        "samples": walking_window(duration_s=10.0),
        "refs": ["evt-phone-0001"],
        "observed_at": now_iso(),
    }
    assert client.post("/v1/v2/mobility/analyze", json=body, headers=auth(s)).status_code == 404
    monkeypatch.setenv("FG_V12_MOBILITY", "1")
    assert client.post("/v1/v2/mobility/analyze", json=body).status_code == 401
    r = client.post("/v1/v2/mobility/analyze", json=body, headers=auth(s))
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["rule_version"] == "mobility-rules-v1"
    assert len(data["events"]) >= 2
    statuses = {e["status"] for e in data["events"]}
    assert statuses == {"accepted"}
    rows = db.execute(
        "SELECT event_id, kind, record FROM v2_evidence WHERE session_id=%s", (s["session_id"],)
    ).fetchall()
    stored_kinds = {r[1] for r in rows}
    assert "GAIT_WINDOW_SUMMARY" in stored_kinds
    assert "ACTIVITY_SEGMENT" in stored_kinds
    for r in rows:
        assert r[2]["refs"] == ["evt-phone-0001"]
        assert r[2]["rule_version"] == "mobility-rules-v1"
        assert r[2]["provenance"]["mode"] == "SYNTHETIC"

    # Retry idêntico → todos duplicados (idempotência determinística).
    r2 = client.post("/v1/v2/mobility/analyze", json=body, headers=auth(s))
    assert r2.status_code == 200
    assert {e["status"] for e in r2.json()["events"]} == {"duplicate"}
    count = db.execute("SELECT count(*) FROM v2_evidence WHERE session_id=%s", (s["session_id"],)).fetchone()[0]
    assert count == len(rows)


def test_heartbeat_v2_rejects_fields_outside_frozen_contract(client, monkeypatch):
    monkeypatch.setenv("FG_V12_AGENTS", "1")
    s = new_session(client)
    note_sensor = heartbeat(s, sensors=[{"sensor": "ACCEL", "available": True, "note": "extra"}])
    assert client.post("/v1/v2/coverage/heartbeat", json=note_sensor, headers=auth(s)).status_code == 422
    extra_quality = heartbeat(s, quality={"state": "VALID", "reasons": [], "extra": 1})
    assert client.post("/v1/v2/coverage/heartbeat", json=extra_quality, headers=auth(s)).status_code == 422
    too_many_reasons = heartbeat(s, quality={"state": "DEGRADED", "reasons": ["x"] * 17})
    assert client.post("/v1/v2/coverage/heartbeat", json=too_many_reasons, headers=auth(s)).status_code == 422


def test_mobility_malformed_returns_422_and_1200_samples_is_accepted(client, monkeypatch):
    monkeypatch.setenv("FG_V12_AGENTS", "1")
    monkeypatch.setenv("FG_V12_MOBILITY", "1")
    s = new_session(client)
    from app.mobility.fixtures import synthetic_provenance, walking_window

    base = {
        "session_id": s["session_id"],
        "device_id": "galaxy-a54-demo",
        "device_kind": "PHONE_ANDROID",
        "body_position": "POCKET",
        "input_mode": "SYNTHETIC",
        "provenance": synthetic_provenance("fixture-mobility-v2"),
        "capabilities": [{"sensor": "ACCEL", "available": True, "sampling_effective_hz": 50}],
        "samples": walking_window(duration_s=2.0),
        "refs": ["evt-phone-0001"],
        "observed_at": now_iso(),
    }
    base["input_mode"] = "SYNTHETIC"
    bad_prov = {**base, "provenance": {"mode": "SYNTHETIC"}}  # falta ref
    r = client.post("/v1/v2/mobility/analyze", json=bad_prov, headers=auth(s))
    assert r.status_code == 422, r.text
    assert r.json()["detail"]["code"] == "mobility_request_invalid"
    bad_refs = {**base, "refs": ["ref inválida com espaço"]}
    assert client.post("/v1/v2/mobility/analyze", json=bad_refs, headers=auth(s)).status_code == 422

    big = {**base, "samples": walking_window(duration_s=23.98, hz=50.0)[:1200]}  # 1200 amostras
    assert len(big["samples"]) == 1200
    r2 = client.post("/v1/v2/mobility/analyze", json=big, headers=auth(s))
    assert r2.status_code == 200, r2.text[:300]
    assert len(r2.json()["events"]) >= 1


def test_v2_evidence_enters_incident_timeline_without_duplicate_on_retry(client, db, monkeypatch):
    monkeypatch.setenv("FG_V12_AGENTS", "1")
    monkeypatch.delenv("FG_LLM_ENABLED", raising=False)
    s = new_session(client)
    env = envelope(s)
    r = client.post("/v1/v2/evidence", json=env, headers=auth(s))
    assert r.status_code == 201, r.text
    inc = r.json()["incident_id"]
    assert inc
    tl = client.get(f"/v1/incidents/{inc}/timeline", headers=care_auth(s))
    assert tl.status_code == 200, tl.text
    entries = tl.json()["timeline"]
    v2 = [e for e in entries if e["type"] == "V2_EVIDENCE"]
    assert len(v2) == 1
    item = v2[0]["v2_evidence"]
    assert item["event_id"] == env["event_id"]
    assert item["device_id"] == env["device_id"]
    assert item["device_kind"] == env["device_kind"]
    assert item["body_position"] == env["body_position"]
    assert item["kind"] == env["kind"]
    assert item["input_mode"] == "SYNTHETIC"
    assert item["source"] == "IMU" and item["source_id"] == "phone-imu-contract"
    assert item["provenance_mode"] == "SYNTHETIC"
    assert item["quality_state"] == env["quality"]["state"]
    # Retry idempotente (200 duplicate) NÃO duplica a entrada na timeline.
    assert client.post("/v1/v2/evidence", json=env, headers=auth(s)).status_code == 200
    entries2 = client.get(f"/v1/incidents/{inc}/timeline", headers=care_auth(s)).json()["timeline"]
    assert sum(1 for e in entries2 if e["type"] == "V2_EVIDENCE") == 1
    # Resumo determinístico continua igual em forma (sem `ai` com flag LLM desligada) e cita o evento v2.
    sm = client.get(f"/v1/incidents/{inc}/summary", headers=care_auth(s))
    assert sm.status_code == 200
    body = sm.json()
    assert "ai" not in body
    assert any("Evidência v2" in f["text"] for f in body["facts"])
    assert any(env["event_id"] in f["refs"] for f in body["facts"])
