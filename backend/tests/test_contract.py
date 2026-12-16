"""Contrato cliente ↔ backend: a evidência gerada pelo detector do cliente
(contracts/vision-evidence.v1.json, escrita pelo Vitest a partir de
buildVisionEvidence) precisa ser aceita pelo backend real (formato + semântica).
Fixture SINTÉTICA de contrato; não é dado real."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import Path

from .test_api import auth, new_session

CONTRACT = Path(__file__).resolve().parents[2] / "contracts" / "vision-evidence.v1.json"
IMU_CONTRACT = Path(__file__).resolve().parents[2] / "contracts" / "imu-evidence.v1.json"


def test_client_generated_evidence_is_accepted_by_backend(client):
    assert CONTRACT.exists(), f"contrato ausente: {CONTRACT} (gerado por `npm test` em web/)"
    ev = json.loads(CONTRACT.read_text())
    s = new_session(client)
    ev["session_id"], ev["subject_ref"] = s["session_id"], s["subject_ref"]
    ev["observed_at"] = datetime.now(UTC).isoformat()
    r = client.post("/v1/evidence", json=ev, headers=auth(s))
    assert r.status_code == 201, r.text
    assert r.json()["incident_id"]


def test_imu_contract_envelope_shape():
    """Contrato de hardware (placa/firmware ainda não validados): só o envelope é verificado."""
    assert IMU_CONTRACT.exists(), f"contrato ausente: {IMU_CONTRACT}"
    ev = json.loads(IMU_CONTRACT.read_text())
    assert ev["schema_version"] == "1.0"
    assert ev["source"] == "IMU"
    assert ev["input_mode"] == "LIVE"
    assert ev["kind"] == "POSSIBLE_IMPACT"
    assert ev["detector_version"] == "imu-rules-v1"
    assert set(ev["features"]) == {
        "boot_id",
        "clock_state",
        "window_s",
        "sample_rate_hz",
        "accel_unit",
        "peak_accel_g",
        "free_fall_s",
        "post_impact_still_s",
        "orientation_change_deg",
    }
    assert ev["provenance_ref"].startswith("live-")
    assert "media_offset_s" not in ev["features"]


def test_imu_contract_is_accepted_by_backend(client):
    ev = json.loads(IMU_CONTRACT.read_text())
    s = new_session(client)
    ev["event_id"] = f"evt-imu-contract-{s['session_id']}"
    ev["session_id"], ev["subject_ref"] = s["session_id"], s["subject_ref"]
    ev["observed_at"] = datetime.now(UTC).isoformat()
    r = client.post("/v1/evidence", json=ev, headers=auth(s))
    assert r.status_code == 201, r.text
    assert r.json()["incident_id"]
    tl = client.get(f"/v1/incidents/{r.json()['incident_id']}/timeline", headers=auth(s)).json()["timeline"]
    assert tl[0]["evidence"]["source"] == "IMU"
    assert tl[0]["evidence"]["kind"] == "POSSIBLE_IMPACT"
