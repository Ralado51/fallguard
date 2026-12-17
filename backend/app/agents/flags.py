"""Flags da v1.2 (desligadas por padrão; backend v1.1 intacto)."""

from __future__ import annotations

import os

TRUE_VALUES = {"1", "true", "on", "yes"}


def _flag(name: str) -> bool:
    return os.environ.get(name, "0").strip().lower() in TRUE_VALUES


def agents_enabled() -> bool:
    """FG_V12_AGENTS (padrão 0): gateway v2, agentes determinísticos, fusion-rules-v2, cobertura adaptativa."""
    return _flag("FG_V12_AGENTS")
