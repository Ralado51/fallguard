"""rc19: horário dos avisos usa FG_NOTIFY_TZ (padrão America/Sao_Paulo), não UTC."""

from __future__ import annotations

import email
import json
from datetime import UTC, datetime
from email import policy as email_policy

import pytest

from app.notify import EmailSmtpAdapter, NotifyService, WhatsAppMetaAdapter, load_config
from app.notify.adapters import DEFAULT_NOTIFY_TZ, DeliveryMessage, resolve_notify_tz

FIXED_UTC = datetime(2026, 12, 19, 15, 38, tzinfo=UTC)  # 12:38 em America/Sao_Paulo


def _session(client) -> dict:
    r = client.post("/v1/demo/sessions")
    assert r.status_code == 201, r.text
    return r.json()


def _auth(s: dict) -> dict:
    return {"Authorization": f"Bearer {s['token']}"}


class FakeSMTP:
    def __init__(self, host, port, timeout):
        self.calls: list[tuple] = []

    def starttls(self, context=None):
        self.calls.append(("starttls",))

    def login(self, user, password):
        self.calls.append(("login", user))

    def sendmail(self, from_addr, to_addrs, msg):
        self.calls.append(("sendmail", from_addr, list(to_addrs), msg))

    def quit(self):
        pass


class SMTPFactory:
    def __init__(self):
        self.instances: list[FakeSMTP] = []

    def __call__(self, host, port, timeout):
        inst = FakeSMTP(host, port, timeout)
        self.instances.append(inst)
        return inst


class HTTPRecorder:
    def __init__(self):
        self.calls: list[dict] = []

    def __call__(self, url, headers, payload, timeout):
        self.calls.append({"url": url, "headers": headers, "payload": payload, "timeout": timeout})
        return 200, json.dumps({"messages": [{"id": "wamid.1"}]})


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


def test_delivery_message_uses_sao_paulo_by_default_and_custom_tz():
    msg = DeliveryMessage(
        incident_id="inc-1",
        session_id="session-1",
        kind_label="Possível queda",
        sensors=("Câmera (visão)",),
        occurred_at=FIXED_UTC,
        link="https://demo.example.org/incidents/inc-1",
    )
    assert msg.tz_name == DEFAULT_NOTIFY_TZ == "America/Sao_Paulo"
    assert msg.subject() == "FallGuard (TESTE): Possível queda às 12:38"
    body = msg.body()
    assert "Horário: 12:38 (America/Sao_Paulo)" in body
    assert "15:38" not in body and "15:38" not in msg.subject()
    assert msg.link == "https://demo.example.org/incidents/inc-1"
    assert "token" not in body.lower()

    utc_msg = DeliveryMessage(
        incident_id="inc-1",
        session_id="session-1",
        kind_label="Possível queda",
        sensors=(),
        occurred_at=FIXED_UTC,
        link="/incidents/inc-1",
        tz_name="UTC",
    )
    assert utc_msg.subject().endswith("às 15:38")
    assert "Horário: 15:38 (UTC)" in utc_msg.body()


def test_resolve_notify_tz_default_custom_and_invalid_fallback(caplog):
    tz, name, ok = resolve_notify_tz(None)
    assert ok and name == "America/Sao_Paulo" and tz.key == "America/Sao_Paulo"
    tz2, name2, ok2 = resolve_notify_tz("UTC")
    assert ok2 and name2 == "UTC"
    tz3, name3, ok3 = resolve_notify_tz("Fuso/Inexistente")
    assert not ok3 and name3 == "America/Sao_Paulo" and tz3.key == "America/Sao_Paulo"
    assert load_config({}).notify_tz == "America/Sao_Paulo"
    assert load_config({"FG_NOTIFY_TZ": "UTC"}).notify_tz == "UTC"


def test_smtp_email_and_whatsapp_use_fixed_tz_time_and_link_without_token(client, set_notifier):
    factory = SMTPFactory()
    email_adapter = EmailSmtpAdapter(
        host="smtp.example.org",
        port=465,
        user="bot@example.org",
        password="segredo",
        to=["cuidador@example.org"],
        timeout_s=3.0,
        smtp_ssl_factory=factory,
    )
    svc = set_notifier(
        NotifyService(
            client.app.state.store.pool,
            [email_adapter],
            public_base_url="https://demo.example.org",
            notify_tz=DEFAULT_NOTIFY_TZ,
        )
    )
    s = _session(client)
    inc = client.post("/v1/incidents/manual", headers=_auth(s), json={"reason": "teste"}).json()
    inc_id = inc["incident_id"]

    # Horário fixo do aviso (15:38Z) no banco, para o teste ser determinístico.
    with client.app.state.store.pool.connection() as conn, conn.transaction():
        conn.execute(
            "UPDATE notification_deliveries SET created_at=%s WHERE incident_id=%s",
            (FIXED_UTC, inc_id),
        )

    assert svc.process_pending() == 1
    sent = [c for c in factory.instances[0].calls if c[0] == "sendmail"][0][3]
    parsed = email.message_from_string(sent, policy=email_policy.default)
    assert str(parsed["Subject"]) == "FallGuard (TESTE): Pedido de ajuda às 12:38"
    body = parsed.get_content()
    assert "Horário: 12:38 (America/Sao_Paulo)" in body
    assert f"https://demo.example.org/incidents/{inc_id}" in body
    assert "?" not in body.split("Incidente:", 1)[1].splitlines()[0]
    assert s["token"] not in sent and s["caregiver_token"] not in sent
    assert "token" not in body.lower()

    # WhatsApp (mesmo DeliveryMessage) também usa o fuso configurado.
    http = HTTPRecorder()
    wa = WhatsAppMetaAdapter(
        token="tok", phone_number_id="123", to=["+5511999991234"], timeout_s=3.0, http_post=http
    )
    svc_wa = set_notifier(NotifyService(client.app.state.store.pool, [wa], notify_tz="UTC"))
    s2 = _session(client)
    inc2 = client.post("/v1/incidents/manual", headers=_auth(s2), json={"reason": "teste"}).json()
    with client.app.state.store.pool.connection() as conn, conn.transaction():
        conn.execute(
            "UPDATE notification_deliveries SET created_at=%s WHERE incident_id=%s",
            (FIXED_UTC, inc2["incident_id"]),
        )
    assert svc_wa.process_pending() == 1
    text = http.calls[0]["payload"]["text"]["body"]
    assert "às 15:38" in text and "Horário: 15:38 (UTC)" in text
    assert s2["token"] not in text


def test_invalid_tz_logs_warning_and_uses_default(client, set_notifier, caplog):
    svc = set_notifier(NotifyService(client.app.state.store.pool, [], notify_tz="Fuso/Inexistente"))
    assert svc.notify_tz == "America/Sao_Paulo"
    assert any("FG_NOTIFY_TZ inválido" in r.message for r in caplog.records)
