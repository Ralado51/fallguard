"""Testes do slice G1: sessões, evidência idempotente, incidente CANDIDATE e timeline."""

from __future__ import annotations

import copy
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient

from app.main import MAX_BODY_BYTES

def new_session(client: TestClient) -> dict:
    r = client.post("/v1/demo/sessions")
    assert r.status_code == 201, r.text
    return r.json()


def auth(s: dict) -> dict:
    """Credencial da pessoa monitorada (papel SUBJECT, RF25)."""
    return {"Authorization": f"Bearer {s['token']}"}


def care_auth(s: dict) -> dict:
    """Credencial do painel do cuidador (papel CAREGIVER, RF25)."""
    return {"Authorization": f"Bearer {s['caregiver_token']}"}


def now_iso() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


def evidence(s: dict, event_id: str = "evt-0001", **over) -> dict:
    """Evidência válida, no formato que o spike envia (fixture SINTÉTICA de contrato)."""
    ev = {
        "schema_version": "1.0",
        "event_id": event_id,
        "session_id": s["session_id"],
        "subject_ref": s["subject_ref"],
        "source": "VISION",
        "input_mode": "SYNTHETIC",
        "source_id": "synthetic-walk-fall",
        "observed_at": now_iso(),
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
            "media_offset_s": 4.1,
            "quality_rules": "quality-v1",
        },
        "detector_version": "vision-rules-v1",
        "provenance_ref": "manifest:synthetic-walk-fall-v1@sha256:0123456789ab",
    }
    ev.update(over)
    return ev


# --- sessões ---------------------------------------------------------------


def test_session_creation_returns_ephemeral_credentials_without_personal_data(client):
    s = new_session(client)
    assert s["mode"] == "TEST"
    assert s["session_id"].startswith("session-")
    assert s["subject_ref"].startswith("subject-demo-")
    assert len(s["token"]) >= 32
    assert len(s["caregiver_token"]) >= 32
    assert s["token"] != s["caregiver_token"]
    assert set(s) == {"session_id", "subject_ref", "token", "caregiver_token", "expires_at", "mode"}


def test_token_is_not_stored_in_plaintext(client, db):
    s = new_session(client)
    row = db.execute("SELECT * FROM sessions WHERE session_id = %s", (s["session_id"],)).fetchone()
    assert row is not None
    assert s["token"] not in repr(row)
    assert s["caregiver_token"] not in repr(row)


# --- autenticação / isolamento (RF25) --------------------------------------


@pytest.mark.parametrize("headers", [{}, {"Authorization": "Bearer nao-existe"}, {"Authorization": "Basic abc"}])
def test_evidence_requires_valid_session_token(client, headers):
    s = new_session(client)
    r = client.post("/v1/evidence", json=evidence(s), headers=headers)
    assert r.status_code == 401


def test_session_id_in_body_is_not_authentication(client):
    a, b = new_session(client), new_session(client)
    # Token de A tentando gravar evidência na sessão de B.
    r = client.post("/v1/evidence", json=evidence(b), headers=auth(a))
    assert r.status_code == 403


def test_subject_must_belong_to_session(client):
    s = new_session(client)
    r = client.post("/v1/evidence", json=evidence(s, subject_ref="subject-demo-outro"), headers=auth(s))
    assert r.status_code == 403


def test_sessions_cannot_read_each_others_incidents(client):
    a, b = new_session(client), new_session(client)
    inc_id = client.post("/v1/evidence", json=evidence(a), headers=auth(a)).json()["incident_id"]
    assert client.get("/v1/incidents", headers=auth(b)).json() == []
    assert client.get(f"/v1/incidents/{inc_id}/timeline", headers=auth(b)).status_code == 404
    assert client.get(f"/v1/incidents/{inc_id}/timeline", headers=auth(a)).status_code == 200


# --- ingestão e incidente ---------------------------------------------------


def test_candidate_evidence_creates_checkin_incident_with_timeline(client):
    s = new_session(client)
    r = client.post("/v1/evidence", json=evidence(s), headers=auth(s))
    assert r.status_code == 201, r.text
    ack = r.json()
    assert ack["status"] == "accepted"
    assert ack["incident_id"]

    incidents = client.get("/v1/incidents", headers=auth(s)).json()
    assert len(incidents) == 1
    inc = incidents[0]
    assert inc["status"] == "CHECK_IN"
    assert inc["source_event_ids"] == ["evt-0001"]
    assert inc["rule_version"] == "incident-rules-v1"
    assert inc["delivery_status"] == "NOT_APPLICABLE"
    assert inc["mode"] == "TEST"
    # Sem heartbeat: desconhecida, nunca "ok".
    assert set(inc["coverage_snapshot"].values()) == {"UNKNOWN"}

    tl = client.get(f"/v1/incidents/{ack['incident_id']}/timeline", headers=auth(s)).json()["timeline"]
    assert [e["type"] for e in tl] == ["EVIDENCE", "TRANSITION", "TRANSITION"]
    ev_entry, tr, tr_checkin = tl
    assert ev_entry["evidence"]["event_id"] == "evt-0001"
    assert ev_entry["evidence"]["received_at"]  # carimbado pelo servidor
    assert ev_entry["evidence"]["detector_version"] == "vision-rules-v1"
    assert tr["from_status"] is None and tr["to_status"] == "CANDIDATE"
    assert tr["actor_type"] == "SYSTEM" and tr["rule_version"] == "incident-rules-v1"
    assert tr_checkin["from_status"] == "CANDIDATE" and tr_checkin["to_status"] == "CHECK_IN"
    assert tr_checkin["rule_version"] == "checkin-rules-v1"


def test_candidate_with_degraded_quality_is_contradictory_and_rejected(client):
    # O detector só emite candidata com tracking adequado: DEGRADED aqui é incoerente.
    s = new_session(client)
    r = client.post(
        "/v1/evidence",
        json=evidence(s, quality={"state": "DEGRADED", "reasons": ["core_out_of_frame:23"]}),
        headers=auth(s),
    )
    assert r.status_code == 422
    assert "candidate_requires_valid_quality" in r.json()["detail"]["violations"]
    assert client.get("/v1/incidents", headers=auth(s)).json() == []


# --- idempotência (RF20) ----------------------------------------------------


def test_same_event_twice_is_idempotent_no_duplicate_incident(client):
    s = new_session(client)
    ev = evidence(s)  # o MESMO payload reenviado (retry)
    first = client.post("/v1/evidence", json=ev, headers=auth(s))
    second = client.post("/v1/evidence", json=ev, headers=auth(s))
    assert first.status_code == 201 and second.status_code == 200
    assert second.json()["status"] == "duplicate"
    assert second.json()["incident_id"] == first.json()["incident_id"]
    assert second.json()["received_at"] == first.json()["received_at"]
    assert len(client.get("/v1/incidents", headers=auth(s)).json()) == 1


def test_many_retries_still_one_incident(client):
    s = new_session(client)
    ev = evidence(s)
    codes = [client.post("/v1/evidence", json=ev, headers=auth(s)).status_code for _ in range(10)]
    assert codes == [201] + [200] * 9
    assert len(client.get("/v1/incidents", headers=auth(s)).json()) == 1


def test_same_event_id_with_different_content_conflicts(client):
    s = new_session(client)
    ev = evidence(s)
    client.post("/v1/evidence", json=ev, headers=auth(s))
    r = client.post("/v1/evidence", json={**ev, "sequence": 2}, headers=auth(s))
    assert r.status_code == 409
    assert len(client.get("/v1/incidents", headers=auth(s)).json()) == 1


def test_same_event_id_in_different_sessions_is_independent(client):
    a, b = new_session(client), new_session(client)
    assert client.post("/v1/evidence", json=evidence(a), headers=auth(a)).status_code == 201
    assert client.post("/v1/evidence", json=evidence(b), headers=auth(b)).status_code == 201


# --- validação do contrato / minimização ------------------------------------


@pytest.mark.parametrize(
    "mutate",
    [
        lambda e: e.update(received_at="2026-12-16T13:00:01Z"),  # carimbo é do servidor
        lambda e: e.update(image="data:image/jpeg;base64,AAAA"),  # campo extra
        lambda e: e["features"].update(landmarks=[[0.1, 0.2]] * 33),  # estrutura não escalar
        lambda e: e["features"].update(blob="A" * 500),  # string longa
        lambda e: e.update(schema_version="2.0"),
        lambda e: e.update(source="CAMERA"),
        lambda e: e.update(input_mode="FAKE"),
        lambda e: e.update(observed_at="2026-12-16T13:00:00"),  # sem fuso
        lambda e: e.update(event_id="../../etc/passwd"),
        lambda e: e.update(sequence=-1),
        lambda e: e.pop("provenance_ref"),
    ],
    ids=[
        "client_received_at",
        "extra_image_field",
        "nested_landmarks",
        "long_string",
        "schema_version",
        "bad_source",
        "bad_mode",
        "naive_datetime",
        "bad_event_id",
        "negative_sequence",
        "missing_provenance",
    ],
)
def test_contract_rejects_invalid_payloads(client, mutate):
    s = new_session(client)
    ev = copy.deepcopy(evidence(s))
    mutate(ev)
    r = client.post("/v1/evidence", json=ev, headers=auth(s))
    assert r.status_code == 422, r.text
    assert client.get("/v1/incidents", headers=auth(s)).json() == []


def test_oversized_body_is_rejected(client):
    s = new_session(client)
    ev = evidence(s)
    ev["pad"] = "x" * (MAX_BODY_BYTES + 1)
    r = client.post("/v1/evidence", json=ev, headers=auth(s))
    assert r.status_code == 413


def test_too_many_features_rejected(client):
    s = new_session(client)
    ev = evidence(s, features={f"f{i}": i for i in range(40)})
    assert client.post("/v1/evidence", json=ev, headers=auth(s)).status_code == 422
