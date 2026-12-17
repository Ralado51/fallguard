-- 0005 — v1.2: contadores persistentes (PostgreSQL) dos tetos de chamadas externas:
-- Google Maps Platform (diário/mensal) e LLM (por sessão/dia). Antes ficavam em memória
-- do processo; agora sobrevivem a reinícios e valem para múltiplas instâncias.
-- Nenhum dado pessoal: só escopo, janela (data/mês) e contagem.

CREATE TABLE provider_call_counters (
    scope       text NOT NULL,
    window_key  text NOT NULL,
    count       integer NOT NULL CHECK (count >= 0),
    updated_at  timestamptz NOT NULL,
    PRIMARY KEY (scope, window_key)
);
