"""Barramento de eventos em processo (sem microserviços).

Determinístico: handlers rodam em ordem de registro, síncronos, sem rede e sem LLM.
Entrega idempotente por (session_id, event_id) — o mesmo evento nunca é processado duas vezes.
Cada decisão registra `rule_version` e motivos (rastreabilidade para a timeline).
"""

from __future__ import annotations

import threading
from collections import OrderedDict
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

BUS_RULES_VERSION = "agent-bus-v1"
MAX_SEEN = 4096


@dataclass(frozen=True)
class Trace:
    agent: str
    rule_version: str
    decision: str
    reasons: tuple[str, ...] = ()
    data: dict[str, Any] = field(default_factory=dict)

    def as_dict(self) -> dict[str, Any]:
        return {
            "agent": self.agent,
            "rule_version": self.rule_version,
            "decision": self.decision,
            "reasons": list(self.reasons),
            "data": self.data,
        }


Handler = Callable[["Event"], list[Trace]]


@dataclass(frozen=True)
class Event:
    session_id: str
    event_id: str
    kind: str
    payload: Any
    observed_at: str | None = None

    @property
    def key(self) -> tuple[str, str]:
        return (self.session_id, self.event_id)


class EventBus:
    """Barramento síncrono com deduplicação de entrega e histórico limitado."""

    def __init__(self, max_seen: int = MAX_SEEN) -> None:
        self._handlers: list[tuple[str, Handler]] = []
        self._seen: OrderedDict[tuple[str, str], bool] = OrderedDict()
        self._max_seen = max_seen
        self._lock = threading.Lock()

    def subscribe(self, name: str, handler: Handler) -> None:
        self._handlers.append((name, handler))

    def already_delivered(self, key: tuple[str, str]) -> bool:
        with self._lock:
            return key in self._seen

    def publish(self, event: Event) -> list[Trace]:
        """Entrega o evento uma única vez; devolve os traces dos agentes em ordem de registro."""
        with self._lock:
            if event.key in self._seen:
                return [Trace("bus", BUS_RULES_VERSION, "duplicate_ignored", ("bus:already_delivered",))]
            self._seen[event.key] = True
            while len(self._seen) > self._max_seen:
                self._seen.popitem(last=False)
        traces: list[Trace] = [Trace("bus", BUS_RULES_VERSION, "delivered", ("bus:event_delivered",))]
        for name, handler in self._handlers:
            for t in handler(event):
                traces.append(
                    Trace(
                        agent=t.agent or name,
                        rule_version=t.rule_version,
                        decision=t.decision,
                        reasons=t.reasons,
                        data=t.data,
                    )
                )
        return traces
