# ADR-0004 — PostgreSQL como persistência; execução local sem Docker

**Status:** aceito (16/12/2026) · **Contexto:** PRD §8 (PostgreSQL), auditoria de 16/12 (achado 4)

## Contexto

O slice G1 guardava sessões, evidências e incidentes em memória, o que desviava do PRD §8.
O PO pediu execução local sem Docker por enquanto, e a máquina de desenvolvimento não tinha
PostgreSQL instalado (instalar pelo `apt` exige `sudo` do PO).

## Decisão

- **PostgreSQL é a única persistência** (sem fallback em memória). A aplicação não sobe sem
  `FG_DATABASE_URL`.
- Esquema por **migrações SQL versionadas** (`backend/app/db/migrations/`), aplicadas na subida
  (`FG_AUTO_MIGRATE=1`, padrão) ou via `python -m app.db.migrate`.
- Acesso com `psycopg` 3 + pool. Idempotência garantida por chave primária `(session_id, event_id)`
  e lock consultivo transacional; sequência única por fluxo da fonte. A timeline é append-only
  **no banco** (trigger proíbe `UPDATE`).
- **Desenvolvimento e teste locais:** `tools/devdb/pg.py` roda um PostgreSQL real (16.x) pelo
  pacote `pgserver`, que empacota os binários oficiais, em ambiente Python 3.12 isolado via `uv`.
  O backend segue em Python 3.14 e só recebe a URL. Os testes criam um banco descartável por
  execução. Sem banco, o teste **falha**.
- Produção e deploy usam um PostgreSQL convencional pela mesma `FG_DATABASE_URL`.

## Consequências

- ✅ Durabilidade entre reinícios e idempotência sob concorrência verificadas por testes.
- ✅ Nada a instalar com `sudo`; um PostgreSQL de sistema também funciona (`FG_DATABASE_URL`).
- ⚠️ O `pgserver` é ferramenta de desenvolvimento de terceiros (só wheels até Python 3.12) e o
  servidor local continua rodando até `pg.py stop`. Não usar em produção.
- ⚠️ No WSL2, `TRUNCATE` (fsync) custa segundos; os testes isolam com `DELETE` em cascata.
