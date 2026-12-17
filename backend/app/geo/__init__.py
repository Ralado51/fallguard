"""Geointeligência e rotas — FallGuard v1.2 (frente 6, opt-in).

Ativado somente com ``FG_V12_GEO=1``. Exige consentimento explícito e só opera com
fixtures SINTÉTICAS; nenhum provedor externo, nenhum dado real de localização e nenhuma
chamada de rede. Proposta de provedores em ``backend/app/geo/PROVIDERS.md`` (Q11).
"""

from .config import (
    GEO_RETENTION_PLACEHOLDER,
    RULE_VERSION,
    GeoConsentRequiredError,
    GeoContinuousModeRefusedError,
    GeoDisabledError,
    GeoError,
    GeoInvalidInputError,
    GeoProvenanceRejectedError,
    geo_enabled,
    geo_retention_policy,
    reject_continuous_mode,
    require_enabled,
    validate_consent,
)
from .routes import compare_routes, summarize_route

__all__ = [
    "GEO_RETENTION_PLACEHOLDER",
    "RULE_VERSION",
    "GeoConsentRequiredError",
    "GeoContinuousModeRefusedError",
    "GeoDisabledError",
    "GeoError",
    "GeoInvalidInputError",
    "GeoProvenanceRejectedError",
    "compare_routes",
    "geo_enabled",
    "geo_retention_policy",
    "reject_continuous_mode",
    "require_enabled",
    "summarize_route",
    "validate_consent",
]
