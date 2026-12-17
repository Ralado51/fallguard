"""GET /v1/v2/mobility/trends (RF36, v1.2): janelas de marcha + tendência candidata mínima.

Fixtures SINTÉTICAS (backend/app/mobility/fixtures.py); nenhuma captura real. A linha LIVE
inserida diretamente no banco é só uma fixture para verificar que o rótulo de modo de entrada
é preservado na leitura — não representa dado real. Saída sempre candidata/experimental.
"""

from __future__ import annotations

import json
from typing import Any

import pytest

from app.mobility import RULE_VERSION
from app.mobility.fixtures import synthetic_provenance, walking_window

from .test_api import auth, care_auth, new_session, now_iso

NOTE = "candidato/experimental; sem rótulo clínico; não é diagnóstico"

FORBIDDEN_CLINICAL_TERMS = (
    "diagnos",
    "diagnóstic",
    "diagnostic",
    "parkinson",
    "dementia",
    "demência",
    "fall risk",
    "risco de queda",
    "prescri",
    "treatment",
    "tratamento",
    "clinical",
    "clínico",
    "clínica",
    "pathology",
    "patologia",
    "disease",
    "doença",
    "medical",
    "médic",
)


def _mobility_body(s: dict, *, cadence_spm: float, input_mode: str = "SYNTHETIC", **overrides: Any) -> dict:
    provenance = (
        synthetic_provenance("fixture-mobility-trends")
        if input_mode == "SYNTHETIC"
        else {"mode": input_mode, "ref": "fixture-mobility-trends", "hardware_verified": False}
    )
    body = {
        "session_id": s["session_id"],
        "device_id": "galaxy-a54-demo",
        "device_kind": "PHONE_ANDROID",
        "body_position": "POCKET",
        "input_mode": input_mode,
        "provenance": provenance,
        "capabilities": [{"sensor": "ACCEL", "available": True, "sampling_effective_hz": 50}],
        "samples": walking_window(duration_s=10.0, cadence_spm=cadence_spm),
        "refs": ["evt-phone-0001"],
        "observed_at": now_iso(),
    }
    body.update(overrides)
    return body


def test_trends_flag_off_404_before_auth(client, monkeypatch):
    monkeypatch.delenv("FG_V12_AGENTS", raising=False)
    monkeypatch.delenv("FG_V12_MOBILITY", raising=False)
    s = new_session(client)
    assert client.get("/v1/v2/mobility/trends").status_code == 404
    assert client.get("/v1/v2/mobility/trends", headers=auth(s)).status_code == 404
    monkeypatch.setenv("FG_V12_AGENTS", "1")
    assert client.get("/v1/v2/mobility/trends").status_code == 404
    assert client.get("/v1/v2/mobility/trends", headers=auth(s)).status_code == 404


def test_trends_auth_and_session_scope(client, monkeypatch):
    monkeypatch.setenv("FG_V12_AGENTS", "1")
    monkeypatch.setenv("FG_V12_MOBILITY", "1")
    s = new_session(client)
    assert client.get("/v1/v2/mobility/trends").status_code == 401
    assert client.get("/v1/v2/mobility/trends", headers={"Authorization": "Bearer invalido"}).status_code == 401
    # Cuidador lê (como /v1/v2/coverage); sujeito da própria sessão também.
    assert client.get("/v1/v2/mobility/trends", headers=care_auth(s)).status_code == 200
    assert client.get("/v1/v2/mobility/trends", headers=auth(s)).status_code == 200

    # Janela de outra sessão não vaza.
    other = new_session(client)
    r = client.post("/v1/v2/mobility/analyze", json=_mobility_body(other, cadence_spm=110.0), headers=auth(other))
    assert r.status_code == 200, r.text
    data = client.get("/v1/v2/mobility/trends", headers=care_auth(s)).json()
    assert data["session_id"] == s["session_id"]
    assert data["windows"] == []
    assert data["trend"] is None


def test_trends_empty_session_is_neutral(client, monkeypatch):
    monkeypatch.setenv("FG_V12_AGENTS", "1")
    monkeypatch.setenv("FG_V12_MOBILITY", "1")
    s = new_session(client)
    r = client.get("/v1/v2/mobility/trends", headers=care_auth(s))
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["windows"] == []
    assert data["baseline"] is None
    assert data["trend"] is None
    assert data["rule_version"] == RULE_VERSION
    assert data["note"] == NOTE
    assert data["window_limit"] == 20


def test_trends_windows_modes_and_candidate_trend(client, db, monkeypatch):
    monkeypatch.setenv("FG_V12_AGENTS", "1")
    monkeypatch.setenv("FG_V12_MOBILITY", "1")
    s = new_session(client)
    r1 = client.post(
        "/v1/v2/mobility/analyze", json=_mobility_body(s, cadence_spm=100.0, input_mode="SYNTHETIC"), headers=auth(s)
    )
    assert r1.status_code == 200, r1.text
    r2 = client.post(
        "/v1/v2/mobility/analyze", json=_mobility_body(s, cadence_spm=120.0, input_mode="REPLAY"), headers=auth(s)
    )
    assert r2.status_code == 200, r2.text
    # Fixture LIVE inserida direto no banco só para verificar preservação do rótulo.
    db.execute(
        "INSERT INTO v2_evidence (session_id, event_id, subject_ref, device_id, device_kind, body_position, "
        "kind, input_mode, payload_hash, received_at, record, incident_id) "
        "VALUES (%s,%s,%s,%s,%s,%s,'GAIT_WINDOW_SUMMARY','LIVE',%s, now() + interval '1 second', %s, NULL)",
        (
            s["session_id"],
            "evt-live-fixture-0001",
            s["subject_ref"],
            "galaxy-a54-demo",
            "PHONE_ANDROID",
            "POCKET",
            "hash-live-fixture",
            json.dumps(
                {
                    "observed_at": now_iso(),
                    "features": {
                        "steps_candidate": 18,
                        "cadence_spm": 110.0,
                        "regularity_band": "HIGH",
                        "oscillation_index": 0.2,
                        "window_s": 10.0,
                        "candidate": True,
                    },
                }
            ),
        ),
    )
    r = client.get("/v1/v2/mobility/trends", headers=care_auth(s))
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["rule_version"] == RULE_VERSION
    assert data["note"] == NOTE
    assert data["window_limit"] == 20
    assert len(data["windows"]) == 3
    assert {w["input_mode"] for w in data["windows"]} == {"SYNTHETIC", "REPLAY", "LIVE"}
    allowed = {"steps_candidate", "cadence_spm", "regularity_band", "oscillation_index", "window_s", "candidate"}
    for w in data["windows"]:
        assert set(w["features"]) <= allowed
        assert w["features"]["candidate"] is True
        assert isinstance(w["features"]["cadence_spm"], (int, float))
        assert w["observed_at"]
        assert w["received_at"]
        assert w["device_id"] == "galaxy-a54-demo"
        assert w["body_position"] == "POCKET"

    base = data["baseline"]
    assert base is not None
    assert base["subject_ref"] == s["subject_ref"]
    assert base["basis"] == "same_subject_only"
    assert base["windows"] == 2  # as duas janelas anteriores à mais recente
    assert base["candidate"] is True
    assert base["rule_version"] == RULE_VERSION

    trend = data["trend"]
    assert trend is not None
    assert trend["metric"] == "cadence_spm"
    assert trend["basis"] == "same_subject_only"
    assert trend["candidate"] is True
    assert trend["rule_version"] == RULE_VERSION
    assert trend["subject_ref"] == s["subject_ref"]
    latest_cadence = data["windows"][-1]["features"]["cadence_spm"]
    assert trend["current_value"] == pytest.approx(latest_cadence, abs=0.01)
    assert trend["baseline_value"] == pytest.approx(base["metrics"]["cadence_spm"], abs=0.01)
    assert trend["delta"] == pytest.approx(trend["current_value"] - trend["baseline_value"], abs=0.01)
    expected_dir = "STABLE" if abs(trend["delta"]) <= 0.05 * abs(trend["baseline_value"]) else (
        "UP" if trend["delta"] > 0 else "DOWN"
    )
    assert trend["direction"] == expected_dir


def test_trends_single_window_has_no_invented_trend(client, monkeypatch):
    monkeypatch.setenv("FG_V12_AGENTS", "1")
    monkeypatch.setenv("FG_V12_MOBILITY", "1")
    s = new_session(client)
    assert client.post(
        "/v1/v2/mobility/analyze", json=_mobility_body(s, cadence_spm=110.0), headers=auth(s)
    ).status_code == 200
    data = client.get("/v1/v2/mobility/trends", headers=care_auth(s)).json()
    assert len(data["windows"]) == 1
    assert data["baseline"] is None
    assert data["trend"] is None


def _walk_strings(obj: Any) -> list[str]:
    if isinstance(obj, dict):
        out: list[str] = []
        for k, v in obj.items():
            out.append(str(k))
            out.extend(_walk_strings(v))
        return out
    if isinstance(obj, list):
        out = []
        for item in obj:
            out.extend(_walk_strings(item))
        return out
    if isinstance(obj, str):
        return [obj]
    return []


def test_trends_no_clinical_wording(client, monkeypatch):
    monkeypatch.setenv("FG_V12_AGENTS", "1")
    monkeypatch.setenv("FG_V12_MOBILITY", "1")
    s = new_session(client)
    for cadence in (100.0, 120.0):
        assert client.post(
            "/v1/v2/mobility/analyze", json=_mobility_body(s, cadence_spm=cadence), headers=auth(s)
        ).status_code == 200
    data = client.get("/v1/v2/mobility/trends", headers=care_auth(s)).json()
    assert data["note"] == NOTE
    assert "candidato/experimental" in data["note"]
    assert "não é diagnóstico" in data["note"]
    # Fora da nota de negação explícita, nenhum termo clínico nos campos de dados.
    payload_without_note = {k: v for k, v in data.items() if k != "note"}
    for text in _walk_strings(payload_without_note):
        lowered = text.lower()
        for term in FORBIDDEN_CLINICAL_TERMS:
            assert term not in lowered, f"forbidden clinical term {term!r} in {text!r}"
