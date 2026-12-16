"""RF25: papéis de demonstração distintos (SUBJECT × CAREGIVER) e isolamento por token."""

from __future__ import annotations

from fastapi.testclient import TestClient

from .test_api import auth, care_auth, evidence, new_session


def test_session_issues_two_distinct_credentials(client):
    s = new_session(client)
    assert s["token"] and s["caregiver_token"]
    assert s["token"] != s["caregiver_token"]


def test_subject_cannot_perform_caregiver_actions(client):
    s = new_session(client)
    inc_id = client.post("/v1/incidents/manual", json={}, headers=auth(s)).json()["incident_id"]
    for path, body in [("receipt", None), ("ack", None), ("resolve", {"reason": "teste"})]:
        r = client.post(f"/v1/incidents/{inc_id}/{path}", json=body, headers=auth(s)) if body is not None \
            else client.post(f"/v1/incidents/{inc_id}/{path}", headers=auth(s))
        assert r.status_code == 403, (path, r.status_code, r.text)
    # Nada mudou de estado.
    assert client.get("/v1/incidents", headers=auth(s)).json()[0]["status"] == "ALERT_SENT"


def test_caregiver_cannot_perform_subject_actions(client):
    s = new_session(client)
    inc_id = client.post("/v1/incidents/manual", json={}, headers=auth(s)).json()["incident_id"]
    assert client.post("/v1/evidence", json=evidence(s), headers=care_auth(s)).status_code == 403
    assert client.post("/v1/coverage/heartbeat", json={}, headers=care_auth(s)).status_code == 403
    assert client.post("/v1/incidents/manual", json={}, headers=care_auth(s)).status_code == 403
    assert client.post(f"/v1/incidents/{inc_id}/check-in", json={"response": "ok"}, headers=care_auth(s)).status_code == 403


def test_caregiver_can_read_and_act_while_subject_reads_own_session(client):
    s = new_session(client)
    inc_id = client.post("/v1/incidents/manual", json={}, headers=auth(s)).json()["incident_id"]
    # Leitura permitida aos dois papéis da própria sessão.
    for h in (auth(s), care_auth(s)):
        assert client.get("/v1/incidents", headers=h).status_code == 200
        assert client.get(f"/v1/incidents/{inc_id}/timeline", headers=h).status_code == 200
        assert client.get("/v1/coverage", headers=h).status_code == 200
    # Cuidador executa recebimento, reconhecimento e resolução.
    assert client.post(f"/v1/incidents/{inc_id}/receipt", headers=care_auth(s)).json()["status"] == "RECEIVED"
    assert client.post(f"/v1/incidents/{inc_id}/ack", headers=care_auth(s)).json()["status"] == "ACKNOWLEDGED"
    assert client.post(f"/v1/incidents/{inc_id}/resolve", json={"reason": "teste"}, headers=care_auth(s)).json()["status"] == "RESOLVED"


def test_caregiver_token_cannot_access_other_session(client):
    a, b = new_session(client), new_session(client)
    inc_id = client.post("/v1/incidents/manual", json={}, headers=auth(a)).json()["incident_id"]
    assert client.get("/v1/incidents", headers=care_auth(b)).json() == []
    assert client.get(f"/v1/incidents/{inc_id}/timeline", headers=care_auth(b)).status_code == 404
    assert client.post(f"/v1/incidents/{inc_id}/receipt", headers=care_auth(b)).status_code == 404
    # Token de cuidador de A não é aceito como sujeito de B nem vice-versa.
    assert client.post("/v1/incidents/manual", json={}, headers=care_auth(a)).status_code == 403
    assert client.post("/v1/evidence", json=evidence(a), headers=care_auth(b)).status_code == 403


def test_unknown_or_missing_token_rejected(client):
    s = new_session(client)
    assert client.get("/v1/incidents").status_code == 401
    assert client.get("/v1/incidents", headers={"Authorization": "Bearer nao-existe"}).status_code == 401
    assert client.delete("/v1/demo/session", headers=care_auth(s)).status_code == 204
    assert client.get("/v1/incidents", headers=care_auth(s)).status_code == 401
