#!/usr/bin/env bash
# Sobe o backend localmente (sem Docker). Usa FG_DATABASE_URL se definida; senão inicia o
# PostgreSQL local de desenvolvimento (tools/devdb/pg.py) e usa o banco "fallguard".
set -euo pipefail
cd "$(dirname "$0")"
if [ -z "${FG_DATABASE_URL:-}" ]; then
  FG_DATABASE_URL="$(uv run --no-project --python 3.12 --with pgserver python ../tools/devdb/pg.py start | tail -1)"
fi
export FG_DATABASE_URL
# SSE são conexões longas: limita a espera do shutdown gracioso.
exec uv run uvicorn app.main:app --port "${PORT:-8000}" --timeout-graceful-shutdown 3 "$@"
