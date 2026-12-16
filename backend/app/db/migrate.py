"""Executor mínimo de migrações SQL versionadas (app/db/migrations/NNNN_*.sql).

Cada arquivo roda uma vez, em transação, registrado em schema_migrations.
Um lock consultivo serializa execuções concorrentes.

    uv run python -m app.db.migrate      # usa FG_DATABASE_URL
"""

from __future__ import annotations

import os
from pathlib import Path

import psycopg

MIGRATIONS = Path(__file__).parent / "migrations"
_LOCK_KEY = 7_410_001


def migrate(conninfo: str) -> list[str]:
    applied: list[str] = []
    with psycopg.connect(conninfo, autocommit=True) as conn:
        conn.execute("SELECT pg_advisory_lock(%s)", (_LOCK_KEY,))
        try:
            conn.execute(
                "CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())"
            )
            done = {r[0] for r in conn.execute("SELECT version FROM schema_migrations")}
            for f in sorted(MIGRATIONS.glob("*.sql")):
                if f.stem in done:
                    continue
                with conn.transaction():
                    conn.execute(f.read_text())
                    conn.execute("INSERT INTO schema_migrations (version) VALUES (%s)", (f.stem,))
                applied.append(f.stem)
        finally:
            conn.execute("SELECT pg_advisory_unlock(%s)", (_LOCK_KEY,))
    return applied


if __name__ == "__main__":
    url = os.environ.get("FG_DATABASE_URL")
    if not url:
        raise SystemExit("FG_DATABASE_URL não definida")
    print("aplicadas:", migrate(url) or "nenhuma (em dia)")
