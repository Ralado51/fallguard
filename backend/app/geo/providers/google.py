"""Provedor Google Maps Platform (Elevation API e Routes API para pedestre).

Autorizado pelo PO em Q11 (17/12/2026). Usável somente com ``FG_V12_GEO`` habilitada E
``FG_GEO_PROVIDER=google``. Chave apenas no servidor via ``GOOGLE_MAPS_API_KEY``; a chave
nunca aparece em logs, exceções, ``repr`` ou resultados.

Regras de cache (Google Maps Platform Terms of Service, §3.2.3(b), e Maps Service Specific
Terms, consultados em 17/12/2026):
- Termos gerais §3.2.3(b): "Customer will not cache Google Maps Content except as expressly
  permitted under the Maps Service Specific Terms."
- Maps Service Specific Terms (https://cloud.google.com/maps-platform/terms/maps-service-terms):
  - Directions API §4.3 e Routes API §20.3 permitem cache temporário de latitude/longitude
    por até 30 dias corridos.
  - A Elevation API NÃO possui provisão específica de cache nos Maps Service Specific Terms;
    a página de políticas (https://developers.google.com/maps/documentation/elevation/policies)
    diz "Cache or store Google Maps Content only as expressly permitted under the Google
    Maps Platform Service Specific Terms" e proíbe download em massa de "elevation values".
    Por isso o cache de elevação fica desabilitado por padrão (TTL 0) e, quando habilitado
    explicitamente, respeita o teto global de 30 dias.
- Limite de pontos da Elevation API: 512 localizações por requisição
  (https://developers.google.com/maps/documentation/elevation/requests-elevation:
  "There is a 512 point limit for this specific parameter.").

Escadas: nem a Routes API (RouteLegStep: distanceMeters, staticDuration, polyline,
startLocation, endLocation, navigationInstruction, travelAdvisory, localizedValues,
transitDetails, travelMode) nem a Directions API (step: duration, end_location,
html_instructions, polyline, start_location, travel_mode, distance, maneuver, transit_details)
expõem dados de escadas. O resultado marca ``stairs = "desconhecido (fonte)"``; nada é
inventado. Fontes consultadas em 17/12/2026:
- https://developers.google.com/maps/documentation/routes/reference/rest/v2/TopLevel/computeRoutes
- https://developers.google.com/maps/documentation/routes/understand-route-response
- https://developers.google.com/maps/documentation/directions/responses

Nenhuma trilha bruta é armazenada: apenas agregados (distância, ascensão/descida,
inclinação). O cache em memória guarda a resposta decodificada por no máximo 30 dias e não
é persistido em disco. Sem rastreamento contínuo: apenas ``mode='one_shot'``.
"""

from __future__ import annotations

import copy
import json
import math
import os
import socket
import time
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

from ..config import (
    GeoCacheTtlError,
    GeoInvalidInputError,
    GeoProviderCallLimitError,
    GeoProviderConfigError,
    GeoProviderHttpError,
    GeoProviderTimeoutError,
    reject_continuous_mode,
    require_google_provider,
    validate_consent,
)

API_KEY_ENV = "GOOGLE_MAPS_API_KEY"
PROVIDER_NAME = "google_maps_platform"

ELEVATION_URL = "https://maps.googleapis.com/maps/api/elevation/json"
ROUTES_URL = "https://routes.googleapis.com/directions/v2:computeRoutes"
ROUTES_FIELD_MASK = "routes.distanceMeters,routes.duration"

# Limite documentado da Elevation API (locations/path): 512 pontos por requisição.
MAX_ELEVATION_LOCATIONS_PER_REQUEST = 512

# Teto absoluto de cache para qualquer conteúdo do Google: 30 dias corridos.
MAX_CACHE_TTL_S = 30 * 24 * 60 * 60
# Padrão conservador para conteúdo do Google (24 h); elevação fica desabilitada por padrão.
DEFAULT_CACHE_TTL_S = 24 * 60 * 60
ELEVATION_DEFAULT_CACHE_TTL_S = 0.0
CACHE_TTL_ENV = "FG_GEO_CACHE_TTL_S"

DAILY_LIMIT_ENV = "FG_GEO_DAILY_CALL_LIMIT"
MONTHLY_LIMIT_ENV = "FG_GEO_MONTHLY_CALL_LIMIT"
DEFAULT_DAILY_CALL_LIMIT = 50
DEFAULT_MONTHLY_CALL_LIMIT = 500

TIMEOUT_ENV = "FG_GEO_HTTP_TIMEOUT_S"
DEFAULT_HTTP_TIMEOUT_S = 5.0

DEFAULT_MAX_RETRIES = 2
BACKOFF_BASE_S = 0.5
RETRYABLE_STATUS = frozenset({429, 500, 502, 503, 504})

STAIRS_UNKNOWN_LABEL = "desconhecido (fonte)"
STAIRS_NOTE = (
    "Google Maps Platform (Routes/Directions API) não expõe dados de escadas para rotas "
    "de pedestre; campo marcado como desconhecido (fonte)."
)

EARTH_RADIUS_M = 6_371_008.8
_ROUND = 3


def _round(value: float) -> float:
    return round(float(value), _ROUND)


def _haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * EARTH_RADIUS_M * math.asin(min(1.0, math.sqrt(a)))


def google_api_key(env: Mapping[str, str] | None = None) -> str:
    """Lê a chave apenas do ambiente do servidor. Erro nunca contém a chave."""
    source = os.environ if env is None else env
    key = source.get(API_KEY_ENV, "").strip()
    if not key:
        raise GeoProviderConfigError(
            f"{API_KEY_ENV} ausente; o provedor Google exige chave configurada apenas no servidor."
        )
    return key


# --------------------------------------------------------------------------- limites


def _parse_non_negative_int(raw: Any, default: int) -> int:
    if raw is None:
        return default
    text = str(raw).strip()
    if not text:
        return default
    try:
        value = int(text)
    except ValueError:
        return default
    return value if value >= 0 else default


def call_limits_from_env(env: Mapping[str, str] | None = None) -> tuple[int, int]:
    source = os.environ if env is None else env
    daily = _parse_non_negative_int(source.get(DAILY_LIMIT_ENV), DEFAULT_DAILY_CALL_LIMIT)
    monthly = _parse_non_negative_int(source.get(MONTHLY_LIMIT_ENV), DEFAULT_MONTHLY_CALL_LIMIT)
    return daily, monthly


def http_timeout_from_env(env: Mapping[str, str] | None = None) -> float:
    source = os.environ if env is None else env
    raw = source.get(TIMEOUT_ENV, "").strip()
    if not raw:
        return DEFAULT_HTTP_TIMEOUT_S
    try:
        value = float(raw)
    except ValueError:
        return DEFAULT_HTTP_TIMEOUT_S
    return value if value > 0 else DEFAULT_HTTP_TIMEOUT_S


def validate_cache_ttl(ttl_s: float) -> float:
    """TTL de cache do Google: 0 <= ttl <= 30 dias corridos (teto absoluto)."""
    if isinstance(ttl_s, bool) or not isinstance(ttl_s, (int, float)):
        raise GeoCacheTtlError("TTL de cache inválido; deve ser número em segundos.")
    value = float(ttl_s)
    if value < 0:
        raise GeoCacheTtlError("TTL de cache inválido; deve ser >= 0.")
    if value > MAX_CACHE_TTL_S:
        raise GeoCacheTtlError(
            "TTL de cache excede o máximo permitido de 30 dias para conteúdo do Google."
        )
    return value


def cache_ttl_from_env(
    env: Mapping[str, str] | None = None, *, default: float = DEFAULT_CACHE_TTL_S
) -> float:
    source = os.environ if env is None else env
    raw = source.get(CACHE_TTL_ENV, "").strip()
    if not raw:
        return validate_cache_ttl(default)
    try:
        value = float(raw)
    except ValueError as exc:
        raise GeoCacheTtlError("FG_GEO_CACHE_TTL_S inválido; deve ser número em segundos.") from exc
    return validate_cache_ttl(value)


class CallCounter:
    """Contador de chamadas por processo com teto diário e mensal (UTC).

    O contador é em memória (não compartilhado entre processos e zerado ao reiniciar);
    ``acquire()`` levanta ``provider_call_limit_reached`` ANTES de qualquer HTTP quando o
    teto diário ou mensal já foi atingido. Limite 0 bloqueia todas as chamadas.
    """

    def __init__(
        self,
        daily_limit: int = DEFAULT_DAILY_CALL_LIMIT,
        monthly_limit: int = DEFAULT_MONTHLY_CALL_LIMIT,
        *,
        clock: Callable[[], float] = time.time,
    ) -> None:
        if daily_limit < 0 or monthly_limit < 0:
            raise GeoInvalidInputError("Limites de chamadas devem ser >= 0.")
        self.daily_limit = daily_limit
        self.monthly_limit = monthly_limit
        self._clock = clock
        self._day_key: str | None = None
        self._day_count = 0
        self._month_key: str | None = None
        self._month_count = 0

    def _keys(self) -> tuple[str, str]:
        dt = datetime.fromtimestamp(self._clock(), tz=UTC)
        return dt.date().isoformat(), dt.strftime("%Y-%m")

    def snapshot(self) -> dict[str, Any]:
        day, month = self._keys()
        return {
            "day": day,
            "day_calls": self._day_count if day == self._day_key else 0,
            "daily_limit": self.daily_limit,
            "month": month,
            "month_calls": self._month_count if month == self._month_key else 0,
            "monthly_limit": self.monthly_limit,
            "scope": "per_process_in_memory",
        }

    def acquire(self) -> None:
        day, month = self._keys()
        if day != self._day_key:
            self._day_key = day
            self._day_count = 0
        if month != self._month_key:
            self._month_key = month
            self._month_count = 0
        if self._day_count >= self.daily_limit or self._month_count >= self.monthly_limit:
            raise GeoProviderCallLimitError(
                "Limite de chamadas ao provedor Google atingido "
                f"(diário={self.daily_limit}, mensal={self.monthly_limit}); "
                "nenhuma requisição HTTP foi enviada."
            )
        self._day_count += 1
        self._month_count += 1


# --------------------------------------------------------------------------- cache


_DEFAULT_COUNTER: CallCounter | None = None
_DEFAULT_COUNTER_LIMITS: tuple[int, int] | None = None


def reset_default_counter() -> None:
    global _DEFAULT_COUNTER, _DEFAULT_COUNTER_LIMITS
    _DEFAULT_COUNTER = None
    _DEFAULT_COUNTER_LIMITS = None


def _resolve_counter(
    env: Mapping[str, str] | None,
    counter: CallCounter | None,
    *,
    clock: Callable[[], float] | None,
) -> CallCounter:
    global _DEFAULT_COUNTER, _DEFAULT_COUNTER_LIMITS
    if counter is not None:
        return counter
    daily, monthly = call_limits_from_env(env)
    if clock is not None:
        # Relógio injetado: contador isolado da chamada (testes determinísticos).
        return CallCounter(daily, monthly, clock=clock)
    # v1.2: com FG_DATABASE_URL, o contador vive em PostgreSQL (persistente entre
    # reinícios e instâncias); sem banco, mantém o contador em memória do processo.
    import os

    source = os.environ if env is None else env
    url = source.get("FG_DATABASE_URL")
    if isinstance(url, str) and url.strip():
        from ...db.counters import PgGeoCallCounter, pool_for_url

        limits = (url.strip(), daily, monthly)
        if _DEFAULT_COUNTER is None or _DEFAULT_COUNTER_LIMITS != limits:
            _DEFAULT_COUNTER = PgGeoCallCounter(pool_for_url(url.strip()), daily, monthly)  # type: ignore[assignment]
            _DEFAULT_COUNTER_LIMITS = limits
        return _DEFAULT_COUNTER  # type: ignore[return-value]
    limits = (daily, monthly)
    if _DEFAULT_COUNTER is None or _DEFAULT_COUNTER_LIMITS != limits:
        _DEFAULT_COUNTER = CallCounter(daily, monthly)
        _DEFAULT_COUNTER_LIMITS = limits
    return _DEFAULT_COUNTER


class ResponseCache:
    """Cache em memória com TTL <= 30 dias e relógio injetável."""

    def __init__(self, ttl_s: float = MAX_CACHE_TTL_S, *, clock: Callable[[], float] = time.time) -> None:
        self.ttl_s = validate_cache_ttl(ttl_s)
        self._clock = clock
        self._store: dict[str, tuple[float, Any]] = {}

    def get(self, key: str) -> Any | None:
        entry = self._store.get(key)
        if entry is None:
            return None
        expires_at, value = entry
        if self._clock() >= expires_at:
            self._store.pop(key, None)
            return None
        return copy.deepcopy(value)

    def set(self, key: str, value: Any, ttl_s: float | None = None) -> None:
        # TTL por entrada (elevação pode ter TTL 0 enquanto rota tem 24 h no mesmo cache).
        ttl = self.ttl_s if ttl_s is None else validate_cache_ttl(ttl_s)
        if ttl <= 0:
            return
        self._store[key] = (self._clock() + ttl, copy.deepcopy(value))

    def clear(self) -> None:
        self._store.clear()

    def __len__(self) -> int:
        return len(self._store)


_DEFAULT_CACHE: ResponseCache | None = None
_DEFAULT_CACHE_TTL: float | None = None


def reset_default_cache() -> None:
    global _DEFAULT_CACHE, _DEFAULT_CACHE_TTL
    _DEFAULT_CACHE = None
    _DEFAULT_CACHE_TTL = None


def _resolve_cache(
    env: Mapping[str, str] | None, cache: ResponseCache | None, *, default_ttl: float
) -> ResponseCache:
    global _DEFAULT_CACHE, _DEFAULT_CACHE_TTL
    if cache is not None:
        return cache
    # Cache global único; o TTL efetivo (<= 30 dias) é aplicado por entrada no set().
    if _DEFAULT_CACHE is None:
        _DEFAULT_CACHE = ResponseCache(MAX_CACHE_TTL_S)
        _DEFAULT_CACHE_TTL = None
    return _DEFAULT_CACHE


def _effective_ttl(
    env: Mapping[str, str] | None,
    cache: ResponseCache | None,
    *,
    default_ttl: float,
) -> float:
    """TTL efetivo: env explícita > TTL do cache injetado > padrão da operação (<= 30 dias)."""
    if env is not None and str(env.get(CACHE_TTL_ENV, "")).strip():
        return cache_ttl_from_env(env, default=default_ttl)
    if cache is not None:
        return cache.ttl_s
    return validate_cache_ttl(default_ttl)


# --------------------------------------------------------------------------- HTTP


@dataclass(frozen=True)
class HttpRequest:
    """Requisição abstrata; ``key`` e cabeçalhos sensíveis são redigidos em ``repr``."""

    method: str
    url: str
    params: Mapping[str, str] = field(default_factory=dict)
    headers: Mapping[str, str] = field(default_factory=dict)
    body: bytes | None = None
    timeout: float = DEFAULT_HTTP_TIMEOUT_S

    def __repr__(self) -> str:
        params = {k: ("[REDACTED]" if k == "key" else v) for k, v in self.params.items()}
        headers = {
            k: ("[REDACTED]" if k.lower() in ("x-goog-api-key", "authorization") else v)
            for k, v in self.headers.items()
        }
        body_len = len(self.body) if self.body is not None else 0
        return (
            f"HttpRequest(method={self.method!r}, url={self.url!r}, params={params!r}, "
            f"headers={headers!r}, body=<{body_len} bytes>, timeout={self.timeout!r})"
        )


@dataclass(frozen=True)
class HttpResponse:
    status: int
    body: bytes
    headers: Mapping[str, str] = field(default_factory=dict)


def default_transport(request: HttpRequest) -> HttpResponse:
    """Transporte real (urllib). Não registra URL nem parâmetros em log."""
    url = request.url
    if request.params:
        url = f"{url}?{urllib.parse.urlencode(request.params)}"
    req = urllib.request.Request(url, data=request.body, method=request.method)
    for name, value in request.headers.items():
        req.add_header(name, value)
    with urllib.request.urlopen(req, timeout=request.timeout) as resp:
        return HttpResponse(status=int(resp.status), body=resp.read())


def _execute_json(
    request: HttpRequest,
    *,
    transport: Callable[[HttpRequest], HttpResponse],
    counter: CallCounter,
    sleep: Callable[[float], None],
    max_retries: int,
) -> dict[str, Any]:
    """Executa com contagem de cota, timeout e backoff exponencial limitado.

    Mensagens de erro nunca incluem URL, parâmetros, cabeçalhos ou a chave.
    """
    attempts = max(0, int(max_retries)) + 1
    last_error: Exception | None = None
    for attempt in range(attempts):
        counter.acquire()
        try:
            response = transport(request)
        except urllib.error.HTTPError as exc:
            status = int(getattr(exc, "code", 0) or 0)
            if status in RETRYABLE_STATUS or 500 <= status <= 599:
                last_error = GeoProviderHttpError(
                    f"HTTP {status} do provedor Google (tentativa {attempt + 1}/{attempts})."
                )
            else:
                raise GeoProviderHttpError(f"HTTP {status} do provedor Google.") from None
        except (TimeoutError, socket.timeout):
            last_error = GeoProviderTimeoutError(
                f"Timeout na chamada ao provedor Google (tentativa {attempt + 1}/{attempts})."
            )
        except urllib.error.URLError as exc:
            reason = getattr(exc, "reason", None)
            if isinstance(reason, (TimeoutError, socket.timeout)):
                last_error = GeoProviderTimeoutError(
                    f"Timeout na chamada ao provedor Google (tentativa {attempt + 1}/{attempts})."
                )
            else:
                last_error = GeoProviderHttpError(
                    f"Falha de rede na chamada ao provedor Google (tentativa {attempt + 1}/{attempts})."
                )
        except GeoProviderHttpError as exc:
            # Erro estruturado lançado por transporte simulado; não é retentável.
            raise exc from None
        else:
            status = int(response.status)
            if status in RETRYABLE_STATUS or 500 <= status <= 599:
                last_error = GeoProviderHttpError(
                    f"HTTP {status} do provedor Google (tentativa {attempt + 1}/{attempts})."
                )
            elif status >= 400:
                raise GeoProviderHttpError(f"HTTP {status} do provedor Google.")
            else:
                try:
                    payload = json.loads(response.body.decode("utf-8"))
                except (UnicodeDecodeError, json.JSONDecodeError) as exc:
                    raise GeoProviderHttpError(
                        "Resposta JSON inválida do provedor Google."
                    ) from exc
                if not isinstance(payload, dict):
                    raise GeoProviderHttpError("Resposta inesperada do provedor Google.")
                return payload
        if attempt + 1 < attempts:
            sleep(BACKOFF_BASE_S * (2**attempt))
    assert last_error is not None
    raise last_error


# --------------------------------------------------------------------------- validação


def _validate_lat_lon(value: Any, label: str = "ponto") -> tuple[float, float]:
    lat: Any = None
    lon: Any = None
    if isinstance(value, Mapping):
        lat = value.get("lat", value.get("latitude"))
        lon = value.get("lon", value.get("lng", value.get("longitude")))
    elif isinstance(value, Sequence) and not isinstance(value, (str, bytes)) and len(value) == 2:
        lat, lon = value
    if (
        isinstance(lat, bool)
        or isinstance(lon, bool)
        or not isinstance(lat, (int, float))
        or not isinstance(lon, (int, float))
    ):
        raise GeoInvalidInputError(f"{label} exige lat e lon numéricos.")
    if not (-90.0 <= float(lat) <= 90.0 and -180.0 <= float(lon) <= 180.0):
        raise GeoInvalidInputError(f"{label} com lat/lon fora de faixa.")
    return float(lat), float(lon)


def _validate_route_points(points: Any) -> list[tuple[float, float]]:
    if not isinstance(points, Sequence) or isinstance(points, (str, bytes)):
        raise GeoInvalidInputError("Trajeto exige lista de pontos {lat, lon}.")
    coords = [_validate_lat_lon(p, "ponto do trajeto") for p in points]
    if len(coords) < 2:
        raise GeoInvalidInputError("Trajeto exige ao menos 2 pontos para calcular inclinação.")
    return coords


def _require_transport(
    transport: Callable[[HttpRequest], HttpResponse] | None,
) -> Callable[[HttpRequest], HttpResponse]:
    return default_transport if transport is None else transport


# --------------------------------------------------------------------------- elevação


def _parse_elevation_payload(payload: Mapping[str, Any], expected: int) -> list[float]:
    status = payload.get("status")
    if status != "OK":
        raise GeoProviderHttpError(f"Elevation API retornou status={status!r}.")
    results = payload.get("results")
    if not isinstance(results, list) or len(results) != expected:
        raise GeoProviderHttpError(
            "Elevation API retornou quantidade de resultados diferente da solicitada."
        )
    elevations: list[float] = []
    for item in results:
        elevation = item.get("elevation") if isinstance(item, Mapping) else None
        if isinstance(elevation, bool) or not isinstance(elevation, (int, float)):
            raise GeoProviderHttpError("Elevation API retornou elevação inválida.")
        elevations.append(float(elevation))
    return elevations


def _fetch_elevations(
    coords: Sequence[tuple[float, float]],
    *,
    env: Mapping[str, str] | None,
    transport: Callable[[HttpRequest], HttpResponse],
    counter: CallCounter,
    cache: ResponseCache,
    sleep: Callable[[float], None],
    max_retries: int,
    timeout: float,
    key: str,
    cache_ttl: float = 0.0,
) -> tuple[list[float], int]:
    elevations: list[float] = []
    requests_made = 0
    chunk_size = MAX_ELEVATION_LOCATIONS_PER_REQUEST
    elev_ttl = cache_ttl
    for start in range(0, len(coords), chunk_size):
        chunk = coords[start : start + chunk_size]
        cache_key = "elevation:" + "|".join(f"{lat:.6f},{lon:.6f}" for lat, lon in chunk)
        cached = cache.get(cache_key) if elev_ttl > 0 else None
        if cached is not None:
            elevations.extend(cached)
            continue
        locations = "|".join(f"{lat:.6f},{lon:.6f}" for lat, lon in chunk)
        request = HttpRequest(
            method="GET",
            url=ELEVATION_URL,
            params={"locations": locations, "key": key},
            timeout=timeout,
        )
        payload = _execute_json(
            request,
            transport=transport,
            counter=counter,
            sleep=sleep,
            max_retries=max_retries,
        )
        requests_made += 1
        chunk_elevations = _parse_elevation_payload(payload, len(chunk))
        cache.set(cache_key, chunk_elevations, ttl_s=elev_ttl)
        elevations.extend(chunk_elevations)
    return elevations, requests_made


def compute_incline_metrics(samples: Sequence[Any]) -> dict[str, Any]:
    """Calcula distância/ascensão/descida/inclinação a partir de amostras de elevação.

    ``samples``: sequência de ``{lat, lon, ele_m|elevation_m|elevation}`` ou tuplas
    ``(lat, lon, elevação_m)``. Função pura (sem rede), útil para testes sintéticos.
    """
    if not isinstance(samples, Sequence) or isinstance(samples, (str, bytes)):
        raise GeoInvalidInputError("Amostras de elevação devem ser uma lista.")
    parsed: list[tuple[float, float, float]] = []
    for sample in samples:
        if isinstance(sample, Mapping):
            lat, lon = _validate_lat_lon(sample, "amostra de elevação")
            ele = sample.get("ele_m", sample.get("elevation_m", sample.get("elevation")))
        elif (
            isinstance(sample, Sequence)
            and not isinstance(sample, (str, bytes))
            and len(sample) == 3
        ):
            lat, lon = _validate_lat_lon(sample[:2], "amostra de elevação")
            ele = sample[2]
        else:
            raise GeoInvalidInputError("Amostra de elevação inválida.")
        if isinstance(ele, bool) or not isinstance(ele, (int, float)):
            raise GeoInvalidInputError("Elevação da amostra deve ser numérica.")
        parsed.append((lat, lon, float(ele)))
    if len(parsed) < 2:
        raise GeoInvalidInputError("São necessárias ao menos 2 amostras de elevação.")
    horizontal_total = 0.0
    distance_3d_total = 0.0
    ascent = 0.0
    descent = 0.0
    max_incline_pct = 0.0
    for a, b in zip(parsed, parsed[1:]):
        h = _haversine_m(a[0], a[1], b[0], b[1])
        dz = b[2] - a[2]
        horizontal_total += h
        distance_3d_total += math.hypot(h, dz)
        if dz > 0:
            ascent += dz
        elif dz < 0:
            descent += -dz
        if h > 0:
            max_incline_pct = max(max_incline_pct, abs(dz) / h * 100.0)
    avg_incline_pct = (
        (ascent - descent) / horizontal_total * 100.0 if horizontal_total > 0 else 0.0
    )
    return {
        "sample_count": len(parsed),
        "horizontal_distance_m": _round(horizontal_total),
        "distance_m": _round(distance_3d_total),
        "ascent_m": _round(ascent),
        "descent_m": _round(descent),
        "avg_incline_pct": _round(avg_incline_pct),
        "max_incline_pct": _round(max_incline_pct),
    }


def elevation_profile(
    points: Sequence[Any],
    *,
    consent: Any,
    mode: str = "one_shot",
    env: Mapping[str, str] | None = None,
    transport: Callable[[HttpRequest], HttpResponse] | None = None,
    counter: CallCounter | None = None,
    cache: ResponseCache | None = None,
    clock: Callable[[], float] | None = None,
    sleep: Callable[[float], None] | None = None,
    max_retries: int = DEFAULT_MAX_RETRIES,
) -> dict[str, Any]:
    """Perfil agregado de elevação/inclinação via Google Elevation API.

    Agrupa em lotes de no máximo 512 localizações por requisição. Retorna apenas agregados
    (sem pontos brutos, sem trilha). Exige flags, consentimento explícito versionado e
    modo pontual; escadas ficam como "desconhecido (fonte)".
    """
    require_google_provider(env)
    consent_norm = validate_consent(consent)
    reject_continuous_mode(mode)
    key = google_api_key(env)
    coords = _validate_route_points(points)
    transport_fn = _require_transport(transport)
    sleep_fn = time.sleep if sleep is None else sleep
    resolved_counter = _resolve_counter(env, counter, clock=clock)
    resolved_cache = _resolve_cache(env, cache, default_ttl=ELEVATION_DEFAULT_CACHE_TTL_S)
    elev_ttl = _effective_ttl(env, cache, default_ttl=ELEVATION_DEFAULT_CACHE_TTL_S)
    elevations, requests_made = _fetch_elevations(
        coords,
        env=env,
        transport=transport_fn,
        counter=resolved_counter,
        cache=resolved_cache,
        sleep=sleep_fn,
        max_retries=max_retries,
        timeout=http_timeout_from_env(env),
        key=key,
        cache_ttl=elev_ttl,
    )
    samples = [(lat, lon, ele) for (lat, lon), ele in zip(coords, elevations)]
    metrics = compute_incline_metrics(samples)
    return {
        "provider": PROVIDER_NAME,
        "api": "elevation",
        "provenance": "LIVE",
        "mode": "one_shot",
        "consent": consent_norm,
        "point_count": len(coords),
        "elevation_requests": requests_made,
        "max_locations_per_request": MAX_ELEVATION_LOCATIONS_PER_REQUEST,
        **metrics,
        "stairs": STAIRS_UNKNOWN_LABEL,
        "stairs_source": "unknown",
        "stairs_note": STAIRS_NOTE,
        "raw_trail_stored": False,
        "note": (
            "Agregados de elevação/inclinação de provedor externo (Google Elevation API); "
            "não é validação de campo (HV-14) nem representa escadas mapeadas."
        ),
    }


# --------------------------------------------------------------------------- rotas


def _parse_route_payload(payload: Mapping[str, Any]) -> dict[str, Any]:
    if "error" in payload:
        raise GeoProviderHttpError("Routes API retornou erro.")
    routes = payload.get("routes")
    if not isinstance(routes, list) or not routes:
        raise GeoProviderHttpError("Routes API não retornou rota para pedestre.")
    route = routes[0]
    if not isinstance(route, Mapping):
        raise GeoProviderHttpError("Routes API retornou rota inválida.")
    distance = route.get("distanceMeters")
    if isinstance(distance, bool) or not isinstance(distance, (int, float)):
        raise GeoProviderHttpError("Routes API retornou distância inválida.")
    duration_s: int | None = None
    raw_duration = route.get("duration")
    if isinstance(raw_duration, str) and raw_duration.endswith("s"):
        try:
            duration_s = int(round(float(raw_duration[:-1])))
        except ValueError:
            duration_s = None
    elif isinstance(raw_duration, (int, float)) and not isinstance(raw_duration, bool):
        duration_s = int(round(float(raw_duration)))
    return {"distance_m": _round(float(distance)), "duration_s": duration_s}


def pedestrian_route(
    origin: Any,
    destination: Any,
    *,
    consent: Any,
    mode: str = "one_shot",
    env: Mapping[str, str] | None = None,
    transport: Callable[[HttpRequest], HttpResponse] | None = None,
    counter: CallCounter | None = None,
    cache: ResponseCache | None = None,
    clock: Callable[[], float] | None = None,
    sleep: Callable[[float], None] | None = None,
    max_retries: int = DEFAULT_MAX_RETRIES,
) -> dict[str, Any]:
    """Rota de pedestre via Google Routes API (WALK), retornando apenas agregados.

    O field mask solicita somente distância e duração (sem polyline/trilha bruta). Escadas
    não existem na API e são marcadas como "desconhecido (fonte)".
    """
    require_google_provider(env)
    consent_norm = validate_consent(consent)
    reject_continuous_mode(mode)
    key = google_api_key(env)
    origin_coord = _validate_lat_lon(origin, "origem")
    destination_coord = _validate_lat_lon(destination, "destino")
    transport_fn = _require_transport(transport)
    sleep_fn = time.sleep if sleep is None else sleep
    resolved_counter = _resolve_counter(env, counter, clock=clock)
    resolved_cache = _resolve_cache(env, cache, default_ttl=DEFAULT_CACHE_TTL_S)

    cache_key = (
        f"route:walk:{origin_coord[0]:.6f},{origin_coord[1]:.6f}"
        f"->{destination_coord[0]:.6f},{destination_coord[1]:.6f}"
    )
    route_ttl = _effective_ttl(env, cache, default_ttl=DEFAULT_CACHE_TTL_S)
    cached = resolved_cache.get(cache_key) if route_ttl > 0 else None
    if cached is not None:
        cached["cached"] = True
        return cached

    body = json.dumps(
        {
            "origin": {
                "location": {
                    "latLng": {"latitude": origin_coord[0], "longitude": origin_coord[1]}
                }
            },
            "destination": {
                "location": {
                    "latLng": {
                        "latitude": destination_coord[0],
                        "longitude": destination_coord[1],
                    }
                }
            },
            "travelMode": "WALK",
            "units": "METRIC",
            "computeAlternativeRoutes": False,
        }
    ).encode("utf-8")
    request = HttpRequest(
        method="POST",
        url=ROUTES_URL,
        headers={
            "Content-Type": "application/json",
            "X-Goog-Api-Key": key,
            "X-Goog-FieldMask": ROUTES_FIELD_MASK,
        },
        body=body,
        timeout=http_timeout_from_env(env),
    )
    payload = _execute_json(
        request,
        transport=transport_fn,
        counter=resolved_counter,
        sleep=sleep_fn,
        max_retries=max_retries,
    )
    metrics = _parse_route_payload(payload)
    result: dict[str, Any] = {
        "provider": PROVIDER_NAME,
        "api": "routes",
        "provenance": "LIVE",
        "mode": "one_shot",
        "consent": consent_norm,
        "distance_m": metrics["distance_m"],
        "duration_s": metrics["duration_s"],
        "stairs": STAIRS_UNKNOWN_LABEL,
        "stairs_source": "unknown",
        "stairs_note": STAIRS_NOTE,
        "raw_trail_stored": False,
        "cached": False,
        "note": (
            "Rota de pedestre de provedor externo (Google Routes API, travelMode=WALK); "
            "sem polyline/trilha bruta armazenada; escadas desconhecidas (fonte); "
            "não é validação de campo (HV-14)."
        ),
    }
    resolved_cache.set(cache_key, result, ttl_s=route_ttl)
    return copy.deepcopy(result)
