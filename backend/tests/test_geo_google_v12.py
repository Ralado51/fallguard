"""Testes do provedor Google Maps Platform (frente 6, v1.2).

Todas as respostas HTTP são SIMULADAS (MOCK) por transporte injetado; nenhuma chamada real
é feita (sockets bloqueados no fixture autouse). Nenhuma chave real é usada.
"""

from __future__ import annotations

import json
import logging
import socket
import urllib.error
from datetime import UTC, datetime
from pathlib import Path

import pytest

from app.geo import (
    API_KEY_ENV,
    MAX_CACHE_TTL_S,
    MAX_ELEVATION_LOCATIONS_PER_REQUEST,
    CallCounter,
    GeoCacheTtlError,
    GeoConsentRequiredError,
    GeoContinuousModeRefusedError,
    GeoDisabledError,
    GeoInvalidInputError,
    GeoProviderCallLimitError,
    GeoProviderConfigError,
    GeoProviderDisabledError,
    GeoProviderHttpError,
    GeoProviderTimeoutError,
    HttpRequest,
    HttpResponse,
    ResponseCache,
    compute_incline_metrics,
    elevation_profile,
    geo_provider,
    google_api_key,
    google_provider_enabled,
    pedestrian_route,
    require_google_provider,
    reset_default_cache,
    reset_default_counter,
    validate_cache_ttl,
)
from app.geo import config as geo_config
from app.geo.providers import google as google_mod

SECRET_KEY = "MOCK-KEY-DO-NOT-LEAK-123"
ENV = {
    "FG_V12_GEO": "1",
    "FG_GEO_PROVIDER": "google",
    "GOOGLE_MAPS_API_KEY": SECRET_KEY,
}
CONSENT = {
    "consent_explicit": True,
    "consent_text_version": "geo-consent-v1",
    "consent_at": "2026-12-17T12:00:00Z",
}
ORIGIN = {"lat": -23.561684, "lon": -46.655175}
DESTINATION = {"lat": -23.562500, "lon": -46.656000}


class FakeClock:
    def __init__(self, start: float | None = None) -> None:
        self.now = (
            start
            if start is not None
            else datetime(2026, 12, 17, 12, 0, tzinfo=UTC).timestamp()
        )

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


class MockTransport:
    """Transporte HTTP simulado (MOCK). Registra requisições e delega ao handler."""

    def __init__(self, handler) -> None:
        self.handler = handler
        self.requests: list[HttpRequest] = []

    def __call__(self, request: HttpRequest) -> HttpResponse:
        self.requests.append(request)
        return self.handler(request, len(self.requests))


def _json_response(payload: dict, status: int = 200) -> HttpResponse:
    return HttpResponse(status=status, body=json.dumps(payload).encode("utf-8"))


def _route_ok(request: HttpRequest, n: int = 1) -> HttpResponse:
    return _json_response({"routes": [{"distanceMeters": 1234.5, "duration": "900s"}]})


def _elevation_ok(elevations: list[float]):
    def handler(request: HttpRequest, n: int) -> HttpResponse:
        count = len(request.params["locations"].split("|"))
        assert count <= MAX_ELEVATION_LOCATIONS_PER_REQUEST
        if len(elevations) == count:
            values = elevations
        elif len(elevations) == 1:
            values = [elevations[0]] * count
        else:
            values = [100.0 + i for i in range(count)]
        return _json_response(
            {
                "status": "OK",
                "results": [
                    {"elevation": value, "location": {"lat": 0.0, "lng": 0.0}, "resolution": 10.0}
                    for value in values
                ],
            }
        )

    return handler


@pytest.fixture(autouse=True)
def _isolate_defaults(monkeypatch):
    """Bloqueia sockets (prova de ausência de rede real) e zera estado padrão."""
    def _boom(*args, **kwargs):
        raise AssertionError("chamada de rede real proibida nos testes MOCK")

    monkeypatch.setattr(socket, "socket", _boom)
    monkeypatch.setattr(socket, "create_connection", _boom)
    reset_default_cache()
    reset_default_counter()
    yield
    reset_default_cache()
    reset_default_counter()


# --------------------------------------------------------------------------- flags


def test_flags_default_off_and_synthetic_remains_default():
    assert geo_provider({}) == "synthetic"
    assert geo_provider({"FG_GEO_PROVIDER": ""}) == "synthetic"
    assert geo_provider({"FG_GEO_PROVIDER": "Google"}) == "google"
    assert google_provider_enabled({}) is False
    assert google_provider_enabled({"FG_V12_GEO": "1"}) is False
    assert google_provider_enabled({"FG_GEO_PROVIDER": "google"}) is False
    assert google_provider_enabled({"FG_V12_GEO": "1", "FG_GEO_PROVIDER": "google"}) is True

    with pytest.raises(GeoDisabledError) as exc:
        require_google_provider({})
    assert exc.value.code == "GEO_DISABLED"
    with pytest.raises(GeoProviderDisabledError) as exc:
        require_google_provider({"FG_V12_GEO": "1"})
    assert exc.value.code == "GEO_PROVIDER_DISABLED"
    assert require_google_provider({"FG_V12_GEO": "1", "FG_GEO_PROVIDER": "google"}) == "google"


def test_google_calls_require_both_flags_without_network():
    transport = MockTransport(_route_ok)
    # Flag geral desligada (mesmo com provedor=google).
    with pytest.raises(GeoDisabledError) as exc:
        pedestrian_route(
            ORIGIN,
            DESTINATION,
            consent=CONSENT,
            env={"FG_GEO_PROVIDER": "google", "GOOGLE_MAPS_API_KEY": SECRET_KEY},
            transport=transport,
        )
    assert exc.value.code == "GEO_DISABLED"
    # Flag ligada, mas provedor padrão synthetic.
    with pytest.raises(GeoProviderDisabledError) as exc:
        pedestrian_route(
            ORIGIN,
            DESTINATION,
            consent=CONSENT,
            env={"FG_V12_GEO": "1", "GOOGLE_MAPS_API_KEY": SECRET_KEY},
            transport=transport,
        )
    assert exc.value.code == "GEO_PROVIDER_DISABLED"
    with pytest.raises(GeoDisabledError):
        elevation_profile(
            [ORIGIN, DESTINATION],
            consent=CONSENT,
            env={"FG_GEO_PROVIDER": "google", "GOOGLE_MAPS_API_KEY": SECRET_KEY},
            transport=transport,
        )
    assert transport.requests == []


# --------------------------------------------------------------------------- chave


def test_missing_key_fails_safely_without_network():
    env = {"FG_V12_GEO": "1", "FG_GEO_PROVIDER": "google"}
    transport = MockTransport(_route_ok)
    with pytest.raises(GeoProviderConfigError) as exc:
        pedestrian_route(ORIGIN, DESTINATION, consent=CONSENT, env=env, transport=transport)
    assert exc.value.code == "GEO_PROVIDER_CONFIG_ERROR"
    assert API_KEY_ENV in str(exc.value)
    with pytest.raises(GeoProviderConfigError):
        elevation_profile([ORIGIN, DESTINATION], consent=CONSENT, env=env, transport=transport)
    with pytest.raises(GeoProviderConfigError):
        google_api_key({"GOOGLE_MAPS_API_KEY": "   "})
    assert transport.requests == []
    assert google_api_key(ENV) == SECRET_KEY


def test_key_never_in_logs_errors_or_repr(caplog):
    request = HttpRequest(
        method="GET",
        url="https://example.invalid",
        params={"locations": "0,0", "key": SECRET_KEY},
        headers={"X-Goog-Api-Key": SECRET_KEY},
    )
    assert SECRET_KEY not in repr(request)
    assert "[REDACTED]" in repr(request)

    # HTTPError com URL contendo a chave: nada deve vazar na exceção/log.
    def handler(req, n):
        raise urllib.error.HTTPError(
            f"https://maps.googleapis.com/maps/api/elevation/json?key={SECRET_KEY}",
            500,
            "Internal Server Error",
            hdrs=None,
            fp=None,
        )

    transport = MockTransport(handler)
    with caplog.at_level(logging.DEBUG):
        with pytest.raises(GeoProviderHttpError) as exc:
            pedestrian_route(
                ORIGIN,
                DESTINATION,
                consent=CONSENT,
                env=ENV,
                transport=transport,
                cache=ResponseCache(0),
                counter=CallCounter(10, 100),
                max_retries=0,
            )
    assert SECRET_KEY not in str(exc.value)
    assert SECRET_KEY not in repr(exc.value)
    assert SECRET_KEY not in caplog.text

    # Corpo de erro HTTP 400 contendo a chave também não vaza.
    bad = MockTransport(
        lambda req, n: HttpResponse(
            status=400, body=f'{{"error_message":"bad key={SECRET_KEY}"}}'.encode()
        )
    )
    with pytest.raises(GeoProviderHttpError) as exc:
        pedestrian_route(
            ORIGIN,
            DESTINATION,
            consent=CONSENT,
            env=ENV,
            transport=bad,
            cache=ResponseCache(0),
            counter=CallCounter(10, 100),
        )
    assert SECRET_KEY not in str(exc.value)
    assert bad.requests[0].headers["X-Goog-Api-Key"] == SECRET_KEY
    assert SECRET_KEY not in repr(bad.requests[0])

    # Código do provedor não usa logging nem print.
    source = Path(google_mod.__file__).read_text(encoding="utf-8")
    assert "import logging" not in source
    assert "print(" not in source


# --------------------------------------------------------------------------- consentimento


def test_consent_required_and_versioned():
    transport = MockTransport(_route_ok)
    for bad in (
        None,
        {},
        {"consent_explicit": False, "consent_text_version": "v1", "consent_at": "2026-12-17T12:00:00Z"},
        {"consent_explicit": True, "consent_at": "2026-12-17T12:00:00Z"},
        {"consent_explicit": True, "consent_text_version": "  ", "consent_at": "2026-12-17T12:00:00Z"},
        {"consent_explicit": True, "consent_text_version": "v1"},
        {"consent_explicit": True, "consent_text_version": "v1", "consent_at": "not-a-date"},
    ):
        with pytest.raises(GeoConsentRequiredError) as exc:
            pedestrian_route(ORIGIN, DESTINATION, consent=bad, env=ENV, transport=transport)
        assert exc.value.code == "GEO_CONSENT_REQUIRED"
        with pytest.raises(GeoConsentRequiredError):
            elevation_profile([ORIGIN, DESTINATION], consent=bad, env=ENV, transport=transport)
    assert transport.requests == []


def test_continuous_mode_refused():
    transport = MockTransport(_route_ok)
    for mode in ("continuous", "tracking", "stream", None, ""):
        with pytest.raises(GeoContinuousModeRefusedError) as exc:
            pedestrian_route(
                ORIGIN, DESTINATION, consent=CONSENT, mode=mode, env=ENV, transport=transport
            )
        assert exc.value.code == "GEO_CONTINUOUS_MODE_REFUSED"
        with pytest.raises(GeoContinuousModeRefusedError):
            elevation_profile(
                [ORIGIN, DESTINATION], consent=CONSENT, mode=mode, env=ENV, transport=transport
            )
    assert transport.requests == []


# --------------------------------------------------------------------------- rotas


def test_pedestrian_route_aggregates_stairs_unknown_no_raw_trail():
    transport = MockTransport(_route_ok)
    result = pedestrian_route(
        ORIGIN,
        DESTINATION,
        consent=CONSENT,
        env=ENV,
        transport=transport,
        cache=ResponseCache(0),
        counter=CallCounter(10, 100),
    )
    assert result["provider"] == "google_maps_platform"
    assert result["api"] == "routes"
    assert result["provenance"] == "LIVE"
    assert result["mode"] == "one_shot"
    assert result["consent"]["consent_text_version"] == "geo-consent-v1"
    assert result["consent"]["consent_at"].endswith("+00:00")
    assert result["distance_m"] == 1234.5
    assert result["duration_s"] == 900
    assert result["stairs"] == "desconhecido (fonte)"
    assert result["stairs_source"] == "unknown"
    assert result["raw_trail_stored"] is False
    assert result["cached"] is False
    for forbidden in ("points", "polyline", "trail", "steps", "origin", "destination", "legs"):
        assert forbidden not in result
    assert SECRET_KEY not in json.dumps(result)

    assert len(transport.requests) == 1
    req = transport.requests[0]
    assert req.method == "POST"
    assert req.url == google_mod.ROUTES_URL
    assert req.headers["X-Goog-Api-Key"] == SECRET_KEY
    assert req.headers["X-Goog-FieldMask"] == "routes.distanceMeters,routes.duration"
    assert "polyline" not in req.headers["X-Goog-FieldMask"]
    assert req.timeout == 5.0
    body = json.loads(req.body.decode("utf-8"))
    assert body["travelMode"] == "WALK"
    assert body["origin"]["location"]["latLng"]["latitude"] == pytest.approx(-23.561684)
    assert body["destination"]["location"]["latLng"]["longitude"] == pytest.approx(-46.656)


# --------------------------------------------------------------------------- elevação / inclinação


def test_elevation_profile_incline_and_stairs_unknown():
    points = [
        {"lat": 0.0, "lon": 0.0},
        {"lat": 0.0, "lon": 0.001},
    ]
    transport = MockTransport(_elevation_ok([0.0, 10.0]))
    result = elevation_profile(
        points,
        consent=CONSENT,
        env=ENV,
        transport=transport,
        cache=ResponseCache(0),
        counter=CallCounter(10, 100),
    )
    h = 111.19492664455873  # 0.001 grau de longitude no equador (R=6371008.8 m)
    assert result["provider"] == "google_maps_platform"
    assert result["api"] == "elevation"
    assert result["provenance"] == "LIVE"
    assert result["point_count"] == 2
    assert result["elevation_requests"] == 1
    assert result["max_locations_per_request"] == 512
    assert result["horizontal_distance_m"] == pytest.approx(h, abs=1e-3)
    assert result["ascent_m"] == 10.0
    assert result["descent_m"] == 0.0
    assert result["avg_incline_pct"] == pytest.approx(10.0 / h * 100.0, abs=1e-3)
    assert result["max_incline_pct"] == pytest.approx(10.0 / h * 100.0, abs=1e-3)
    assert result["stairs"] == "desconhecido (fonte)"
    assert result["stairs_source"] == "unknown"
    assert result["raw_trail_stored"] is False
    for forbidden in ("points", "elevations", "polyline", "trail", "coords", "locations"):
        assert forbidden not in result
    assert SECRET_KEY not in json.dumps(result)

    req = transport.requests[0]
    assert req.method == "GET"
    assert req.url == google_mod.ELEVATION_URL
    assert req.params["locations"] == "0.000000,0.000000|0.000000,0.001000"
    assert req.params["key"] == SECRET_KEY
    assert SECRET_KEY not in repr(req)


def test_incline_math_on_synthetic_elevations():
    h = 111.19492664455873
    metrics = compute_incline_metrics(
        [(0.0, 0.0, 0.0), (0.0, 0.001, 10.0), (0.0, 0.002, 4.0)]
    )
    assert metrics["sample_count"] == 3
    assert metrics["horizontal_distance_m"] == pytest.approx(2 * h, abs=1e-3)
    assert metrics["ascent_m"] == 10.0
    assert metrics["descent_m"] == 6.0
    assert metrics["avg_incline_pct"] == pytest.approx(4.0 / (2 * h) * 100.0, abs=1e-3)
    assert metrics["max_incline_pct"] == pytest.approx(10.0 / h * 100.0, abs=1e-3)
    assert metrics["distance_m"] == pytest.approx(
        (h**2 + 100.0) ** 0.5 + (h**2 + 36.0) ** 0.5, abs=1e-2
    )
    # Formato mapping com ele_m/elevation_m também é aceito.
    metrics2 = compute_incline_metrics(
        [{"lat": 0.0, "lon": 0.0, "elevation_m": 0.0}, {"lat": 0.0, "lon": 0.001, "elevation_m": 10.0}]
    )
    assert metrics2["ascent_m"] == 10.0
    with pytest.raises(GeoInvalidInputError):
        compute_incline_metrics([(0.0, 0.0, 0.0)])
    with pytest.raises(GeoInvalidInputError):
        compute_incline_metrics([(0.0, 0.0, "x"), (0.0, 0.001, 1.0)])


# --------------------------------------------------------------------------- cotas


def test_daily_cap_blocks_without_http():
    clock = FakeClock()
    counter = CallCounter(daily_limit=2, monthly_limit=100, clock=clock)
    transport = MockTransport(_route_ok)
    for i in range(2):
        pedestrian_route(
            ORIGIN,
            {"lat": -23.56 - i * 0.001, "lon": -46.65},
            consent=CONSENT,
            env=ENV,
            transport=transport,
            cache=ResponseCache(0),
            counter=counter,
        )
    assert len(transport.requests) == 2
    with pytest.raises(GeoProviderCallLimitError) as exc:
        pedestrian_route(
            ORIGIN,
            {"lat": -23.57, "lon": -46.65},
            consent=CONSENT,
            env=ENV,
            transport=transport,
            cache=ResponseCache(0),
            counter=counter,
        )
    assert exc.value.code == "provider_call_limit_reached"
    assert exc.value.as_dict()["error"] == "provider_call_limit_reached"
    assert len(transport.requests) == 2  # nenhuma requisição HTTP extra
    assert counter.snapshot()["day_calls"] == 2


def test_monthly_cap_blocks_across_days_and_resets_next_month():
    clock = FakeClock()
    counter = CallCounter(daily_limit=100, monthly_limit=2, clock=clock)
    transport = MockTransport(_route_ok)
    for i in range(2):
        pedestrian_route(
            ORIGIN,
            {"lat": -23.56 - i * 0.001, "lon": -46.65},
            consent=CONSENT,
            env=ENV,
            transport=transport,
            cache=ResponseCache(0),
            counter=counter,
        )
    clock.advance(2 * 24 * 3600)  # ainda dezembro/2026
    with pytest.raises(GeoProviderCallLimitError) as exc:
        pedestrian_route(
            ORIGIN,
            {"lat": -23.58, "lon": -46.65},
            consent=CONSENT,
            env=ENV,
            transport=transport,
            cache=ResponseCache(0),
            counter=counter,
        )
    assert exc.value.code == "provider_call_limit_reached"
    assert len(transport.requests) == 2
    # Vira o mês (janeiro/2027): cota mensal e diária reiniciam.
    clock.advance(20 * 24 * 3600)
    result = pedestrian_route(
        ORIGIN,
        {"lat": -23.59, "lon": -46.65},
        consent=CONSENT,
        env=ENV,
        transport=transport,
        cache=ResponseCache(0),
        counter=counter,
    )
    assert result["distance_m"] == 1234.5
    assert len(transport.requests) == 3


def test_env_caps_block_across_calls_with_default_counter():
    env = {
        **ENV,
        "FG_GEO_DAILY_CALL_LIMIT": "1",
        "FG_GEO_MONTHLY_CALL_LIMIT": "10",
    }
    transport = MockTransport(_route_ok)
    pedestrian_route(
        ORIGIN,
        DESTINATION,
        consent=CONSENT,
        env=env,
        transport=transport,
        cache=ResponseCache(0),
    )
    with pytest.raises(GeoProviderCallLimitError) as exc:
        pedestrian_route(
            ORIGIN,
            {"lat": -23.57, "lon": -46.65},
            consent=CONSENT,
            env=env,
            transport=transport,
            cache=ResponseCache(0),
        )
    assert exc.value.code == "provider_call_limit_reached"
    assert len(transport.requests) == 1


def test_call_limits_env_parsing_defaults():
    assert google_mod.call_limits_from_env({}) == (50, 500)
    assert google_mod.call_limits_from_env(
        {"FG_GEO_DAILY_CALL_LIMIT": "3", "FG_GEO_MONTHLY_CALL_LIMIT": "7"}
    ) == (3, 7)
    assert google_mod.call_limits_from_env(
        {"FG_GEO_DAILY_CALL_LIMIT": "abc", "FG_GEO_MONTHLY_CALL_LIMIT": "-1"}
    ) == (50, 500)
    assert google_mod.call_limits_from_env({"FG_GEO_DAILY_CALL_LIMIT": "0"})[0] == 0
    assert google_mod.http_timeout_from_env({}) == 5.0
    assert google_mod.http_timeout_from_env({"FG_GEO_HTTP_TIMEOUT_S": "2.5"}) == 2.5
    assert google_mod.http_timeout_from_env({"FG_GEO_HTTP_TIMEOUT_S": "bad"}) == 5.0


# --------------------------------------------------------------------------- timeout/retry


def test_timeout_retry_with_exponential_backoff_and_fake_sleep():
    clock = FakeClock()
    counter = CallCounter(10, 100, clock=clock)
    sleeps: list[float] = []

    def handler(req, n):
        if n <= 2:
            raise TimeoutError("simulated timeout")
        return _route_ok(req)

    transport = MockTransport(handler)
    result = pedestrian_route(
        ORIGIN,
        DESTINATION,
        consent=CONSENT,
        env=ENV,
        transport=transport,
        cache=ResponseCache(0),
        counter=counter,
        sleep=sleeps.append,
        max_retries=2,
    )
    assert result["distance_m"] == 1234.5
    assert len(transport.requests) == 3
    assert sleeps == [0.5, 1.0]
    assert counter.snapshot()["day_calls"] == 3


def test_timeout_exhausted_bounded_attempts():
    sleeps: list[float] = []
    transport = MockTransport(lambda req, n: (_ for _ in ()).throw(TimeoutError("t")))
    with pytest.raises(GeoProviderTimeoutError) as exc:
        pedestrian_route(
            ORIGIN,
            DESTINATION,
            consent=CONSENT,
            env=ENV,
            transport=transport,
            cache=ResponseCache(0),
            counter=CallCounter(10, 100),
            sleep=sleeps.append,
            max_retries=2,
        )
    assert exc.value.code == "provider_timeout"
    assert len(transport.requests) == 3
    assert sleeps == [0.5, 1.0]


@pytest.mark.parametrize("status", [429, 500, 502, 503, 504])
def test_transient_http_status_retried(status):
    sleeps: list[float] = []

    def handler(req, n):
        if n == 1:
            return HttpResponse(status=status, body=b"{}")
        return _route_ok(req)

    transport = MockTransport(handler)
    result = pedestrian_route(
        ORIGIN,
        DESTINATION,
        consent=CONSENT,
        env=ENV,
        transport=transport,
        cache=ResponseCache(0),
        counter=CallCounter(10, 100),
        sleep=sleeps.append,
        max_retries=2,
    )
    assert result["distance_m"] == 1234.5
    assert len(transport.requests) == 2
    assert sleeps == [0.5]


def test_non_transient_http_error_not_retried():
    sleeps: list[float] = []
    transport = MockTransport(lambda req, n: HttpResponse(status=400, body=b"{}"))
    with pytest.raises(GeoProviderHttpError) as exc:
        pedestrian_route(
            ORIGIN,
            DESTINATION,
            consent=CONSENT,
            env=ENV,
            transport=transport,
            cache=ResponseCache(0),
            counter=CallCounter(10, 100),
            sleep=sleeps.append,
        )
    assert exc.value.code == "provider_http_error"
    assert len(transport.requests) == 1
    assert sleeps == []


def test_timeout_env_passed_to_request():
    transport = MockTransport(_route_ok)
    env = {**ENV, "FG_GEO_HTTP_TIMEOUT_S": "2.5"}
    pedestrian_route(
        ORIGIN,
        DESTINATION,
        consent=CONSENT,
        env=env,
        transport=transport,
        cache=ResponseCache(0),
        counter=CallCounter(10, 100),
    )
    assert transport.requests[0].timeout == 2.5


# --------------------------------------------------------------------------- cache


def test_cache_ttl_capped_at_30_days():
    assert MAX_CACHE_TTL_S == 30 * 24 * 60 * 60
    assert validate_cache_ttl(MAX_CACHE_TTL_S) == MAX_CACHE_TTL_S
    assert validate_cache_ttl(0) == 0
    with pytest.raises(GeoCacheTtlError) as exc:
        validate_cache_ttl(MAX_CACHE_TTL_S + 1)
    assert exc.value.code == "provider_cache_ttl_exceeded"
    with pytest.raises(GeoCacheTtlError):
        validate_cache_ttl(-1)
    with pytest.raises(GeoCacheTtlError):
        ResponseCache(MAX_CACHE_TTL_S + 1)

    env = {**ENV, "FG_GEO_CACHE_TTL_S": str(MAX_CACHE_TTL_S + 1)}
    transport = MockTransport(_route_ok)
    with pytest.raises(GeoCacheTtlError):
        pedestrian_route(
            ORIGIN,
            DESTINATION,
            consent=CONSENT,
            env=env,
            transport=transport,
            counter=CallCounter(10, 100),
        )
    with pytest.raises(GeoCacheTtlError):
        elevation_profile(
            [ORIGIN, DESTINATION],
            consent=CONSENT,
            env=env,
            transport=transport,
            counter=CallCounter(10, 100),
        )
    assert transport.requests == []


def test_cache_hit_avoids_second_call_and_expires():
    clock = FakeClock()
    cache = ResponseCache(3600, clock=clock)
    counter = CallCounter(10, 100, clock=clock)
    transport = MockTransport(_route_ok)
    kwargs = dict(
        consent=CONSENT,
        env=ENV,
        transport=transport,
        cache=cache,
        counter=counter,
    )
    first = pedestrian_route(ORIGIN, DESTINATION, **kwargs)
    second = pedestrian_route(ORIGIN, DESTINATION, **kwargs)
    assert first["cached"] is False
    assert second["cached"] is True
    assert len(transport.requests) == 1
    assert counter.snapshot()["day_calls"] == 1

    clock.advance(3601)
    third = pedestrian_route(ORIGIN, DESTINATION, **kwargs)
    assert third["cached"] is False
    assert len(transport.requests) == 2
    assert counter.snapshot()["day_calls"] == 2


def test_elevation_cache_disabled_by_default_and_hits_when_enabled():
    transport = MockTransport(_elevation_ok([0.0, 10.0]))
    points = [{"lat": 0.0, "lon": 0.0}, {"lat": 0.0, "lon": 0.001}]
    # Sem FG_GEO_CACHE_TTL_S: elevação não cacheia (TTL padrão 0; sem permissão expressa).
    elevation_profile(
        points,
        consent=CONSENT,
        env=ENV,
        transport=transport,
        counter=CallCounter(10, 100),
    )
    elevation_profile(
        points,
        consent=CONSENT,
        env=ENV,
        transport=transport,
        counter=CallCounter(10, 100),
    )
    assert len(transport.requests) == 2

    clock = FakeClock()
    cache = ResponseCache(3600, clock=clock)
    counter = CallCounter(10, 100, clock=clock)
    elevation_profile(
        points, consent=CONSENT, env=ENV, transport=transport, cache=cache, counter=counter
    )
    elevation_profile(
        points, consent=CONSENT, env=ENV, transport=transport, cache=cache, counter=counter
    )
    assert len(transport.requests) == 3  # uma nova chamada, depois hit do cache
    assert counter.snapshot()["day_calls"] == 1


# --------------------------------------------------------------------------- chunking 512


def test_elevation_chunks_more_than_512_locations():
    points = [{"lat": 0.0, "lon": i * 0.000001} for i in range(600)]
    transport = MockTransport(_elevation_ok([100.0]))
    result = elevation_profile(
        points,
        consent=CONSENT,
        env=ENV,
        transport=transport,
        cache=ResponseCache(0),
        counter=CallCounter(10, 100),
    )
    assert result["point_count"] == 600
    assert result["elevation_requests"] == 2
    assert len(transport.requests) == 2
    sizes = [len(r.params["locations"].split("|")) for r in transport.requests]
    assert sizes == [512, 88]
    assert all(size <= 512 for size in sizes)
    assert result["ascent_m"] == 0.0
    assert result["stairs"] == "desconhecido (fonte)"


def test_chunking_respects_call_cap_between_chunks():
    points = [{"lat": 0.0, "lon": i * 0.000001} for i in range(600)]
    transport = MockTransport(_elevation_ok([100.0]))
    with pytest.raises(GeoProviderCallLimitError) as exc:
        elevation_profile(
            points,
            consent=CONSENT,
            env=ENV,
            transport=transport,
            cache=ResponseCache(0),
            counter=CallCounter(1, 100),
        )
    assert exc.value.code == "provider_call_limit_reached"
    assert len(transport.requests) == 1  # segundo lote bloqueado antes do HTTP


# --------------------------------------------------------------------------- erros de resposta


def test_provider_error_payloads_and_invalid_input():
    points = [{"lat": 0.0, "lon": 0.0}, {"lat": 0.0, "lon": 0.001}]
    zero = MockTransport(lambda req, n: _json_response({"status": "ZERO_RESULTS", "results": []}))
    with pytest.raises(GeoProviderHttpError) as exc:
        elevation_profile(
            points,
            consent=CONSENT,
            env=ENV,
            transport=zero,
            cache=ResponseCache(0),
            counter=CallCounter(10, 100),
        )
    assert exc.value.code == "provider_http_error"

    empty_routes = MockTransport(lambda req, n: _json_response({"routes": []}))
    with pytest.raises(GeoProviderHttpError):
        pedestrian_route(
            ORIGIN,
            DESTINATION,
            consent=CONSENT,
            env=ENV,
            transport=empty_routes,
            cache=ResponseCache(0),
            counter=CallCounter(10, 100),
        )

    bad_json = MockTransport(lambda req, n: HttpResponse(status=200, body=b"not-json"))
    with pytest.raises(GeoProviderHttpError):
        pedestrian_route(
            ORIGIN,
            DESTINATION,
            consent=CONSENT,
            env=ENV,
            transport=bad_json,
            cache=ResponseCache(0),
            counter=CallCounter(10, 100),
        )

    transport = MockTransport(_route_ok)
    with pytest.raises(GeoInvalidInputError):
        pedestrian_route(
            {"lat": 200.0, "lon": 0.0},
            DESTINATION,
            consent=CONSENT,
            env=ENV,
            transport=transport,
            cache=ResponseCache(0),
            counter=CallCounter(10, 100),
        )
    with pytest.raises(GeoInvalidInputError):
        elevation_profile(
            [ORIGIN],
            consent=CONSENT,
            env=ENV,
            transport=transport,
            cache=ResponseCache(0),
            counter=CallCounter(10, 100),
        )
    assert transport.requests == []


# --------------------------------------------------------------------------- política / isolamento


def test_injected_transport_means_default_transport_never_used(monkeypatch):
    def _boom(*args, **kwargs):
        raise AssertionError("default_transport não deveria ser chamado")

    monkeypatch.setattr(google_mod, "default_transport", _boom)
    transport = MockTransport(_route_ok)
    result = pedestrian_route(
        ORIGIN,
        DESTINATION,
        consent=CONSENT,
        env=ENV,
        transport=transport,
        cache=ResponseCache(0),
        counter=CallCounter(10, 100),
    )
    assert result["distance_m"] == 1234.5


def test_existing_geo_module_has_no_network_client_and_policy_documented():
    geo_dir = Path(geo_config.__file__).parent
    for path in geo_dir.glob("*.py"):
        source = path.read_text(encoding="utf-8")
        for token in ("import requests", "import httpx", "import urllib", "from urllib"):
            assert token not in source, f"{path.name} importa cliente de rede: {token}"

    repo_root = geo_dir.parents[2]
    policy = (repo_root / "docs" / "GEO_DATA_POLICY.md").read_text(encoding="utf-8")
    for needle in (
        "30 dias",
        "512",
        "GOOGLE_MAPS_API_KEY",
        "desconhecido (fonte)",
        "Q11",
        "FG_GEO_PROVIDER=google",
        "MOCK",
    ):
        assert needle in policy
    env_example = (repo_root / ".env.example").read_text(encoding="utf-8")
    assert "\nGOOGLE_MAPS_API_KEY=\n" in env_example
    assert SECRET_KEY not in env_example


def test_global_cache_does_not_thrash_between_elevation_and_route():
    """Cache global único: rota (24 h) e elevação (TTL 0 por padrão) coexistem sem se recriar."""
    reset_default_cache()
    clock = FakeClock()
    transport = MockTransport(lambda req, n: _route_ok(req, n) if "routes" in req.url else _elevation_ok([0.0])(req, n))
    counter = CallCounter(50, 500, clock=clock)
    kwargs = dict(consent=CONSENT, env=ENV, transport=transport, counter=counter, clock=clock)
    first = pedestrian_route(ORIGIN, DESTINATION, **kwargs)
    assert first["cached"] is False
    # Elevação no mesmo cache global (TTL padrão 0: não guarda, mas não descarta a rota).
    elevation_profile([{"lat": 0.0, "lon": 0.0}, {"lat": 0.0, "lon": 0.001}], **kwargs)
    second = pedestrian_route(ORIGIN, DESTINATION, **kwargs)
    assert second["cached"] is True
    route_calls = [r for r in transport.requests if "routes" in r.url]
    assert len(route_calls) == 1
