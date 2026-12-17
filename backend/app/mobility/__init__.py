"""Experimental mobility intelligence (FallGuard v1.2, RF34-RF36).

Pure Python (stdlib only), deterministic, isolated behind the feature flag
``FG_V12_MOBILITY`` (default OFF; read via :func:`mobility_enabled`).

Everything produced here is a **candidate / experimental** observation:
no clinical label, no diagnosis, no predictive claim. Synthetic fixtures in
``fixtures.py`` are labelled ``SYNTHETIC`` and never prove real-world capture.
"""

from __future__ import annotations

import os

RULE_VERSION = "mobility-rules-v1"
FLAG_ENV = "FG_V12_MOBILITY"

_TRUTHY = {"1", "true", "yes", "on"}


def mobility_enabled() -> bool:
    """Return True only when ``FG_V12_MOBILITY`` is explicitly enabled."""
    return os.environ.get(FLAG_ENV, "").strip().lower() in _TRUTHY


__all__ = ["RULE_VERSION", "FLAG_ENV", "mobility_enabled"]
