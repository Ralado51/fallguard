"""Provedores externos do módulo geo (opt-in, atrás de flags)."""

from .google import (
    API_KEY_ENV,
    MAX_CACHE_TTL_S,
    MAX_ELEVATION_LOCATIONS_PER_REQUEST,
    CallCounter,
    HttpRequest,
    HttpResponse,
    ResponseCache,
    compute_incline_metrics,
    default_transport,
    elevation_profile,
    google_api_key,
    pedestrian_route,
    reset_default_cache,
    reset_default_counter,
    validate_cache_ttl,
)

__all__ = [
    "API_KEY_ENV",
    "MAX_CACHE_TTL_S",
    "MAX_ELEVATION_LOCATIONS_PER_REQUEST",
    "CallCounter",
    "HttpRequest",
    "HttpResponse",
    "ResponseCache",
    "compute_incline_metrics",
    "default_transport",
    "elevation_profile",
    "google_api_key",
    "pedestrian_route",
    "reset_default_cache",
    "reset_default_counter",
    "validate_cache_ttl",
]
