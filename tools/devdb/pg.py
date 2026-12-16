"""PostgreSQL local de DESENVOLVIMENTO/TESTE, sem Docker e sem sudo.

Usa `pgserver` (binários oficiais do PostgreSQL empacotados em wheel; exige Python ≤ 3.12),
executado isolado via uv. O backend (Python 3.14) só recebe a URL de conexão.
Produção usa um PostgreSQL normal via DATABASE_URL.

    uv run --no-project --python 3.12 --with pgserver python tools/devdb/pg.py start|uri|stop

Dados em data/pgdata/ (ignorado pelo Git).
"""

import sys
from pathlib import Path

import pgserver

PGDATA = Path(__file__).resolve().parents[2] / "data" / "pgdata"
DBNAME = "fallguard"


def main() -> None:
    cmd = sys.argv[1] if len(sys.argv) > 1 else "uri"
    PGDATA.mkdir(parents=True, exist_ok=True)
    srv = pgserver.get_server(PGDATA, cleanup_mode=None)  # continua rodando após sair
    if cmd in ("start", "uri"):
        if "1" not in srv.psql(f"SELECT 1 FROM pg_database WHERE datname = '{DBNAME}'"):
            srv.psql(f"CREATE DATABASE {DBNAME}")
        print(srv.get_uri(DBNAME))
    elif cmd == "stop":
        srv.cleanup_mode = "stop"
        srv.cleanup()
        print("stopped")
    else:
        sys.exit(f"comando desconhecido: {cmd}")


if __name__ == "__main__":
    main()
