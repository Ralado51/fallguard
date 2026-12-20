"""rc30: leitura somente leitura dos traces dos agentes v2 (incidente e sessão), papel CAREGIVER."""

from __future__ import annotations

from .test_api import auth, care_auth, new_session
from .test_gateway_v2 import envelope


def test_rc30_incident_agents_read_only_caregiver_session_scope(client, db, monkeypatch):
    monkeypatch.setenv("FG_V12_AGENTS", "1")
    s = new_session(client)
    r = client.post("/v1/v2/evidence", json=envelope(s), headers=auth(s))
    assert r.status_code == 201, r.text
    inc_id = r.json()["incident_id"]
    assert inc_id
    before = db.execute("SELECT count(*) FROM v2_agent_traces WHERE session_id=%s", (s["session_id"],)).fetchone()[0]

    # Cuidador da própria sessão lê os traces do incidente (somente leitura).
    res = client.get(f"/v1/incidents/{inc_id}/agents", headers=care_auth(s))
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["incident_id"] == inc_id
    agents = {t["agent"] for t in body["traces"]}
    assert {"device", "clock", "quality", "dedup", "fusion", "coverage"} <= agents
    assert any(t["rule_version"] == "fusion-rules-v2" for t in body["traces"])
    assert all({"at", "rule_version", "decision", "reasons"} <= set(t) for t in body["traces"])
    after = db.execute("SELECT count(*) FROM v2_agent_traces WHERE session_id=%s", (s["session_id"],)).fetchone()[0]
    assert after == before  # leitura não grava nada

    # Sujeito não lê; outra sessão (mesmo cuidador) recebe 404.
    assert client.get(f"/v1/incidents/{inc_id}/agents", headers=auth(s)).status_code == 403
    other = new_session(client)
    assert client.get(f"/v1/incidents/{inc_id}/agents", headers=care_auth(other)).status_code == 404
    assert client.get(f"/v1/incidents/{inc_id}/agents").status_code == 401

    # Lista da sessão para os Insights (cuidador), sem escrita.
    tr = client.get("/v1/v2/agents/traces", headers=care_auth(s))
    assert tr.status_code == 200
    assert len(tr.json()["traces"]) >= 7
    assert client.get("/v1/v2/agents/traces", headers=auth(s)).status_code == 403
    assert client.get("/v1/v2/agents/traces").status_code == 401
    other_tr = client.get("/v1/v2/agents/traces", headers=care_auth(other))
    assert other_tr.status_code == 200 and other_tr.json()["traces"] == []
    assert db.execute("SELECT count(*) FROM v2_agent_traces WHERE session_id=%s", (s["session_id"],)).fetchone()[0] == before


def test_rc30_traces_routes_hidden_when_agents_off(client, monkeypatch):
    monkeypatch.delenv("FG_V12_AGENTS", raising=False)
    s = new_session(client)
    assert client.get("/v1/v2/agents/traces", headers=care_auth(s)).status_code == 404
    inc = client.post("/v1/incidents/manual", json={}, headers=auth(s)).json()
    # A rota de incidente existe sempre (v1.2 front), mas sem traces v2 devolve lista vazia (nada inventado).
    r = client.get(f"/v1/incidents/{inc['incident_id']}/agents", headers=care_auth(s))
    assert r.status_code == 200 and r.json()["traces"] == []
