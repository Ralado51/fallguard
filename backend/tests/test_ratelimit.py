"""Rate limiting (PRD §10): janela deslizante pura e middleware HTTP."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.ratelimit import SlidingWindowLimiter, build_rate_limiters, retry_after_header


class FakeClock:
    def __init__(self) -> None:
        self.t = 1000.0

    def __call__(self) -> float:
        return self.t


def test_limiter_allows_up_to_limit_then_blocks_with_retry_after():
    clock = FakeClock()
    lim = SlidingWindowLimiter(3, window_s=60, clock=clock)
    for _ in range(3):
        assert lim.check("1.2.3.4") == (True, 0.0)
    ok, retry = lim.check("1.2.3.4")
    assert ok is False and retry > 0
    # Outra chave (outro IP) não é afetada.
    assert lim.check("5.6.7.8") == (True, 0.0)
    # Após a janela, libera de novo.
    clock.t += 60.0
    assert lim.check("1.2.3.4") == (True, 0.0)
    assert retry_after_header(retry) in {"1", "60"}


def test_limiter_window_slides_per_hit():
    clock = FakeClock()
    lim = SlidingWindowLimiter(2, window_s=10, clock=clock)
    assert lim.check("k")[0]
    clock.t += 6
    assert lim.check("k")[0]
    clock.t += 5  # primeira expirou (11 s), segunda ainda ativa (5 s)
    assert lim.check("k")[0]
    ok, retry = lim.check("k")
    assert not ok and 0 < retry <= 5


def test_api_returns_429_with_retry_after(client: TestClient, app_client):
    app = app_client.app
    original = app.state.ratelimit
    try:
        app.state.ratelimit = {
            "general": SlidingWindowLimiter(2, 60),
            "session": SlidingWindowLimiter(1, 60),
        }
        # Rotas /v1 contam; /healthz é isento.
        assert client.get("/v1/incidents").status_code == 401
        assert client.get("/v1/incidents").status_code == 401
        r = client.get("/v1/incidents")
        assert r.status_code == 429
        assert r.json()["detail"] == "limite de requisições excedido"
        assert int(r.headers["Retry-After"]) >= 1
        assert client.get("/healthz").status_code == 200

        # Limite específico de criação de sessão (janela/limiter separados).
        assert client.post("/v1/demo/sessions").status_code == 201
        r2 = client.post("/v1/demo/sessions")
        assert r2.status_code == 429
    finally:
        app.state.ratelimit = original


def test_production_defaults_are_strict():
    """Sem variáveis, o backend usa 120/min geral e 20/min para criar sessão (não os limites do E2E)."""
    lim = build_rate_limiters({})
    assert lim["general"].limit == 120 and lim["general"].window_s == 60
    assert lim["session"].limit == 20 and lim["session"].window_s == 60
    custom = build_rate_limiters({"FG_RATE_LIMIT_RPM": "30", "FG_RATE_LIMIT_SESSION_RPM": "5", "FG_RATE_LIMIT_WINDOW_S": "10"})
    assert custom["general"].limit == 30 and custom["general"].window_s == 10
    assert custom["session"].limit == 5
