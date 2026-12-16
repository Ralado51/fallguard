"""Ciclo de vida do incidente (PRD §8.2; RF13–RF19). Regras determinísticas, versão explícita.

Estados: CANDIDATE → CHECK_IN → ALERT_PENDING → ALERT_SENT → RECEIVED → ACKNOWLEDGED → RESOLVED.
- Pedido manual (RF13) começa em ALERT_PENDING e segue a política de alerta de TESTE (RF15):
  nenhum contato real é acionado.
- Recebimento (RF17) só existe após confirmação técnica; reconhecimento (RF18) é outro fato.
- Resolução (RF19) exige ação explícita e motivo.
- Evento tardio nunca regride estado já reconhecido/resolvido (RF21): transições inválidas → 409.
"""

from __future__ import annotations

import os
from typing import Literal

LIFECYCLE_RULES_VERSION = "incident-lifecycle-v1"
MANUAL_RULE_VERSION = "manual-help-v1"
CHECKIN_RULE_VERSION = "checkin-rules-v1"
ALERT_POLICY_VERSION = "alert-test-policy-v1"
RECEIPT_RULE_VERSION = "receipt-rules-v1"
ACK_RULE_VERSION = "ack-rules-v1"
RESOLVE_RULE_VERSION = "resolve-rules-v1"

# Timeout de check-in de demonstração (PRD §8.2): padrão 10 s, não é recomendação real.
CHECKIN_TIMEOUT_S = float(os.environ.get("FG_CHECKIN_TIMEOUT_S", "10"))

OPEN_STATUSES = frozenset(
    {"CANDIDATE", "CHECK_IN", "ALERT_PENDING", "ALERT_SENT", "RECEIVED", "ACKNOWLEDGED"}
)

# Transições permitidas (from → to). RESOLVED é terminal.
ALLOWED: dict[str, frozenset[str]] = {
    "CANDIDATE": frozenset({"CHECK_IN", "RESOLVED"}),
    "CHECK_IN": frozenset({"ALERT_PENDING", "RESOLVED"}),
    "ALERT_PENDING": frozenset({"ALERT_SENT", "RESOLVED"}),
    "ALERT_SENT": frozenset({"RECEIVED", "RESOLVED"}),
    "RECEIVED": frozenset({"ACKNOWLEDGED", "RESOLVED"}),
    "ACKNOWLEDGED": frozenset({"RESOLVED"}),
    "RESOLVED": frozenset(),
}

CheckInResponse = Literal["ok", "need_help"]


class InvalidTransition(Exception):
    """Transição não permitida a partir do estado atual (ex.: ack antes de recebimento)."""

    def __init__(self, current: str, to: str) -> None:
        super().__init__(f"transição inválida: {current} → {to}")
        self.current = current
        self.to = to


def can_transition(current: str, to: str) -> bool:
    return to in ALLOWED.get(current, frozenset())
