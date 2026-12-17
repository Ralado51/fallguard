"""Configuração, consentimento e retenção do módulo de geointeligência (v1.2).

Módulo isolado e opt-in (flag ``FG_V12_GEO``, desligada por padrão). Nenhuma chamada de
rede, nenhum provedor externo e nenhum dado real de localização até aprovação do PO (Q11).
"""

from __future__ import annotations

import os
from collections.abc import Mapping
from datetime import UTC, datetime
from typing import Any

RULE_VERSION = "geo-rules-v1"

_TRUTHY = {"1", "true", "yes", "on"}

# Política de retenção SEPARADA da retenção de sessão (24 h). Placeholder: a política
# definitiva é decisão do PO (Q3/Q11). O padrão é o mais curto possível: desligada.
GEO_RETENTION_PLACEHOLDER: dict[str, Any] = {
    "separate_from_session_retention": True,
    "enabled_by_default": False,
    "default_retention_hours": 0,
    "status": "placeholder_pending_PO_decision",
    "note": (
        "Retenção de geodados é separada da retenção de sessão e configurável; "
        "padrão desligado (0 h). Política definitiva depende de decisão do PO (Q3/Q11)."
    ),
}

_RETENTION_ENV = "FG_GEO_RETENTION_HOURS"


class GeoError(Exception):
    """Erro estruturado do módulo geo. ``code`` é estável para testes e API."""

    code = "GEO_ERROR"

    def __init__(self, message: str, *, code: str | None = None) -> None:
        super().__init__(message)
        if code is not None:
            self.code = code

    def as_dict(self) -> dict[str, str]:
        return {"error": self.code, "message": str(self)}


class GeoDisabledError(GeoError):
    code = "GEO_DISABLED"


class GeoConsentRequiredError(GeoError):
    code = "GEO_CONSENT_REQUIRED"


class GeoProvenanceRejectedError(GeoError):
    code = "GEO_PROVENANCE_REJECTED"


class GeoContinuousModeRefusedError(GeoError):
    code = "GEO_CONTINUOUS_MODE_REFUSED"


class GeoInvalidInputError(GeoError):
    code = "GEO_INVALID_INPUT"


def geo_enabled(env: Mapping[str, str] | None = None) -> bool:
    """Flag ``FG_V12_GEO``: desligada por padrão (ausente/vazia/qualquer outro valor)."""
    source = os.environ if env is None else env
    return source.get("FG_V12_GEO", "").strip().lower() in _TRUTHY


def require_enabled(env: Mapping[str, str] | None = None) -> None:
    if not geo_enabled(env):
        raise GeoDisabledError(
            "Módulo geo desligado (FG_V12_GEO não habilitada; padrão é desligado)."
        )


def geo_retention_policy(env: Mapping[str, str] | None = None) -> dict[str, Any]:
    """Retenção separada de geodados — placeholder configurável, padrão desligado.

    Lê ``FG_GEO_RETENTION_HOURS`` (inteiro >= 0). Ausente/inválida => 0 (desligado).
    Não implementa purga: a política definitiva é decisão do PO (Q3/Q11).
    """
    source = os.environ if env is None else env
    raw = source.get(_RETENTION_ENV, "").strip()
    hours = 0
    if raw:
        try:
            parsed = int(raw)
            hours = parsed if parsed > 0 else 0
        except ValueError:
            hours = 0
    policy = dict(GEO_RETENTION_PLACEHOLDER)
    policy["default_retention_hours"] = hours
    policy["enabled_by_default"] = hours > 0
    return policy


def validate_consent(consent: Any) -> dict[str, str]:
    """Exige registro de consentimento explícito: flag, versão do texto e data/hora.

    Aceita mapping com ``consent_explicit is True``, ``consent_text_version`` não vazia e
    ``consent_at`` ISO-8601. Qualquer outra coisa é recusada com erro estruturado.
    """
    if not isinstance(consent, Mapping):
        raise GeoConsentRequiredError(
            "Consentimento explícito obrigatório: informe registro com "
            "consent_explicit=true, consent_text_version e consent_at."
        )
    if consent.get("consent_explicit") is not True:
        raise GeoConsentRequiredError(
            "Consentimento explícito obrigatório (consent_explicit deve ser true)."
        )
    version = consent.get("consent_text_version")
    if not isinstance(version, str) or not version.strip():
        raise GeoConsentRequiredError(
            "Consentimento explícito obrigatório: consent_text_version ausente."
        )
    at_raw = consent.get("consent_at")
    if not isinstance(at_raw, str) or not at_raw.strip():
        raise GeoConsentRequiredError(
            "Consentimento explícito obrigatório: consent_at ausente."
        )
    try:
        at = datetime.fromisoformat(at_raw.replace("Z", "+00:00"))
    except ValueError as exc:
        raise GeoConsentRequiredError(
            "Consentimento explícito obrigatório: consent_at não é ISO-8601 válido."
        ) from exc
    if at.tzinfo is None:
        at = at.replace(tzinfo=UTC)
    return {
        "consent_explicit": "true",
        "consent_text_version": version.strip(),
        "consent_at": at.astimezone(UTC).isoformat(),
    }


def reject_continuous_mode(mode: Any) -> str:
    """Somente comparação pontual (``one_shot``). Rastreamento contínuo é recusado."""
    if mode != "one_shot":
        raise GeoContinuousModeRefusedError(
            "Localização contínua não é permitida por padrão; apenas comparação pontual "
            "de trajetos (mode='one_shot') é aceita."
        )
    return "one_shot"
