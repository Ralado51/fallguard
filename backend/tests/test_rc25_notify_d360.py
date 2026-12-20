"""rc25: adaptador WHATSAPP_D360_SANDBOX (sandbox 360dialog) — HTTP mockado, sem envio real."""

from __future__ import annotations

import json
import logging
from datetime import UTC, datetime as dt

import pytest

from app.notify import NotifyService, SimulatedAdapter, WhatsAppD360SandboxAdapter, build_adapters, load_config
from app.notify.adapters import D360_SANDBOX_URL, DeliveryMessage

FIXED_UTC = dt(2026, 12, 19, 15, 38, tzinfo=UTC)


def _session(client) -> dict:
    r = client.post("/v1/demo/sessions")
    assert r.status_code == 201, r.text
    return r.json()


def _auth(s: dict) -> dict:
    return {"Authorization": f"Bearer {s['token']}"}


class HTTPRecorder:
    def __init__(self, status: int = 200, body: dict | None = None):
        self.status = status
        self.body = body if body is not None else {"messages": [{"id": "wamid.1"}]}
        self.calls: list[dict] = []

    def __call__(self, url, headers, payload, timeout):
        self.calls.append({"url": url, "headers": headers, "payload": payload, "timeout": timeout})
        return self.status, json.dumps(self.body)


@pytest.fixture
def set_notifier(client):
    store = client.app.state.store
    previous = store.notifier

    def _apply(service: NotifyService) -> NotifyService:
        service.paused = True
        store.notifier = service
        return service

    yield _apply
    store.notifier = previous


def test_d360_payload_uses_own_key_per_recipient_and_same_text_as_email():
    http = HTTPRecorder()
    adapter = WhatsAppD360SandboxAdapter(
        recipients=[("5511999991234", "chave-a-secreta"), ("5521988884321", "chave-b-secreta")],
        timeout_s=3.0,
        http_post=http,
    )
    msg = DeliveryMessage(
        incident_id="inc-1",
        session_id="session-1",
        kind_label="Possível queda",
        sensors=("Câmera (visão)",),
        occurred_at=FIXED_UTC,
        link="https://demo.example.org/incidents/inc-1",
    )
    assert adapter.recipients() == [("5511999991234", "****1234"), ("5521988884321", "****4321")]
    assert adapter.send("5511999991234", msg).status == "SENT"
    assert adapter.send("5521988884321", msg).status == "SENT"
    assert len(http.calls) == 2
    c1, c2 = http.calls
    assert c1["url"] == D360_SANDBOX_URL == "https://waba-sandbox.360dialog.io/v1/messages"
    assert c1["headers"]["D360-API-KEY"] == "chave-a-secreta"
    assert c2["headers"]["D360-API-KEY"] == "chave-b-secreta"
    assert c1["payload"]["messaging_product"] == "whatsapp"
    assert c1["payload"]["recipient_type"] == "individual"
    assert c1["payload"]["to"] == "5511999991234"
    assert c1["payload"]["type"] == "text"
    body = c1["payload"]["text"]["body"]
    assert body.startswith("FallGuard (TESTE): Possível queda às 12:38")
    assert "Sensores: Câmera (visão)" in body
    assert "Painel: https://demo.example.org/incidents/inc-1" in body
    assert "Protótipo, não aciona emergência" in body
    assert "?" not in body.split("Painel:", 1)[1].splitlines()[0]
    assert c1["timeout"] == 3.0
    # Chave nunca em repr.
    assert "chave-a-secreta" not in repr(adapter) and "chave-b-secreta" not in repr(adapter)
    assert "5511999991234" not in repr(adapter)


def test_d360_failure_and_timeout_have_human_reason_without_key():
    adapter = WhatsAppD360SandboxAdapter(recipients=[("5511999991234", "chave-secreta")], http_post=HTTPRecorder(401, {"meta": {"code": 401, "developer_message": "Invalid API key"}}))
    msg = DeliveryMessage("inc-1", "s", "Pedido de ajuda", (), FIXED_UTC, "/incidents/inc-1")
    res = adapter.send("5511999991234", msg)
    assert res.status == "FAILED"
    assert "360dialog sandbox" in res.reason and "401" in res.reason
    assert "chave-secreta" not in res.reason

    def timeout(*_a):
        raise TimeoutError()

    adapter_t = WhatsAppD360SandboxAdapter(recipients=[("5511999991234", "chave-secreta")], http_post=timeout)
    res_t = adapter_t.send("5511999991234", msg)
    assert res_t.status == "FAILED" and "tempo esgotado" in res_t.reason and "chave-secreta" not in res_t.reason


def test_d360_429_is_failed_with_sandbox_limit_reason_and_never_sent():
    msg = DeliveryMessage("inc-1", "s", "Pedido de ajuda", (), FIXED_UTC, "/incidents/inc-1")
    for body in (
        {"meta": {"code": 429, "message": "Too many requests"}},
        {},
    ):
        adapter = WhatsAppD360SandboxAdapter(
            recipients=[("5511999991234", "chave-secreta")],
            http_post=HTTPRecorder(429, body),
        )
        res = adapter.send("5511999991234", msg)
        assert res.status == "FAILED"
        assert res.reason == "limite do sandbox atingido"
        assert "chave-secreta" not in (res.reason or "")
    # Qualquer outra resposta não 2xx também é FAILED, nunca SENT.
    for status in (400, 401, 403, 500, 503):
        adapter = WhatsAppD360SandboxAdapter(
            recipients=[("5511999991234", "chave-secreta")],
            http_post=HTTPRecorder(status, {"meta": {"code": status, "message": "erro"}}),
        )
        res = adapter.send("5511999991234", msg)
        assert res.status == "FAILED", f"HTTP {status} não pode virar SENT"
        assert res.reason and "360dialog sandbox" in res.reason and str(status) in res.reason


def test_missing_key_or_recipients_falls_back_to_simulated(caplog):
    with caplog.at_level(logging.WARNING):
        cfg = load_config({"FG_NOTIFY_WHATSAPP_D360": "1"})
        assert [a.channel for a in build_adapters(cfg)] == ["SIMULATED"]
        assert isinstance(build_adapters(cfg)[0], SimulatedAdapter)
        cfg2 = load_config({"FG_NOTIFY_WHATSAPP_D360": "1", "FG_D360_RECIPIENTS": "5511999991234:,semdoispontos"})
        assert [a.channel for a in build_adapters(cfg2)] == ["SIMULATED"]
        assert any("FG_D360_RECIPIENTS" in r.message for r in caplog.records)
    # Segredo nunca no repr da config.
    cfg3 = load_config({"FG_NOTIFY_WHATSAPP_D360": "1", "FG_D360_RECIPIENTS": "5511999991234:segredo-xyz"})
    assert "segredo-xyz" not in repr(cfg3)
    adapters = build_adapters(cfg3)
    assert [a.channel for a in adapters] == ["WHATSAPP_D360_SANDBOX"]
    assert "segredo-xyz" not in repr(adapters)


def test_d360_end_to_end_idempotent_masked_and_key_never_leaks(client, set_notifier, caplog):
    secret = "d360-chave-ultra-secreta"
    http = HTTPRecorder()
    adapter = WhatsAppD360SandboxAdapter(recipients=[("5511999991234", secret)], timeout_s=3.0, http_post=http)
    svc = set_notifier(
        NotifyService(client.app.state.store.pool, [adapter], public_base_url="https://demo.example.org", notify_tz="America/Sao_Paulo")
    )
    s = _session(client)
    inc = client.post("/v1/incidents/manual", headers=_auth(s), json={"reason": "teste"}).json()
    inc_id = inc["incident_id"]
    with client.app.state.store.pool.connection() as conn, conn.transaction():
        conn.execute("UPDATE notification_deliveries SET created_at=%s WHERE incident_id=%s", (FIXED_UTC, inc_id))
    items = client.get(f"/v1/incidents/{inc_id}/notifications", headers=_auth(s)).json()["notifications"]
    assert len(items) == 1
    assert items[0]["channel"] == "WHATSAPP_D360_SANDBOX"
    assert items[0]["status"] == "QUEUED"
    assert items[0]["recipient_masked"] == "****1234"
    assert "5511999991234" not in json.dumps(items)

    with caplog.at_level(logging.DEBUG):
        assert svc.process_pending() == 1
    item = client.get(f"/v1/incidents/{inc_id}/notifications", headers=_auth(s)).json()["notifications"][0]
    assert item["status"] == "SENT"
    assert item["adapter"] == "WhatsApp (360dialog sandbox)"
    body = http.calls[0]["payload"]["text"]["body"]
    assert "às 12:38" in body and "Painel: https://demo.example.org/incidents/" in body
    assert s["token"] not in body and secret not in body
    # API, logs e repr sem chave.
    api_json = json.dumps(client.get(f"/v1/incidents/{inc_id}/notifications", headers=_auth(s)).json())
    assert secret not in api_json and "5511999991234" not in api_json
    assert all(secret not in r.getMessage() for r in caplog.records)
    assert secret not in repr(adapter) and secret not in repr(svc)
    # Reenfileirar o mesmo incidente não duplica.
    with client.app.state.store.pool.connection() as conn, conn.transaction():
        from app.models import Incident

        row = conn.execute("SELECT data FROM incidents WHERE incident_id=%s", (inc_id,)).fetchone()
        assert svc.enqueue(conn.cursor(), Incident.model_validate(row[0]), FIXED_UTC) == 0
