"""Fixtures de teste sobre PostgreSQL REAL (nada de banco em memória).

Base: FG_TEST_DATABASE_URL, ou o PostgreSQL local de desenvolvimento
(tools/devdb/pg.py, iniciado automaticamente). Cada execução cria um banco
descartável, aplica as migrações e o remove ao final. Sem banco = ERRO, nunca skip.
"""

from __future__ import annotations

import os
import subprocess
import uuid
from pathlib import Path

import psycopg
import pytest
from fastapi.testclient import TestClient
from psycopg.conninfo import make_conninfo

ROOT = Path(__file__).resolve().parents[2]


def _base_url() -> str:
    url = os.environ.get("FG_TEST_DATABASE_URL")
    if url:
        return url
    r = subprocess.run(
        ["uv", "run", "--no-project", "--python", "3.12", "--with", "pgserver", "python", "tools/devdb/pg.py", "start"],
        cwd=ROOT,
        capture_output=True,
        text=True,
        timeout=300,
    )
    if r.returncode != 0:
        raise RuntimeError(f"PostgreSQL de teste indisponível:\n{r.stderr[-2000:]}")
    return r.stdout.strip().splitlines()[-1]


@pytest.fixture(scope="session")
def database_url():
    base = _base_url()
    name = f"fallguard_test_{uuid.uuid4().hex[:10]}"
    with psycopg.connect(base, autocommit=True) as c:
        c.execute(f'CREATE DATABASE "{name}"')
    url = make_conninfo(base, dbname=name)
    yield url
    with psycopg.connect(base, autocommit=True) as c:
        c.execute(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)')


@pytest.fixture(scope="session")
def app_client(database_url):
    os.environ["FG_DATABASE_URL"] = database_url
    from app.main import app

    with TestClient(app) as c:  # roda o lifespan: migrações + pool
        yield c


@pytest.fixture
def db(database_url):
    with psycopg.connect(database_url, autocommit=True) as c:
        yield c


@pytest.fixture
def client(app_client, db) -> TestClient:
    # Isolamento entre testes: apaga tudo (cascata a partir das sessões). DELETE em vez de
    # TRUNCATE: TRUNCATE recria arquivos e o fsync no WSL2 custa segundos por teste.
    db.execute("DELETE FROM sessions")
    # Rate limiter novo por teste (mesmo IP de teste não carrega o contador entre testes).
    from app.ratelimit import SlidingWindowLimiter

    app_client.app.state.ratelimit = {
        "general": SlidingWindowLimiter(120, 60),
        "session": SlidingWindowLimiter(20, 60),
    }
    return app_client
