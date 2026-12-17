"""Constantes e relógio compartilhados entre os módulos do backend."""

from __future__ import annotations

from datetime import UTC, datetime

EVENTS_CHANNEL = "fg_events"  # LISTEN/NOTIFY → SSE (/v1/events/stream)


def _now() -> datetime:
    return datetime.now(UTC)
