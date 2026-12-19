"""rc18: transição pedida para o estado atual é idempotente (200, sem nova linha na timeline).

Demais regras do ciclo continuam estritas: transições inválidas seguem 409.
"""

from __future__ import annotations

from datetime import UTC, datetime


def _session(client) -> dict:
    r = client.post("/v1/demo/sessions")
    assert r.status_code == 201, r.text
    return r.json()


def _auth(s: dict) -> dict:
    return {"Authorization": f"Bearer {s['token']}"}


def _care(s: dict) -> dict:
    return {"Authorization": f"Bearer {s['caregiver_token']}"}


def _evidence(s: dict) -> dict:
    return {
        "schema_version": "1.0",
        "event_id": "evt-rc18-1",
        "session_id": s["session_id"],
        "subject_ref": s["subject_ref"],
        "source": "VISION",
        "input_mode": "SYNTHETIC",
        "source_id": "synthetic-rc18",
        "observed_at": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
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
        "provenance_ref": "manifest:synthetic-rc18@sha256:0123456789ab",
    }


def _timeline(client, s: dict, inc_id: str) -> dict:
    r = client.get(f"/v1/incidents/{inc_id}/timeline", headers=_auth(s))
    assert r.status_code == 200, r.text
    return r.json()


def test_receipt_ack_resolve_repeated_are_idempotent_without_new_timeline_rows(client):
    s = _session(client)
    inc = client.post("/v1/incidents/manual", headers=_auth(s), json={"reason": "teste"}).json()
    inc_id = inc["incident_id"]
    assert inc["status"] == "ALERT_SENT"

    r1 = client.post(f"/v1/incidents/{inc_id}/receipt", headers=_care(s))
    assert r1.status_code == 200
    assert r1.json()["status"] == "RECEIVED"
    tl1 = _timeline(client, s, inc_id)
    assert len(tl1["timeline"]) == len(_timeline(client, s, inc_id)["timeline"])

    # Repetir RECEIVED → RECEIVED: 200, mesmo incidente, sem linha nova nem auditoria nova.
    r2 = client.post(f"/v1/incidents/{inc_id}/receipt", headers=_care(s))
    assert r2.status_code == 200
    assert r2.json()["status"] == "RECEIVED"
    assert r2.json()["audit_version"] == r1.json()["audit_version"]
    tl2 = _timeline(client, s, inc_id)
    assert len(tl2["timeline"]) == len(tl1["timeline"])
    assert sum(1 for e in tl2["timeline"] if e.get("to_status") == "RECEIVED") == 1

    a1 = client.post(f"/v1/incidents/{inc_id}/ack", headers=_care(s))
    assert a1.status_code == 200 and a1.json()["status"] == "ACKNOWLEDGED"
    tl3 = _timeline(client, s, inc_id)
    a2 = client.post(f"/v1/incidents/{inc_id}/ack", headers=_care(s))
    assert a2.status_code == 200
    assert a2.json()["status"] == "ACKNOWLEDGED"
    assert a2.json()["audit_version"] == a1.json()["audit_version"]
    tl4 = _timeline(client, s, inc_id)
    assert len(tl4["timeline"]) == len(tl3["timeline"])
    assert sum(1 for e in tl4["timeline"] if e.get("to_status") == "ACKNOWLEDGED") == 1

    v1 = client.post(f"/v1/incidents/{inc_id}/resolve", headers=_care(s), json={"reason": "resolvido no teste"})
    assert v1.status_code == 200 and v1.json()["status"] == "RESOLVED"
    tl5 = _timeline(client, s, inc_id)
    # Repetir com o MESMO motivo é idempotente (200, sem nova linha).
    v2 = client.post(f"/v1/incidents/{inc_id}/resolve", headers=_care(s), json={"reason": "resolvido no teste"})
    assert v2.status_code == 200
    assert v2.json()["status"] == "RESOLVED"
    assert v2.json()["audit_version"] == v1.json()["audit_version"]
    tl6 = _timeline(client, s, inc_id)
    assert len(tl6["timeline"]) == len(tl5["timeline"])
    assert sum(1 for e in tl6["timeline"] if e.get("to_status") == "RESOLVED") == 1
    # RESOLVED é terminal: trocar o motivo de resolução continua 409.
    v3 = client.post(f"/v1/incidents/{inc_id}/resolve", headers=_care(s), json={"reason": "outro motivo"})
    assert v3.status_code == 409
    assert len(_timeline(client, s, inc_id)["timeline"]) == len(tl6["timeline"])


def test_check_in_repeated_same_answer_is_idempotent(client):
    s = _session(client)
    r = client.post("/v1/evidence", headers=_auth(s), json=_evidence(s))
    assert r.status_code == 201, r.text
    inc_id = r.json()["incident_id"]
    assert _timeline(client, s, inc_id)["incident"]["status"] == "CHECK_IN"

    ok1 = client.post(f"/v1/incidents/{inc_id}/check-in", headers=_auth(s), json={"response": "ok"})
    assert ok1.status_code == 200 and ok1.json()["status"] == "RESOLVED"
    tl1 = _timeline(client, s, inc_id)
    ok2 = client.post(f"/v1/incidents/{inc_id}/check-in", headers=_auth(s), json={"response": "ok"})
    assert ok2.status_code == 200
    assert ok2.json()["status"] == "RESOLVED"
    assert ok2.json()["audit_version"] == ok1.json()["audit_version"]
    tl2 = _timeline(client, s, inc_id)
    assert len(tl2["timeline"]) == len(tl1["timeline"])

    # need_help repetido: CHECK_IN → ALERT_SENT; segunda vez 200 sem nova linha.
    s2 = _session(client)
    r2 = client.post("/v1/evidence", headers=_auth(s2), json={**_evidence(s2), "event_id": "evt-rc18-2"})
    inc2 = r2.json()["incident_id"]
    h1 = client.post(f"/v1/incidents/{inc2}/check-in", headers=_auth(s2), json={"response": "need_help"})
    assert h1.status_code == 200 and h1.json()["status"] == "ALERT_SENT"
    tl3 = _timeline(client, s2, inc2)
    h2 = client.post(f"/v1/incidents/{inc2}/check-in", headers=_auth(s2), json={"response": "need_help"})
    assert h2.status_code == 200
    assert h2.json()["status"] == "ALERT_SENT"
    assert h2.json()["audit_version"] == h1.json()["audit_version"]
    assert len(_timeline(client, s2, inc2)["timeline"]) == len(tl3["timeline"])


def test_invalid_transitions_still_409(client):
    s = _session(client)
    r = client.post("/v1/evidence", headers=_auth(s), json=_evidence(s))
    inc_id = r.json()["incident_id"]
    # CHECK_IN não pode receber ACK nem receipt (regras do ciclo preservadas).
    assert client.post(f"/v1/incidents/{inc_id}/ack", headers=_care(s)).status_code == 409
    assert client.post(f"/v1/incidents/{inc_id}/receipt", headers=_care(s)).status_code == 409
    # need_help depois de RECEIVED continua inválido (não relaxa o ciclo).
    m = client.post("/v1/incidents/manual", headers=_auth(s), json={"reason": "teste"}).json()
    assert client.post(f"/v1/incidents/{m['incident_id']}/receipt", headers=_care(s)).status_code == 200
    assert client.post(
        f"/v1/incidents/{m['incident_id']}/check-in", headers=_auth(s), json={"response": "need_help"}
    ).status_code == 409
    # check-in ok depois de resolução que NÃO foi do usuário continua inválido (não relaxa).
    r2 = client.post("/v1/evidence", headers=_auth(s), json={**_evidence(s), "event_id": "evt-rc18-3", "source_id": "synthetic-rc18-3"})
    inc3 = r2.json()["incident_id"]
    client.post(f"/v1/incidents/{inc3}/check-in", headers=_auth(s), json={"response": "need_help"})
    client.post(f"/v1/incidents/{inc3}/receipt", headers=_care(s))
    client.post(f"/v1/incidents/{inc3}/resolve", headers=_care(s), json={"reason": "cuidador resolveu"})
    assert client.post(
        f"/v1/incidents/{inc3}/check-in", headers=_auth(s), json={"response": "ok"}
    ).status_code == 409
