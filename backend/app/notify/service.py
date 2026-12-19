"""Serviço de avisos ao cuidador (rc16): configuração, fila persistida e envio assíncrono.

- Enfileira dentro da MESMA transação que abre o incidente (idempotente por
  incidente+canal+destinatário); o envio acontece depois, em thread própria, sem bloquear a
  criação do incidente.
- Status do aviso é separado do ciclo do incidente: SENT nunca vira RECEIVED/ACKNOWLEDGED.
- Variáveis: FG_NOTIFY_EMAIL, FG_SMTP_HOST, FG_SMTP_PORT, FG_SMTP_USER, FG_SMTP_PASSWORD,
  FG_NOTIFY_EMAIL_TO, FG_NOTIFY_WHATSAPP, FG_WA_TOKEN, FG_WA_PHONE_NUMBER_ID,
  FG_NOTIFY_WHATSAPP_TO, FG_WA_API_VERSION, FG_NOTIFY_PUBLIC_BASE_URL, FG_NOTIFY_TIMEOUT_S.
  Segredo ausente/incompleto => SIMULATED (nada sai do servidor).
"""

from __future__ import annotations

import logging
import os
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from .adapters import (
    DEFAULT_NOTIFY_TZ,
    Adapter,
    DeliveryMessage,
    EmailSmtpAdapter,
    SendResult,
    SimulatedAdapter,
    WhatsAppD360SandboxAdapter,
    WhatsAppMetaAdapter,
    recipient_hash,
)

log = logging.getLogger("fallguard.notify")

DEFAULT_SMTP_PORT = 587
DEFAULT_WA_API_VERSION = "v21.0"
DEFAULT_TIMEOUT_S = 5.0

SENSOR_LABELS = {
    "vision": "Câmera (visão)",
    "imu": "Sensor de movimento",
    "user": "Pedido manual (botão ou painel)",
}


def _truthy(value: str | None) -> bool:
    return (value or "").strip().lower() in {"1", "true", "on", "yes"}


def _csv(value: str | None) -> list[str]:
    return [part.strip() for part in (value or "").split(",") if part.strip()]


@dataclass(frozen=True)
class NotifyConfig:
    email_enabled: bool = False
    smtp_host: str = ""
    smtp_port: int = DEFAULT_SMTP_PORT
    smtp_user: str = ""
    smtp_password: str = field(default="", repr=False)
    email_from: str = ""
    smtp_tls: str = ""
    email_to: tuple[str, ...] = ()
    whatsapp_enabled: bool = False
    wa_token: str = field(default="", repr=False)
    wa_phone_number_id: str = ""
    whatsapp_to: tuple[str, ...] = ()
    wa_api_version: str = DEFAULT_WA_API_VERSION
    whatsapp_d360_enabled: bool = False
    d360_recipients: tuple[tuple[str, str], ...] = field(default=(), repr=False)
    public_base_url: str = ""
    notify_tz: str = DEFAULT_NOTIFY_TZ
    timeout_s: float = DEFAULT_TIMEOUT_S


def _parse_d360_recipients(value: str | None) -> tuple[tuple[str, str], ...]:
    """FG_D360_RECIPIENTS="numero:chave,numero:chave" -> pares válidos (numero, chave)."""
    pairs: list[tuple[str, str]] = []
    for part in _csv(value):
        if ":" not in part:
            continue
        number, key = part.split(":", 1)
        number, key = number.strip(), key.strip()
        if number and key:
            pairs.append((number, key))
    return tuple(pairs)


def load_config(env: dict[str, str] | None = None) -> NotifyConfig:
    e = os.environ if env is None else env
    try:
        port = int((e.get("FG_SMTP_PORT") or DEFAULT_SMTP_PORT))
    except ValueError:
        port = DEFAULT_SMTP_PORT
    try:
        timeout_s = float(e.get("FG_NOTIFY_TIMEOUT_S") or DEFAULT_TIMEOUT_S)
    except ValueError:
        timeout_s = DEFAULT_TIMEOUT_S
    timeout_s = max(1.0, min(15.0, timeout_s))
    return NotifyConfig(
        email_enabled=_truthy(e.get("FG_NOTIFY_EMAIL")),
        smtp_host=(e.get("FG_SMTP_HOST") or "").strip(),
        smtp_port=port,
        smtp_user=(e.get("FG_SMTP_USER") or "").strip(),
        smtp_password=e.get("FG_SMTP_PASSWORD") or "",
        email_from=(e.get("FG_NOTIFY_EMAIL_FROM") or "").strip(),
        smtp_tls=(e.get("FG_SMTP_TLS") or "").strip().lower(),
        email_to=tuple(_csv(e.get("FG_NOTIFY_EMAIL_TO"))),
        whatsapp_enabled=_truthy(e.get("FG_NOTIFY_WHATSAPP")),
        wa_token=e.get("FG_WA_TOKEN") or "",
        wa_phone_number_id=(e.get("FG_WA_PHONE_NUMBER_ID") or "").strip(),
        whatsapp_to=tuple(_csv(e.get("FG_NOTIFY_WHATSAPP_TO"))),
        wa_api_version=(e.get("FG_WA_API_VERSION") or DEFAULT_WA_API_VERSION).strip() or DEFAULT_WA_API_VERSION,
        whatsapp_d360_enabled=_truthy(e.get("FG_NOTIFY_WHATSAPP_D360")),
        d360_recipients=_parse_d360_recipients(e.get("FG_D360_RECIPIENTS")),
        public_base_url=(e.get("FG_NOTIFY_PUBLIC_BASE_URL") or "").strip(),
        notify_tz=(e.get("FG_NOTIFY_TZ") or "").strip() or DEFAULT_NOTIFY_TZ,
        timeout_s=timeout_s,
    )


def build_adapters(cfg: NotifyConfig) -> list[Adapter]:
    """Monta os canais ativos. Sem canal real completo => SIMULATED (padrão)."""
    adapters: list[Adapter] = []
    if cfg.email_enabled:
        if cfg.smtp_host and cfg.smtp_user and cfg.smtp_password and cfg.email_to:
            tls = cfg.smtp_tls
            if tls not in ("", "auto", "ssl", "starttls"):
                log.warning("FG_SMTP_TLS inválido (%r); escolhendo pelo número da porta", tls)
                tls = ""
            adapters.append(
                EmailSmtpAdapter(
                    host=cfg.smtp_host,
                    port=cfg.smtp_port,
                    user=cfg.smtp_user,
                    password=cfg.smtp_password,
                    to=list(cfg.email_to),
                    timeout_s=cfg.timeout_s,
                    tls=tls,
                    sender=cfg.email_from or cfg.smtp_user,
                )
            )
        else:
            log.warning("FG_NOTIFY_EMAIL=1 sem configuração completa (segredo/host/destinatários); ignorando e-mail")
    if cfg.whatsapp_enabled:
        if cfg.wa_token and cfg.wa_phone_number_id and cfg.whatsapp_to:
            adapters.append(
                WhatsAppMetaAdapter(
                    token=cfg.wa_token,
                    phone_number_id=cfg.wa_phone_number_id,
                    to=list(cfg.whatsapp_to),
                    api_version=cfg.wa_api_version,
                    timeout_s=cfg.timeout_s,
                )
            )
        else:
            log.warning("FG_NOTIFY_WHATSAPP=1 sem configuração completa (segredo/phone_number_id/destinatários); ignorando WhatsApp")
    if cfg.whatsapp_d360_enabled:
        if cfg.d360_recipients:
            adapters.append(
                WhatsAppD360SandboxAdapter(
                    recipients=list(cfg.d360_recipients),
                    timeout_s=cfg.timeout_s,
                )
            )
        else:
            log.warning(
                "FG_NOTIFY_WHATSAPP_D360=1 sem FG_D360_RECIPIENTS válido (numero:chave); ignorando 360dialog sandbox"
            )
    if not adapters:
        adapters.append(SimulatedAdapter())
    return adapters


def incident_kind_label(reasons: list[str]) -> str:
    if any(r == "user:manual_help_request" or r.startswith("user:manual") for r in reasons):
        return "Pedido de ajuda"
    return "Possível queda"


def incident_sensor_labels(reasons: list[str], coverage_snapshot: dict[str, Any]) -> tuple[str, ...]:
    labels: list[str] = []
    for r in reasons:
        prefix = r.split(":", 1)[0].lower() if ":" in r else ""
        label = SENSOR_LABELS.get(prefix)
        if label and label not in labels:
            labels.append(label)
    if not labels:
        for modality in coverage_snapshot:
            key = str(modality).lower()
            label = SENSOR_LABELS.get(key)
            if label and label not in labels:
                labels.append(label)
    return tuple(labels)


class NotifyService:
    def __init__(
        self,
        pool: ConnectionPool,
        adapters: list[Adapter],
        *,
        public_base_url: str = "",
        notify_tz: str = DEFAULT_NOTIFY_TZ,
        paused: bool = False,
    ) -> None:
        self.pool = pool
        self.adapters = adapters
        self.public_base_url = public_base_url.rstrip("/")
        from .adapters import resolve_notify_tz

        _tz, effective_tz, tz_valid = resolve_notify_tz(notify_tz)
        if not tz_valid:
            log.warning("FG_NOTIFY_TZ inválido (%r); usando %s", notify_tz, effective_tz)
        self.notify_tz = effective_tz
        self.paused = paused

    def __repr__(self) -> str:
        return f"NotifyService(adapters={[a.channel for a in self.adapters]!r}, paused={self.paused})"

    def _adapter(self, channel: str) -> Adapter | None:
        return next((a for a in self.adapters if a.channel == channel), None)

    def _message(self, incident_id: str, session_id: str, data: dict[str, Any], at: datetime) -> DeliveryMessage:
        reasons = [str(r) for r in (data.get("reasons") or [])]
        snapshot = data.get("coverage_snapshot") if isinstance(data.get("coverage_snapshot"), dict) else {}
        link = f"{self.public_base_url}/incidents/{incident_id}" if self.public_base_url else f"/incidents/{incident_id}"
        return DeliveryMessage(
            incident_id=incident_id,
            session_id=session_id,
            kind_label=incident_kind_label(reasons),
            sensors=incident_sensor_labels(reasons, snapshot),
            occurred_at=at,
            link=link,
            tz_name=self.notify_tz,
        )

    def enqueue(self, cur, incident: Any, now: datetime) -> int:
        """Enfileira um aviso por incidente/canal/destinatário (idempotente)."""
        inserted = 0
        for adapter in self.adapters:
            for raw, masked in adapter.recipients():
                cur.execute(
                    "INSERT INTO notification_deliveries "
                    "(session_id, incident_id, channel, adapter_label, recipient_hash, recipient_masked, "
                    " status, reason, attempts, created_at, updated_at) "
                    "VALUES (%s,%s,%s,%s,%s,%s,'QUEUED',NULL,0,%s,%s) "
                    "ON CONFLICT (incident_id, channel, recipient_hash) DO NOTHING",
                    (
                        incident.session_id,
                        incident.incident_id,
                        adapter.channel,
                        adapter.label,
                        recipient_hash(raw),
                        masked,
                        now,
                        now,
                    ),
                )
                inserted += cur.rowcount
        return inserted

    def process_pending(self, limit: int = 20) -> int:
        """Processa até `limit` avisos na fila (usado pela thread de fundo e pelos testes)."""
        processed = 0
        for _ in range(limit):
            with self.pool.connection() as conn, conn.transaction():
                cur = conn.cursor(row_factory=dict_row)
                row = cur.execute(
                    "SELECT delivery_id, session_id, incident_id, channel, recipient_hash, attempts, created_at "
                    "FROM notification_deliveries WHERE status='QUEUED' "
                    "ORDER BY delivery_id FOR UPDATE SKIP LOCKED LIMIT 1"
                ).fetchone()
                if row is None:
                    break
                now = datetime.now().astimezone()
                adapter = self._adapter(row["channel"])
                if adapter is None:
                    result = SendResult("FAILED", "canal não configurado neste servidor")
                else:
                    raw = next(
                        (r for r, _ in adapter.recipients() if recipient_hash(r) == row["recipient_hash"]),
                        None,
                    )
                    inc_row = cur.execute(
                        "SELECT data FROM incidents WHERE incident_id=%s AND session_id=%s",
                        (row["incident_id"], row["session_id"]),
                    ).fetchone()
                    if raw is None:
                        result = SendResult("FAILED", "destinatário não está mais configurado")
                    elif inc_row is None:
                        result = SendResult("FAILED", "incidente não encontrado")
                    else:
                        data = inc_row["data"] if isinstance(inc_row["data"], dict) else {}
                        message = self._message(row["incident_id"], row["session_id"], data, row["created_at"])
                        result = adapter.send(raw, message)
                cur.execute(
                    "UPDATE notification_deliveries SET status=%s, reason=%s, attempts=attempts+1, updated_at=%s "
                    "WHERE delivery_id=%s",
                    (result.status, result.reason, now, row["delivery_id"]),
                )
                processed += 1
        return processed

    def list_for_incident(self, session_id: str, incident_id: str) -> list[dict[str, Any]]:
        with self.pool.connection() as conn:
            rows = conn.cursor(row_factory=dict_row).execute(
                "SELECT channel, adapter_label, recipient_masked, status, reason, attempts, updated_at "
                "FROM notification_deliveries WHERE session_id=%s AND incident_id=%s "
                "ORDER BY created_at, delivery_id",
                (session_id, incident_id),
            ).fetchall()
        out = []
        for r in rows:
            adapter = self._adapter(r["channel"])
            out.append(
                {
                    "channel": r["channel"],
                    "adapter": r["adapter_label"],
                    "homologation": bool(adapter.homologation) if adapter else False,
                    "recipient_masked": r["recipient_masked"],
                    "status": r["status"],
                    "reason": r["reason"],
                    "attempts": r["attempts"],
                    "updated_at": r["updated_at"].isoformat(),
                }
            )
        return out


def build_notifier(pool: ConnectionPool, env: dict[str, str] | None = None) -> NotifyService:
    cfg = load_config(env)
    return NotifyService(
        pool, build_adapters(cfg), public_base_url=cfg.public_base_url, notify_tz=cfg.notify_tz
    )
