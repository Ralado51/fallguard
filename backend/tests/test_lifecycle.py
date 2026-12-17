"""Ciclo de vida do incidente (RF13–RF19): pedido manual, check-in, timeout de teste,
recebimento técnico, reconhecimento e resolução — com transições validadas e timeline append-only."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient

from .test_api import auth, care_auth, evidence, new_session


def _incident(client: TestClient, s: dict) -> str:
    r = client.post("/v1/evidence", json=evidence(s), headers=auth(s))
    assert r.status_code == 201, r.text
    return r.json()["incident_id"]


def _timeline(client: TestClient, s: dict, inc_id: str) -> list[dict]:
    r = client.get(f"/v1/incidents/{inc_id}/timeline", headers=auth(s))
    assert r.status_code == 200, r.text
    return r.json()["timeline"]


# --- RF13 / RF15: pedido manual ------------------------------------------------


def test_rf13_manual_help_creates_test_alert_without_sensors(client):
    s = new_session(client)
    r = client.post("/v1/incidents/manual", json={"reason": "botao de teste"}, headers=auth(s))
    assert r.status_code == 201, r.text
    inc = r.json()
    assert inc["status"] == "ALERT_SENT"
    assert inc["delivery_status"] == "SENT"
    assert inc["mode"] == "TEST"
    assert inc["source_event_ids"] == []
    assert any("manual_help_request" in x for x in inc["reasons"])
    tl = _timeline(client, s, inc["incident_id"])
    assert [(e["from_status"], e["to_status"]) for e in tl if e["type"] == "TRANSITION"] == [
        (None, "ALERT_PENDING"),
        ("ALERT_PENDING", "ALERT_SENT"),
    ]
    assert tl[0]["actor_type"] == "USER"
    assert tl[1]["rule_version"] == "alert-test-policy-v1"
    assert "test_alert_no_real_contact" in tl[1]["reasons"]


def test_rf13_manual_help_requires_auth_and_valid_body(client):
    assert client.post("/v1/incidents/manual", json={}).status_code == 401
    s = new_session(client)
    assert client.post("/v1/incidents/manual", json={"reason": ""}, headers=auth(s)).status_code == 422


# --- RF14 / RF16: check-in -----------------------------------------------------


def test_rf14_candidate_requests_check_in_and_records_time(client):
    s = new_session(client)
    inc_id = _incident(client, s)
    inc = client.get("/v1/incidents", headers=auth(s)).json()[0]
    assert inc["status"] == "CHECK_IN"
    tl = _timeline(client, s, inc_id)
    tr = tl[-1]
    assert tr["from_status"] == "CANDIDATE" and tr["to_status"] == "CHECK_IN"
    assert tr["rule_version"] == "checkin-rules-v1"
    assert tr["at"]


def test_rf16_user_reports_ok_resolves_with_reason(client):
    s = new_session(client)
    inc_id = _incident(client, s)
    r = client.post(f"/v1/incidents/{inc_id}/check-in", json={"response": "ok"}, headers=auth(s))
    assert r.status_code == 200, r.text
    inc = r.json()
    assert inc["status"] == "RESOLVED"
    assert inc["resolution_reason"] == "user_reported_ok"
    assert inc["actor_type"] == "USER"
    tl = _timeline(client, s, inc_id)
    assert tl[-1]["to_status"] == "RESOLVED"
    assert "user_reported_ok" in tl[-1]["reasons"]
    # Evidência original preservada.
    assert tl[0]["type"] == "EVIDENCE"
    # Resolvido é terminal.
    assert client.post(f"/v1/incidents/{inc_id}/resolve", json={"reason": "x"}, headers=care_auth(s)).status_code == 409


def test_rf15_user_requests_help_applies_test_alert_policy(client):
    s = new_session(client)
    inc_id = _incident(client, s)
    r = client.post(f"/v1/incidents/{inc_id}/check-in", json={"response": "need_help"}, headers=auth(s))
    assert r.status_code == 200, r.text
    inc = r.json()
    assert inc["status"] == "ALERT_SENT"
    assert inc["delivery_status"] == "SENT"
    tl = _timeline(client, s, inc_id)
    transitions = [(e["from_status"], e["to_status"]) for e in tl if e["type"] == "TRANSITION"]
    assert transitions[-2:] == [("CHECK_IN", "ALERT_PENDING"), ("ALERT_PENDING", "ALERT_SENT")]
    assert "test_alert_no_real_contact" in tl[-1]["reasons"]


def test_rf15_checkin_timeout_applies_test_alert_policy(client, app_client, db):
    s = new_session(client)
    inc_id = _incident(client, s)
    store = app_client.app.state.store
    # Relógio virtual: desloca updated_at para +1 h para que o laço de background
    # (relógio real) não dispute a transição durante o teste — antes o teste dependia
    # de menos de 10 s de tempo de parede entre criar e aplicar o timeout.
    base = datetime.now(UTC)
    db.execute(
        "UPDATE incidents SET updated_at = %s WHERE incident_id = %s",
        (base + timedelta(hours=1), inc_id),
    )
    # Antes do timeout (padrão 10 s): nada muda.
    assert store.apply_checkin_timeouts(base + timedelta(hours=1)) == 0
    assert client.get("/v1/incidents", headers=auth(s)).json()[0]["status"] == "CHECK_IN"
    later = base + timedelta(hours=1, seconds=60)
    assert store.apply_checkin_timeouts(later) >= 1
    inc = client.get("/v1/incidents", headers=auth(s)).json()[0]
    assert inc["incident_id"] == inc_id
    assert inc["status"] == "ALERT_SENT"
    tl = _timeline(client, s, inc_id)
    assert any("check_in_timeout" in x for x in tl[-2]["reasons"])
    assert tl[-1]["rule_version"] == "alert-test-policy-v1"
    # Idempotente: já não está mais em CHECK_IN.
    assert store.apply_checkin_timeouts(later + timedelta(seconds=60)) == 0


def test_check_in_on_wrong_state_is_409(client):
    s = new_session(client)
    inc_id = client.post("/v1/incidents/manual", json={}, headers=auth(s)).json()["incident_id"]
    assert client.post(f"/v1/incidents/{inc_id}/check-in", json={"response": "ok"}, headers=auth(s)).status_code == 409
    assert client.post(f"/v1/incidents/{inc_id}/check-in", json={"response": "talvez"}, headers=auth(s)).status_code == 422


# --- RF17 / RF18 / RF19: cuidador ----------------------------------------------


def test_rf17_rf18_rf19_receipt_ack_resolve_in_order(client):
    s = new_session(client)
    inc_id = client.post("/v1/incidents/manual", json={}, headers=auth(s)).json()["incident_id"]

    # RF17: reconhecer antes de recebimento é inválido.
    assert client.post(f"/v1/incidents/{inc_id}/ack", headers=care_auth(s)).status_code == 409
    r = client.post(f"/v1/incidents/{inc_id}/receipt", headers=care_auth(s))
    assert r.status_code == 200 and r.json()["status"] == "RECEIVED"
    assert r.json()["actor_type"] == "SYSTEM"

    # RF18: reconhecimento não marca atendimento.
    r = client.post(f"/v1/incidents/{inc_id}/ack", headers=care_auth(s))
    assert r.status_code == 200 and r.json()["status"] == "ACKNOWLEDGED"
    assert r.json()["actor_type"] == "CAREGIVER"
    tl = _timeline(client, s, inc_id)
    assert "not_an_attendance_confirmation" in tl[-1]["reasons"]

    # RF19: resolução exige motivo.
    assert client.post(f"/v1/incidents/{inc_id}/resolve", json={"reason": ""}, headers=care_auth(s)).status_code == 422
    r = client.post(f"/v1/incidents/{inc_id}/resolve", json={"reason": "falso alarme em teste"}, headers=care_auth(s))
    assert r.status_code == 200
    inc = r.json()
    assert inc["status"] == "RESOLVED"
    assert inc["resolution_reason"] == "falso alarme em teste"
    assert inc["audit_version"] >= 5
    # Histórico preservado: evidências/transições anteriores continuam lá.
    tl_after = _timeline(client, s, inc_id)
    assert len(tl_after) > len(tl)
    assert tl_after[0]["from_status"] is None


def test_rf17_receipt_only_from_alert_sent(client):
    s = new_session(client)
    inc_id = _incident(client, s)  # CHECK_IN
    assert client.post(f"/v1/incidents/{inc_id}/receipt", headers=care_auth(s)).status_code == 409


def test_lifecycle_endpoints_enforce_session_isolation(client):
    a, b = new_session(client), new_session(client)
    inc_id = _incident(client, a)
    for path, body, headers in [
        ("check-in", {"response": "ok"}, auth(b)),
        ("receipt", None, care_auth(b)),
        ("ack", None, care_auth(b)),
        ("resolve", {"reason": "x"}, care_auth(b)),
    ]:
        r = client.post(f"/v1/incidents/{inc_id}/{path}", json=body, headers=headers) if body is not None \
            else client.post(f"/v1/incidents/{inc_id}/{path}", headers=headers)
        assert r.status_code == 404, (path, r.status_code)


def test_rf21_late_evidence_does_not_regress_resolved_incident(client):
    s = new_session(client)
    inc_id = _incident(client, s)
    assert client.post(f"/v1/incidents/{inc_id}/check-in", json={"response": "ok"}, headers=auth(s)).json()["status"] == "RESOLVED"
    # Novo evento tardio/fora de ordem não reabre nem altera o incidente resolvido.
    late = evidence(s, "evt-late", sequence=0, observed_at=(datetime.now(UTC) - timedelta(seconds=30)).isoformat())
    r = client.post("/v1/evidence", json=late, headers=auth(s))
    assert r.status_code == 201, r.text
    resolved = [i for i in client.get("/v1/incidents", headers=auth(s)).json() if i["incident_id"] == inc_id][0]
    assert resolved["status"] == "RESOLVED"
    assert resolved["audit_version"] == 3
