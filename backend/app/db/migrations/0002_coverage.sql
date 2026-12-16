-- 0002 — cobertura por modalidade (PRD §8.2, RF11–RF12). Guarda só o último heartbeat de cada
-- modalidade por sessão; o estado (AVAILABLE/DEGRADED/UNAVAILABLE) é calculado na leitura,
-- com o relógio do servidor.

CREATE TABLE coverage (
    session_id        text NOT NULL REFERENCES sessions (session_id) ON DELETE CASCADE,
    modality          text NOT NULL CHECK (modality IN ('VISION', 'IMU')),
    last_seen_at      timestamptz NOT NULL,      -- relógio do SERVIDOR (referência do estado)
    client_sent_at    timestamptz NOT NULL,      -- relógio do cliente (para medir desvio)
    stream_id         text NOT NULL,             -- muda a cada carga da página do cliente
    sequence          integer NOT NULL CHECK (sequence >= 0),
    active            boolean NOT NULL,
    quality_state     text NOT NULL CHECK (quality_state IN ('VALID', 'DEGRADED', 'INVALID')),
    quality_reasons   jsonb NOT NULL,
    input_mode        text NOT NULL,
    source_id         text NOT NULL,
    PRIMARY KEY (session_id, modality)
);
