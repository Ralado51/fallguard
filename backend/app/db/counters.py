"""Contadores persistentes em PostgreSQL para tetos de chamadas externas (v1.2).

Substituem os contadores em memória do processo nos caminhos de produção:

- ``PgGeoCallCounter`` — teto diário e mensal (UTC) das chamadas ao Google Maps Platform
  (interface compatível com ``app.geo.providers.google.CallCounter``: ``acquire()`` levanta
  ``GeoProviderCallLimitError`` ANTES de qualquer HTTP; ``snapshot()``).
- ``PgLlmCallCounter`` — teto por sessão e por dia das chamadas ao LLM (interface compatível
  com ``app.llm.service.CallCounter``: ``try_consume(session_id, now)`` devolve motivo de
  recusa ou ``None``).

Atomicidade: cada operação roda em transação com ``pg_advisory_xact_lock`` no escopo, então
duas instâncias concorrentes não ultrapassam o teto. Limite 0 bloqueia todas as chamadas.
Nenhum dado pessoal é gravado: apenas escopo, janela (data/mês) e contagem.
"""

from __future__ import annotations

import threading
import time
from datetime import UTC, datetime, timezone
from typing import Any, Callable, Mapping

from psycopg_pool import ConnectionPool

_LOCK_NS = 5
GEO_SCOPE = "google_maps_calls"
LLM_SESSION_SCOPE = "llm_calls_session"
LLM_DAY_SCOPE = "llm_calls_day"

_pools: dict[str, ConnectionPool] = {}
_pools_lock = threading.Lock()


def pool_for_url(url: str) -> ConnectionPool:
    """Pool compartilhado por URL (criado sob demanda; usado só quando há FG_DATABASE_URL)."""
    with _pools_lock:
        pool = _pools.get(url)
        if pool is None:
            pool = ConnectionPool(url, min_size=0, max_size=2, open=True)
            _pools[url] = pool
        return pool


def close_pools() -> None:
    with _pools_lock:
        for pool in _pools.values():
            pool.close()
        _pools.clear()


def _lock(conn, key: str) -> None:
    conn.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, %s))", (key, _LOCK_NS))


def _read(conn, scope: str, window_key: str) -> int:
    row = conn.execute(
        "SELECT count FROM provider_call_counters WHERE scope = %s AND window_key = %s",
        (scope, window_key),
    ).fetchone()
    return int(row[0]) if row else 0


def _increment(conn, scope: str, window_key: str, now: datetime) -> None:
    conn.execute(
        "INSERT INTO provider_call_counters (scope, window_key, count, updated_at) "
        "VALUES (%s, %s, 1, %s) "
        "ON CONFLICT (scope, window_key) DO UPDATE SET "
        "count = provider_call_counters.count + 1, updated_at = EXCLUDED.updated_at",
        (scope, window_key, now),
    )


class PgGeoCallCounter:
    """Teto diário e mensal (UTC) das chamadas ao Google, persistido em PostgreSQL."""

    def __init__(
        self,
        pool: ConnectionPool,
        daily_limit: int,
        monthly_limit: int,
        *,
        clock: Callable[[], float] = time.time,
    ) -> None:
        if daily_limit < 0 or monthly_limit < 0:
            raise ValueError("Limites de chamadas devem ser >= 0.")
        self._pool = pool
        self.daily_limit = int(daily_limit)
        self.monthly_limit = int(monthly_limit)
        self._clock = clock

    def _keys(self) -> tuple[str, str]:
        dt = datetime.fromtimestamp(self._clock(), tz=UTC)
        return dt.date().isoformat(), dt.strftime("%Y-%m")

    def snapshot(self) -> dict[str, Any]:
        day, month = self._keys()
        with self._pool.connection() as conn:
            day_calls = _read(conn, GEO_SCOPE, f"day:{day}")
            month_calls = _read(conn, GEO_SCOPE, f"month:{month}")
        return {
            "day": day,
            "day_calls": day_calls,
            "daily_limit": self.daily_limit,
            "month": month,
            "month_calls": month_calls,
            "monthly_limit": self.monthly_limit,
            "scope": "postgres",
        }

    def acquire(self) -> None:
        from ..geo.providers.google import GeoProviderCallLimitError

        day, month = self._keys()
        day_key, month_key = f"day:{day}", f"month:{month}"
        now = datetime.fromtimestamp(self._clock(), tz=UTC)
        with self._pool.connection() as conn, conn.transaction():
            _lock(conn, f"geo_counter|{GEO_SCOPE}")
            day_count = _read(conn, GEO_SCOPE, day_key)
            month_count = _read(conn, GEO_SCOPE, month_key)
            if day_count >= self.daily_limit or month_count >= self.monthly_limit:
                raise GeoProviderCallLimitError(
                    "Limite de chamadas ao provedor Google atingido "
                    f"(diário={self.daily_limit}, mensal={self.monthly_limit}); "
                    "nenhuma requisição HTTP foi enviada."
                )
            _increment(conn, GEO_SCOPE, day_key, now)
            _increment(conn, GEO_SCOPE, month_key, now)


class PgLlmCallCounter:
    """Teto por sessão e por dia das chamadas ao LLM, persistido em PostgreSQL."""

    def __init__(
        self,
        pool: ConnectionPool,
        max_per_session: int,
        max_per_day: int,
    ) -> None:
        self._pool = pool
        self._max_per_session = max(0, int(max_per_session))
        self._max_per_day = max(0, int(max_per_day))

    @staticmethod
    def _day_key(now: datetime) -> str:
        if now.tzinfo is not None:
            now = now.astimezone(timezone.utc)
        return now.date().isoformat()

    def try_consume(self, session_id: str, now: datetime) -> str | None:
        day = self._day_key(now)
        session_key = f"session:{session_id}"
        day_key = f"day:{day}"
        with self._pool.connection() as conn, conn.transaction():
            _lock(conn, "llm_counter")
            session_count = _read(conn, LLM_SESSION_SCOPE, session_key)
            if session_count >= self._max_per_session:
                return "session_cap"
            day_count = _read(conn, LLM_DAY_SCOPE, day_key)
            if day_count >= self._max_per_day:
                return "day_cap"
            _increment(conn, LLM_SESSION_SCOPE, session_key, now)
            _increment(conn, LLM_DAY_SCOPE, day_key, now)
        return None


def counter_from_env(env: Mapping[str, str] | None) -> ConnectionPool | None:
    """Pool persistente quando FG_DATABASE_URL está definida; None caso contrário."""
    source = env if env is not None else None
    url = source.get("FG_DATABASE_URL") if source is not None else None
    if not isinstance(url, str) or not url.strip():
        return None
    return pool_for_url(url.strip())
