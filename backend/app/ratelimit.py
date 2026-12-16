"""Limitação de taxa simples em memória (PRD §10: limitação de tamanho/taxa).

Janela deslizante por chave (IP do cliente). Valores configuráveis por ambiente:
  FG_RATE_LIMIT_RPM        requisições por minuto por IP (padrão 120)
  FG_RATE_LIMIT_SESSION_RPM criações de sessão por minuto por IP (padrão 20)
  FG_RATE_LIMIT_WINDOW_S   janela em segundos (padrão 60)
  FG_TRUST_PROXY=1         usa o primeiro IP de X-Forwarded-For (atrás do Caddy)

Em memória e por processo: adequado à demo de instância única; para múltiplas réplicas
seria necessário armazenamento compartilhado (ver docs/LIMITATIONS.md).
"""

from __future__ import annotations

import math
import threading
import time
from collections import defaultdict, deque
from collections.abc import Callable


class SlidingWindowLimiter:
    def __init__(self, limit: int, window_s: float = 60.0, clock: Callable[[], float] = time.monotonic) -> None:
        if limit < 1:
            raise ValueError("limit deve ser >= 1")
        self.limit = limit
        self.window_s = window_s
        self.clock = clock
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, key: str) -> tuple[bool, float]:
        """Retorna (permitido, retry_after_s). Registra a requisição quando permitida."""
        now = self.clock()
        cutoff = now - self.window_s
        with self._lock:
            q = self._hits[key]
            while q and q[0] <= cutoff:
                q.popleft()
            if len(q) >= self.limit:
                retry = max(0.0, q[0] + self.window_s - now)
                return False, retry
            q.append(now)
            # Limpeza oportunista de chaves ociosas (evita crescimento ilimitado).
            if len(self._hits) > 10_000:
                for k in [k for k, v in self._hits.items() if not v or v[-1] <= cutoff]:
                    del self._hits[k]
            return True, 0.0


def retry_after_header(retry_after_s: float) -> str:
    return str(max(1, math.ceil(retry_after_s)))


def build_rate_limiters(env: dict[str, str] | None = None) -> dict[str, SlidingWindowLimiter]:
    """Limites de produção/locais a partir do ambiente (padrões PRD §10: 120/min e 20/min).

    O ambiente E2E (web/playwright.config.ts) sobe os limites apenas no servidor de teste.
    """
    import os

    e = os.environ if env is None else env
    window_s = float(e.get("FG_RATE_LIMIT_WINDOW_S", "60"))
    return {
        "general": SlidingWindowLimiter(int(e.get("FG_RATE_LIMIT_RPM", "120")), window_s),
        "session": SlidingWindowLimiter(int(e.get("FG_RATE_LIMIT_SESSION_RPM", "20")), window_s),
    }
