"""Adaptadores de notificação (rc16): SIMULATED, EMAIL_SMTP e WHATSAPP_META.

Regras:
- Nenhum segredo aparece em repr, log ou resposta de API.
- Destinatários são usados no envio, mas gravados/expostos só mascarados (+ hash para
  idempotência).
- Falhas viram motivo humano curto; "enviado" nunca significa recebido/reconhecido.
"""

from __future__ import annotations

import hashlib
import json
import smtplib
import ssl
import urllib.error
import urllib.request
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta, timezone, tzinfo
from email.message import EmailMessage
from typing import Callable, Protocol
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

DEFAULT_NOTIFY_TZ = "America/Sao_Paulo"
SIMULATED_CHANNEL = "SIMULATED"
EMAIL_CHANNEL = "EMAIL_SMTP"
WHATSAPP_CHANNEL = "WHATSAPP_META"
WHATSAPP_D360_CHANNEL = "WHATSAPP_D360_SANDBOX"
D360_SANDBOX_URL = "https://waba-sandbox.360dialog.io/v1/messages"

# Erro da Meta observado pelo PO em homologação: conta de teste restrita para o Brasil.
WA_ERR_COUNTRY_RESTRICTED = 130497
WA_RESTRICTED_REASON = (
    "conta empresarial restrita para envio ao Brasil (código 130497); "
    "requer número próprio e conta empresarial verificada"
)


def recipient_hash(raw: str) -> str:
    return hashlib.sha256(raw.strip().lower().encode()).hexdigest()


def mask_email(address: str) -> str:
    addr = address.strip()
    if "@" not in addr:
        return mask_phone(addr)
    local, domain = addr.split("@", 1)
    if len(local) <= 1:
        return f"*@{domain}"
    return f"{local[0]}***@{domain}"


def mask_phone(number: str) -> str:
    digits = "".join(c for c in number if c.isdigit())
    if len(digits) <= 4:
        return "****"
    return f"****{digits[-4:]}"


def resolve_notify_tz(name: str | None) -> tuple[tzinfo, str, bool]:
    """Resolve FG_NOTIFY_TZ (padrão America/Sao_Paulo). Retorna (tz, nome_efetivo, válido).

    Valor vazio usa o padrão silenciosamente; valor desconhecido cai no padrão com aviso
    (o chamador registra o log). Nunca usa o fuso local do servidor/UTC por acidente.
    """
    candidate = (name or "").strip() or DEFAULT_NOTIFY_TZ
    try:
        return ZoneInfo(candidate), candidate, True
    except ZoneInfoNotFoundError:
        if candidate != DEFAULT_NOTIFY_TZ:
            try:
                return ZoneInfo(DEFAULT_NOTIFY_TZ), DEFAULT_NOTIFY_TZ, False
            except ZoneInfoNotFoundError:
                pass
        return timezone(timedelta(hours=-3)), DEFAULT_NOTIFY_TZ, False


@dataclass(frozen=True)
class DeliveryMessage:
    """Conteúdo do aviso. Sem localização, sem nome, sem token de sessão, sem mídia.

    Horário exibido no assunto e no corpo usa FG_NOTIFY_TZ (padrão America/Sao_Paulo),
    nunca o fuso do servidor nem UTC por acidente.
    """

    incident_id: str
    session_id: str
    kind_label: str
    sensors: tuple[str, ...]
    occurred_at: datetime
    link: str
    tz_name: str = DEFAULT_NOTIFY_TZ

    def _local(self) -> datetime:
        tz, _name, _ok = resolve_notify_tz(self.tz_name)
        when = self.occurred_at if self.occurred_at.tzinfo is not None else self.occurred_at.replace(tzinfo=UTC)
        return when.astimezone(tz)

    def subject(self) -> str:
        local = self._local()
        return f"FallGuard (TESTE): {self.kind_label} às {local.strftime('%H:%M')}"

    def body(self) -> str:
        sensors = ", ".join(self.sensors) if self.sensors else "não informado"
        local = self._local()
        return (
            f"FallGuard (TESTE) — {self.kind_label}\n"
            f"Horário: {local.strftime('%H:%M')} ({self.tz_name or DEFAULT_NOTIFY_TZ})\n"
            f"Sensores: {sensors}\n"
            f"Painel: {self.link}\n\n"
            "Protótipo, não aciona emergência. Modo TESTE, sem validação clínica.\n"
            "Nenhum dado de localização ou dado pessoal é enviado neste aviso.\n"
        )


@dataclass(frozen=True)
class SendResult:
    status: str  # "SENT" | "FAILED"
    reason: str | None = None


class Adapter(Protocol):
    channel: str
    label: str
    homologation: bool

    def recipients(self) -> list[tuple[str, str]]: ...  # (bruto, mascarado)

    def send(self, recipient: str, message: DeliveryMessage) -> SendResult: ...


class SimulatedAdapter:
    """Padrão quando nenhum canal real está configurado: nada sai do servidor."""

    channel = SIMULATED_CHANNEL
    label = "Simulado"
    homologation = False

    def recipients(self) -> list[tuple[str, str]]:
        return [("simulado", "simulado")]

    def send(self, recipient: str, message: DeliveryMessage) -> SendResult:
        return SendResult("SENT", "simulado — nenhum envio real")

    def __repr__(self) -> str:
        return "SimulatedAdapter()"


class EmailSmtpAdapter:
    """SMTP: porta 465 = SSL implícito (SMTP_SSL); 587 (ou outra) = STARTTLS.

    `tls="ssl"`/`"starttls"` (FG_SMTP_TLS) força o modo; vazio/auto escolhe pela porta.
    Remetente = `sender` (FG_NOTIFY_EMAIL_FROM) ou, se ausente, o próprio FG_SMTP_USER.
    """

    channel = EMAIL_CHANNEL
    label = "E-mail (teste)"
    homologation = False

    def __init__(
        self,
        host: str,
        port: int,
        user: str,
        password: str,
        to: list[str],
        timeout_s: float = 5.0,
        smtp_factory: Callable[[str, int, float], object] | None = None,
        smtp_ssl_factory: Callable[[str, int, float], object] | None = None,
        tls: str | None = None,
        sender: str | None = None,
    ) -> None:
        self.host = host
        self.port = port
        self.user = user
        self._password = password
        self._to = list(to)
        self.timeout_s = timeout_s
        tls_norm = (tls or "").strip().lower()
        if tls_norm == "ssl":
            self.tls_mode = "ssl"
        elif tls_norm == "starttls":
            self.tls_mode = "starttls"
        else:
            self.tls_mode = "ssl" if port == 465 else "starttls"
        self.sender = (sender or user).strip()
        self._smtp_factory = smtp_factory or (
            lambda h, p, t: smtplib.SMTP(h, p, timeout=t)
        )
        self._smtp_ssl_factory = smtp_ssl_factory or (
            lambda h, p, t: smtplib.SMTP_SSL(h, p, timeout=t, context=ssl.create_default_context())
        )

    def __repr__(self) -> str:
        masked = [mask_email(a) for a in self._to]
        return (
            f"EmailSmtpAdapter(host={self.host!r}, port={self.port}, tls={self.tls_mode!r}, "
            f"to={masked!r})"
        )

    def recipients(self) -> list[tuple[str, str]]:
        return [(a, mask_email(a)) for a in self._to]

    def send(self, recipient: str, message: DeliveryMessage) -> SendResult:
        msg = EmailMessage()
        msg["Subject"] = message.subject()
        msg["From"] = self.sender
        msg["To"] = recipient
        msg.set_content(message.body())
        try:
            if self.tls_mode == "ssl":
                # Porta 465: SSL implícito na conexão (sem STARTTLS).
                smtp = self._smtp_ssl_factory(self.host, self.port, self.timeout_s)
            else:
                smtp = self._smtp_factory(self.host, self.port, self.timeout_s)
            try:
                if self.tls_mode == "starttls":
                    starttls = getattr(smtp, "starttls", None)
                    if callable(starttls):
                        starttls(context=ssl.create_default_context())
                if self.user and hasattr(smtp, "login"):
                    smtp.login(self.user, self._password)
                smtp.sendmail(self.sender, [recipient], msg.as_string())
            finally:
                quit_fn = getattr(smtp, "quit", None)
                if callable(quit_fn):
                    try:
                        quit_fn()
                    except Exception:  # noqa: BLE001 — encerrar conexão não muda o resultado
                        pass
        except Exception as exc:  # noqa: BLE001 — qualquer falha SMTP vira status FAILED
            code = getattr(exc, "smtp_code", None)
            reason = f"falha no envio de e-mail (SMTP): {type(exc).__name__}"
            if isinstance(code, int):
                reason += f" {code}"
            return SendResult("FAILED", reason)
        return SendResult("SENT", None)


def _http_post_default(url: str, headers: dict[str, str], payload: dict, timeout: float) -> tuple[int, str]:
    data = json.dumps(payload).encode()
    req = urllib.request.Request(url, data=data, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310 — URL fixa da Meta
            return resp.status, resp.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as exc:
        body = ""
        try:
            body = exc.read().decode("utf-8", "replace")
        except Exception:  # noqa: BLE001
            pass
        return exc.code, body


def _meta_error(body: str | dict) -> tuple[int | None, str | None]:
    try:
        obj = body if isinstance(body, dict) else json.loads(body or "{}")
    except Exception:  # noqa: BLE001
        return None, None
    err = obj.get("error") if isinstance(obj, dict) else None
    if not isinstance(err, dict):
        return None, None
    code = err.get("code")
    msg = err.get("message")
    return (code if isinstance(code, int) else None, str(msg)[:160] if msg else None)


class WhatsAppMetaAdapter:
    """WhatsApp Cloud API (Meta) — em homologação; desligado por padrão (FG_NOTIFY_WHATSAPP=0)."""

    channel = WHATSAPP_CHANNEL
    label = "WhatsApp (em homologação)"
    homologation = True

    def __init__(
        self,
        token: str,
        phone_number_id: str,
        to: list[str],
        api_version: str = "v21.0",
        timeout_s: float = 5.0,
        http_post: Callable[[str, dict[str, str], dict, float], tuple[int, str]] | None = None,
    ) -> None:
        self._token = token
        self.phone_number_id = phone_number_id
        self._to = list(to)
        self.api_version = api_version
        self.timeout_s = timeout_s
        self._http_post = http_post or _http_post_default

    def __repr__(self) -> str:
        masked = [mask_phone(p) for p in self._to]
        return (
            f"WhatsAppMetaAdapter(phone_number_id={self.phone_number_id!r}, "
            f"api_version={self.api_version!r}, to={masked!r})"
        )

    def recipients(self) -> list[tuple[str, str]]:
        return [(p, mask_phone(p)) for p in self._to]

    def url(self) -> str:
        return f"https://graph.facebook.com/{self.api_version}/{self.phone_number_id}/messages"

    def send(self, recipient: str, message: DeliveryMessage) -> SendResult:
        payload = {
            "messaging_product": "whatsapp",
            "to": recipient,
            "type": "text",
            "text": {"body": f"{message.subject()}\n\n{message.body()}"},
        }
        headers = {
            "Authorization": f"Bearer {self._token}",
            "Content-Type": "application/json",
        }
        try:
            status_code, body = self._http_post(self.url(), headers, payload, self.timeout_s)
        except TimeoutError:
            return SendResult("FAILED", "tempo esgotado ao contatar o WhatsApp (Meta)")
        except Exception as exc:  # noqa: BLE001
            name = type(exc).__name__
            if "timeout" in name.lower():
                return SendResult("FAILED", "tempo esgotado ao contatar o WhatsApp (Meta)")
            return SendResult("FAILED", f"comunicação indisponível com o WhatsApp (Meta): {name}")
        code, msg = _meta_error(body)
        if 200 <= status_code < 300 and code is None:
            return SendResult("SENT", None)
        if code == WA_ERR_COUNTRY_RESTRICTED:
            return SendResult("FAILED", WA_RESTRICTED_REASON)
        if code is not None:
            detail = f" — {msg}" if msg else ""
            return SendResult("FAILED", f"falha na API do WhatsApp (Meta): código {code}{detail}")
        return SendResult("FAILED", f"falha na API do WhatsApp (Meta): HTTP {status_code}")


def _d360_error(body: str | dict) -> tuple[int | None, str | None]:
    """Extrai (código, mensagem) de respostas de erro do 360dialog, sem vazar chave."""
    try:
        obj = body if isinstance(body, dict) else json.loads(body or "{}")
    except Exception:  # noqa: BLE001
        return None, None
    if not isinstance(obj, dict):
        return None, None
    for candidate in (obj.get("error"), obj.get("meta"), obj):
        if not isinstance(candidate, dict):
            continue
        code = candidate.get("code")
        msg = candidate.get("message") or candidate.get("developer_message")
        if isinstance(code, int) or msg:
            return (code if isinstance(code, int) else None, str(msg)[:160] if msg else None)
    return None, None


class WhatsAppD360SandboxAdapter:
    """Sandbox oficial da 360dialog (teste): cada chave só envia para o próprio número.

    POST https://waba-sandbox.360dialog.io/v1/messages com header D360-API-KEY.
    Chaves são segredo: nunca em repr, log, API ou repositório; números só mascarados.
    """

    channel = WHATSAPP_D360_CHANNEL
    label = "WhatsApp (360dialog sandbox)"
    homologation = True

    def __init__(
        self,
        recipients: list[tuple[str, str]],
        timeout_s: float = 5.0,
        http_post: Callable[[str, dict[str, str], dict, float], tuple[int, str]] | None = None,
        url: str = D360_SANDBOX_URL,
    ) -> None:
        self._recipients = [(num.strip(), key.strip()) for num, key in recipients if num.strip() and key.strip()]
        self._keys = {num: key for num, key in self._recipients}
        self.timeout_s = timeout_s
        self._http_post = http_post or _http_post_default
        self.url = url

    def __repr__(self) -> str:
        masked = [mask_phone(num) for num, _key in self._recipients]
        return f"WhatsAppD360SandboxAdapter(url={self.url!r}, recipients={masked!r})"

    def recipients(self) -> list[tuple[str, str]]:
        return [(num, mask_phone(num)) for num, _key in self._recipients]

    def send(self, recipient: str, message: DeliveryMessage) -> SendResult:
        key = self._keys.get(recipient)
        if not key:
            return SendResult("FAILED", "destinatário sem chave configurada no 360dialog sandbox")
        payload = {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": recipient,
            "type": "text",
            "text": {"body": f"{message.subject()}\n\n{message.body()}"},
        }
        headers = {"D360-API-KEY": key, "Content-Type": "application/json"}
        try:
            status_code, body = self._http_post(self.url, headers, payload, self.timeout_s)
        except TimeoutError:
            return SendResult("FAILED", "tempo esgotado ao contatar o WhatsApp (360dialog sandbox)")
        except Exception as exc:  # noqa: BLE001
            name = type(exc).__name__
            if "timeout" in name.lower():
                return SendResult("FAILED", "tempo esgotado ao contatar o WhatsApp (360dialog sandbox)")
            return SendResult("FAILED", f"comunicação indisponível com o WhatsApp (360dialog sandbox): {name}")
        code, msg = _d360_error(body)
        if status_code == 429:
            return SendResult("FAILED", "limite do sandbox atingido")
        if 200 <= status_code < 300 and code is None:
            return SendResult("SENT", None)
        if code is not None:
            detail = f" — {msg}" if msg else ""
            return SendResult("FAILED", f"falha na API do WhatsApp (360dialog sandbox): código {code}{detail}")
        return SendResult("FAILED", f"falha na API do WhatsApp (360dialog sandbox): HTTP {status_code}")
