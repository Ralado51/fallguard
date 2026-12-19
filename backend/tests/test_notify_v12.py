"""v1.2 (rc16): avisos ao cuidador fora da tela — adaptadores falsos, sem envio real."""

from __future__ import annotations

import json
from datetime import UTC, datetime

import pytest

from app.notify import (
    EmailSmtpAdapter,
    NotifyService,
    SimulatedAdapter,
    WhatsAppMetaAdapter,
    build_adapters,
    load_config,
)
from app.notify.adapters import WA_RESTRICTED_REASON


def _session(client) -> dict:
    r = client.post("/v1/demo/sessions")
    assert r.status_code == 201, r.text
    return r.json()


def _auth(s: dict) -> dict:
    return {"Authorization": f"Bearer {s['token']}"}


def _evidence(s: dict, event_id: str = "evt-notify-1", **over) -> dict:
    ev = {
        "schema_version": "1.0",
        "event_id": event_id,
        "session_id": s["session_id"],
        "subject_ref": s["subject_ref"],
        "source": "VISION",
        "input_mode": "SYNTHETIC",
        "source_id": "synthetic-notify",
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
        "provenance_ref": "manifest:synthetic-notify@sha256:0123456789ab",
    }
    ev.update(over)
    return ev


@pytest.fixture
def set_notifier(client):
    store = client.app.state.store
    previous = store.notifier

    def _apply(service: NotifyService) -> NotifyService:
        service.paused = True  # testes controlam process_pending explicitamente
        store.notifier = service
        return service

    yield _apply
    store.notifier = previous


class FakeSMTP:
    def __init__(self, host, port, timeout, *, fail=None):
        self.host = host
        self.port = port
        self.timeout = timeout
        self.fail = fail
        self.calls: list[tuple] = []

    def starttls(self, context=None):
        self.calls.append(("starttls", context is not None))

    def login(self, user, password):
        self.calls.append(("login", user))

    def sendmail(self, from_addr, to_addrs, msg):
        if self.fail:
            raise self.fail
        self.calls.append(("sendmail", from_addr, list(to_addrs), msg))

    def quit(self):
        self.calls.append(("quit",))


class SMTPFactory:
    def __init__(self, *, fail=None):
        self.instances: list[FakeSMTP] = []
        self.fail = fail

    def __call__(self, host, port, timeout):
        inst = FakeSMTP(host, port, timeout, fail=self.fail)
        self.instances.append(inst)
        return inst


class HTTPRecorder:
    def __init__(self, status: int, body: dict):
        self.status = status
        self.body = body
        self.calls: list[dict] = []

    def __call__(self, url, headers, payload, timeout):
        self.calls.append({"url": url, "headers": headers, "payload": payload, "timeout": timeout})
        return self.status, json.dumps(self.body)


def _email_adapter(factory, to=("cuidador@example.org",), password="segredo-app-123"):
    return EmailSmtpAdapter(
        host="smtp.example.org",
        port=587,
        user="bot@example.org",
        password=password,
        to=list(to),
        timeout_s=3.0,
        smtp_factory=factory,
    )


def _wa_adapter(http, to=("+5511999991234",), token="segredo-wa-456"):
    return WhatsAppMetaAdapter(
        token=token,
        phone_number_id="1234567890",
        to=list(to),
        api_version="v21.0",
        timeout_s=3.0,
        http_post=http,
    )


def test_default_is_simulated_and_creates_one_queued_notice_per_incident(client, set_notifier):
    svc = set_notifier(NotifyService(client.app.state.store.pool, [SimulatedAdapter()]))
    s = _session(client)
    inc = client.post("/v1/incidents/manual", headers=_auth(s), json={"reason": "teste"}).json()

    r = client.get(f"/v1/incidents/{inc['incident_id']}/notifications", headers=_auth(s))
    assert r.status_code == 200
    items = r.json()["notifications"]
    assert len(items) == 1
    assert items[0]["channel"] == "SIMULATED"
    assert items[0]["status"] == "QUEUED"
    assert items[0]["recipient_masked"] == "simulado"

    # O envio acontece depois (assíncrono); a criação do incidente não chamou adaptador.
    assert svc.process_pending() == 1
    items = client.get(f"/v1/incidents/{inc['incident_id']}/notifications", headers=_auth(s)).json()["notifications"]
    assert items[0]["status"] == "SENT"
    assert "simulado" in (items[0]["reason"] or "")

    # Status do aviso é separado do ciclo do incidente; "enviado" não vira recebido/ack.
    timeline = client.get(f"/v1/incidents/{inc['incident_id']}/timeline", headers=_auth(s)).json()
    assert timeline["incident"]["status"] == "ALERT_SENT"
    assert timeline["incident"]["delivery_status"] == "SENT"
    assert "notification" not in json.dumps(timeline).lower()


def test_email_smtp_success_content_masking_and_idempotency(client, set_notifier):
    factory = SMTPFactory()
    secret = "senha-de-app-super-secreta"
    adapter = _email_adapter(factory, to=("cuidador@example.org", "familiar@example.net"), password=secret)
    svc = set_notifier(NotifyService(client.app.state.store.pool, [adapter], public_base_url="https://demo.example.org"))
    s = _session(client)

    ev = _evidence(s)
    r1 = client.post("/v1/evidence", headers=_auth(s), json=ev)
    assert r1.status_code == 201, r1.text
    inc_id = r1.json()["incident_id"]
    # Reenvio idêntico (duplicata idempotente) não cria outro aviso.
    r2 = client.post("/v1/evidence", headers=_auth(s), json=ev)
    assert r2.status_code == 200
    assert r2.json()["status"] == "duplicate"

    items = client.get(f"/v1/incidents/{inc_id}/notifications", headers=_auth(s)).json()["notifications"]
    assert [i["recipient_masked"] for i in items] == ["c***@example.org", "f***@example.net"]
    assert all(i["status"] == "QUEUED" for i in items)
    assert all(i["channel"] == "EMAIL_SMTP" for i in items)

    assert svc.process_pending() == 2
    assert len(factory.instances) == 2
    for inst in factory.instances:
        assert inst.host == "smtp.example.org" and inst.port == 587 and inst.timeout == 3.0
        assert ("starttls", True) in inst.calls
        assert ("login", "bot@example.org") in inst.calls
    sent = [c for inst in factory.instances for c in inst.calls if c[0] == "sendmail"]
    assert len(sent) == 2
    import email
    from email import policy as email_policy

    msg = email.message_from_string(sent[0][3], policy=email_policy.default)
    assert str(msg["Subject"]).startswith("FallGuard (TESTE): Possível queda às ")
    body = msg.get_content()
    assert "Câmera (visão)" in body
    assert f"https://demo.example.org/incidents/{inc_id}" in body
    assert "Protótipo, não aciona emergência" in body
    assert s["token"] not in sent[0][3] and s["caregiver_token"] not in sent[0][3]
    assert "localiza" not in body.lower() or "nenhum dado de localização" in body.lower()

    # API e repr nunca expõem segredo nem destinatário bruto.
    api_json = json.dumps(client.get(f"/v1/incidents/{inc_id}/notifications", headers=_auth(s)).json())
    assert secret not in api_json
    assert "cuidador@example.org" not in api_json
    assert secret not in repr(adapter)
    assert "cuidador@example.org" not in repr(adapter)

    # Enfileirar de novo o mesmo incidente não duplica (idempotência por incidente/canal/destinatário).
    with client.app.state.store.pool.connection() as conn, conn.transaction():
        row = conn.execute(
            "SELECT data FROM incidents WHERE incident_id=%s", (inc_id,)
        ).fetchone()
        from app.models import Incident

        inc = Incident.model_validate(row[0])
        assert svc.enqueue(conn.cursor(), inc, datetime.now(UTC)) == 0


def test_email_smtp_failure_becomes_failed_with_human_reason(client, set_notifier):
    import smtplib

    factory = SMTPFactory(fail=smtplib.SMTPAuthenticationError(535, b"bad credentials"))
    adapter = _email_adapter(factory)
    svc = set_notifier(NotifyService(client.app.state.store.pool, [adapter]))
    s = _session(client)
    inc = client.post("/v1/incidents/manual", headers=_auth(s), json={"reason": "teste"}).json()

    assert svc.process_pending() == 1
    item = client.get(f"/v1/incidents/{inc['incident_id']}/notifications", headers=_auth(s)).json()["notifications"][0]
    assert item["status"] == "FAILED"
    assert "falha no envio de e-mail" in item["reason"]
    assert "535" in item["reason"]
    # Incidente segue seu próprio ciclo, sem alteração pelo aviso.
    tl = client.get(f"/v1/incidents/{inc['incident_id']}/timeline", headers=_auth(s)).json()
    assert tl["incident"]["status"] == "ALERT_SENT"


def test_whatsapp_meta_success_and_130497_human_reason_without_leaking_secret(client, set_notifier):
    token = "token-wa-secreto-xyz"
    ok = HTTPRecorder(200, {"messages": [{"id": "wamid.1"}]})
    adapter = _wa_adapter(ok, token=token)
    svc = set_notifier(NotifyService(client.app.state.store.pool, [adapter]))
    s = _session(client)
    inc = client.post("/v1/incidents/manual", headers=_auth(s), json={"reason": "teste"}).json()
    assert svc.process_pending() == 1
    item = client.get(f"/v1/incidents/{inc['incident_id']}/notifications", headers=_auth(s)).json()["notifications"][0]
    assert item["status"] == "SENT"
    assert item["homologation"] is True
    call = ok.calls[0]
    assert call["url"] == "https://graph.facebook.com/v21.0/1234567890/messages"
    assert call["headers"]["Authorization"] == f"Bearer {token}"
    assert call["payload"]["messaging_product"] == "whatsapp"
    assert call["payload"]["type"] == "text"
    assert call["payload"]["to"] == "+5511999991234"
    assert "FallGuard (TESTE): Pedido de ajuda às " in call["payload"]["text"]["body"]
    assert token not in repr(adapter)
    assert "+5511999991234" not in repr(adapter)
    api_json = json.dumps(client.get(f"/v1/incidents/{inc['incident_id']}/notifications", headers=_auth(s)).json())
    assert token not in api_json and "+5511999991234" not in api_json

    # 130497: falha com motivo humano; nunca vira "enviado".
    restricted = HTTPRecorder(
        400,
        {
            "error": {
                "message": "Business account is restricted from messaging users in this country",
                "type": "OAuthException",
                "code": 130497,
            }
        },
    )
    adapter2 = _wa_adapter(restricted, token=token)
    svc2 = set_notifier(NotifyService(client.app.state.store.pool, [adapter2]))
    s2 = _session(client)
    inc2 = client.post("/v1/incidents/manual", headers=_auth(s2), json={"reason": "teste"}).json()
    assert svc2.process_pending() == 1
    item2 = client.get(f"/v1/incidents/{inc2['incident_id']}/notifications", headers=_auth(s2)).json()["notifications"][0]
    assert item2["status"] == "FAILED"
    assert item2["reason"] == WA_RESTRICTED_REASON
    assert "130497" in item2["reason"] and "Brasil" in item2["reason"]


def test_missing_secret_falls_back_to_simulated_and_env_repr_hides_secrets():
    cfg = load_config(
        {
            "FG_NOTIFY_EMAIL": "1",
            "FG_SMTP_HOST": "smtp.example.org",
            "FG_SMTP_USER": "bot@example.org",
            "FG_NOTIFY_EMAIL_TO": "cuidador@example.org",
            "FG_NOTIFY_WHATSAPP": "1",
            "FG_WA_PHONE_NUMBER_ID": "123",
            "FG_NOTIFY_WHATSAPP_TO": "+5511999991234",
        }
    )
    adapters = build_adapters(cfg)
    assert [a.channel for a in adapters] == ["SIMULATED"]
    assert "smtp_password" not in repr(cfg) and "wa_token" not in repr(cfg)
    # Segredos nunca aparecem no repr da configuração.
    cfg2 = load_config(
        {
            "FG_NOTIFY_EMAIL": "1",
            "FG_SMTP_HOST": "smtp.example.org",
            "FG_SMTP_USER": "bot@example.org",
            "FG_SMTP_PASSWORD": "segredo-smtp",
            "FG_NOTIFY_EMAIL_TO": "cuidador@example.org",
            "FG_NOTIFY_WHATSAPP": "1",
            "FG_WA_TOKEN": "segredo-wa",
            "FG_WA_PHONE_NUMBER_ID": "123",
            "FG_NOTIFY_WHATSAPP_TO": "+5511999991234",
        }
    )
    assert [a.channel for a in build_adapters(cfg2)] == ["EMAIL_SMTP", "WHATSAPP_META"]
    assert "segredo-smtp" not in repr(cfg2) and "segredo-wa" not in repr(cfg2)
    assert "segredo-smtp" not in repr(build_adapters(cfg2))
    assert "segredo-wa" not in repr(build_adapters(cfg2))


def test_v11_endpoints_unchanged_and_notifications_isolated_by_session(client, set_notifier):
    set_notifier(NotifyService(client.app.state.store.pool, [SimulatedAdapter()]))
    s1 = _session(client)
    s2 = _session(client)
    inc = client.post("/v1/incidents/manual", headers=_auth(s1), json={"reason": "teste"}).json()
    # Incidente de outra sessão é indistinguível de inexistente.
    assert client.get(f"/v1/incidents/{inc['incident_id']}/notifications", headers=_auth(s2)).status_code == 404
    # Payload do incidente v1.1 continua sem campos de notificação.
    assert "notifications" not in inc and "notification_status" not in inc
    assert client.get(f"/v1/incidents/{inc['incident_id']}/timeline", headers=_auth(s1)).status_code == 200


def _email_adapter_custom(
    factory=None,
    ssl_factory=None,
    *,
    port=587,
    tls=None,
    sender=None,
    to=("cuidador@example.org",),
    password="segredo-app-123",
):
    return EmailSmtpAdapter(
        host="smtp.example.org",
        port=port,
        user="bot@example.org",
        password=password,
        to=list(to),
        timeout_s=3.0,
        smtp_factory=factory,
        smtp_ssl_factory=ssl_factory,
        tls=tls,
        sender=sender,
    )


def test_email_smtp_port_465_uses_implicit_ssl_without_starttls(client, set_notifier):
    """Configuração validada pelo PO: Hostinger smtp.hostinger.com:465 com SSL implícito."""
    ssl_factory = SMTPFactory()
    plain_factory = SMTPFactory()
    adapter = _email_adapter_custom(ssl_factory=ssl_factory, factory=plain_factory, port=465)
    assert adapter.tls_mode == "ssl"
    svc = set_notifier(NotifyService(client.app.state.store.pool, [adapter]))
    s = _session(client)
    inc = client.post("/v1/incidents/manual", headers=_auth(s), json={"reason": "teste"}).json()
    assert svc.process_pending() == 1

    assert len(plain_factory.instances) == 0, "porta 465 não pode abrir SMTP simples"
    assert len(ssl_factory.instances) == 1
    inst = ssl_factory.instances[0]
    assert (inst.host, inst.port, inst.timeout) == ("smtp.example.org", 465, 3.0)
    assert not any(c[0] == "starttls" for c in inst.calls), "SSL implícito não chama STARTTLS"
    assert ("login", "bot@example.org") in inst.calls
    sent = [c for c in inst.calls if c[0] == "sendmail"]
    assert len(sent) == 1
    assert sent[0][1] == "bot@example.org"  # remetente padrão = FG_SMTP_USER
    assert "From: bot@example.org" in sent[0][3]
    item = client.get(f"/v1/incidents/{inc['incident_id']}/notifications", headers=_auth(s)).json()["notifications"][0]
    assert item["status"] == "SENT"


def test_email_smtp_tls_override_and_sender_from(client, set_notifier):
    # FG_SMTP_TLS=ssl força SSL implícito mesmo em 587.
    ssl_factory = SMTPFactory()
    plain_factory = SMTPFactory()
    adapter_ssl = _email_adapter_custom(
        ssl_factory=ssl_factory, factory=plain_factory, port=587, tls="ssl", sender="fallguard@example.org"
    )
    assert adapter_ssl.tls_mode == "ssl" and adapter_ssl.sender == "fallguard@example.org"
    svc = set_notifier(NotifyService(client.app.state.store.pool, [adapter_ssl]))
    s = _session(client)
    client.post("/v1/incidents/manual", headers=_auth(s), json={"reason": "teste"})
    assert svc.process_pending() == 1
    assert len(plain_factory.instances) == 0 and len(ssl_factory.instances) == 1
    inst = ssl_factory.instances[0]
    assert not any(c[0] == "starttls" for c in inst.calls)
    sent = [c for c in inst.calls if c[0] == "sendmail"][0]
    assert sent[1] == "fallguard@example.org"
    assert "From: fallguard@example.org" in sent[3]

    # FG_SMTP_TLS=starttls força STARTTLS mesmo em 465.
    ssl_factory2 = SMTPFactory()
    plain_factory2 = SMTPFactory()
    adapter_tls = _email_adapter_custom(ssl_factory=ssl_factory2, factory=plain_factory2, port=465, tls="starttls")
    assert adapter_tls.tls_mode == "starttls"
    svc2 = set_notifier(NotifyService(client.app.state.store.pool, [adapter_tls]))
    s2 = _session(client)
    client.post("/v1/incidents/manual", headers=_auth(s2), json={"reason": "teste"})
    assert svc2.process_pending() == 1
    assert len(ssl_factory2.instances) == 0 and len(plain_factory2.instances) == 1
    assert ("starttls", True) in plain_factory2.instances[0].calls


def test_build_adapters_reads_tls_and_from_from_env():
    base = {
        "FG_NOTIFY_EMAIL": "1",
        "FG_SMTP_HOST": "smtp.hostinger.com",
        "FG_SMTP_PORT": "465",
        "FG_SMTP_USER": "contato@jjnetwork.com.br",
        "FG_SMTP_PASSWORD": "segredo-hostinger",
        "FG_NOTIFY_EMAIL_TO": "cuidador@example.org",
    }
    cfg = load_config(base)
    adapter = build_adapters(cfg)[0]
    assert isinstance(adapter, EmailSmtpAdapter)
    assert adapter.port == 465 and adapter.tls_mode == "ssl"
    assert adapter.sender == "contato@jjnetwork.com.br"
    assert "segredo-hostinger" not in repr(adapter)

    cfg2 = load_config({**base, "FG_NOTIFY_EMAIL_FROM": "FallGuard <nao-responda@jjnetwork.com.br>", "FG_SMTP_TLS": "starttls"})
    adapter2 = build_adapters(cfg2)[0]
    assert adapter2.tls_mode == "starttls"
    assert adapter2.sender == "FallGuard <nao-responda@jjnetwork.com.br>"
