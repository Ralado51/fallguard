-- 0004 — v1.2: evidências v2, estado dos agentes, traces, heartbeats v2 e cobertura
-- adaptativa por dispositivo + sensor + posição. Tudo com ON DELETE CASCADE na sessão
-- (a limpeza de 24 h e o encerramento continuam apagando tudo).

CREATE TABLE v2_evidence (
    session_id    text NOT NULL REFERENCES sessions (session_id) ON DELETE CASCADE,
    event_id      text NOT NULL,
    subject_ref   text NOT NULL,
    device_id     text NOT NULL,
    device_kind   text NOT NULL,
    body_position text NOT NULL,
    kind          text NOT NULL,
    input_mode    text NOT NULL,
    payload_hash  text NOT NULL,
    received_at   timestamptz NOT NULL,
    record        jsonb NOT NULL,
    incident_id   text,
    PRIMARY KEY (session_id, event_id)            -- idempotência (session_id, event_id)
);
CREATE INDEX v2_evidence_session_idx ON v2_evidence (session_id, received_at DESC);

CREATE TABLE v2_agent_state (
    session_id  text PRIMARY KEY REFERENCES sessions (session_id) ON DELETE CASCADE,
    state       jsonb NOT NULL,
    updated_at  timestamptz NOT NULL
);

CREATE TABLE v2_agent_traces (
    trace_id     bigserial PRIMARY KEY,
    session_id   text NOT NULL REFERENCES sessions (session_id) ON DELETE CASCADE,
    event_id     text NOT NULL,
    at           timestamptz NOT NULL,
    agent        text NOT NULL,
    rule_version text NOT NULL,
    decision     text NOT NULL,
    reasons      jsonb NOT NULL,
    data         jsonb NOT NULL
);
CREATE INDEX v2_agent_traces_event_idx ON v2_agent_traces (session_id, event_id);

CREATE TABLE v2_heartbeats (
    session_id            text NOT NULL REFERENCES sessions (session_id) ON DELETE CASCADE,
    device_id             text NOT NULL,
    sensor                text NOT NULL,
    body_position         text NOT NULL,
    device_kind           text NOT NULL,
    available             boolean NOT NULL,
    last_seen_at          timestamptz NOT NULL,
    active                boolean NOT NULL,
    quality_state         text NOT NULL,
    sampling_effective_hz double precision,
    PRIMARY KEY (session_id, device_id, sensor, body_position)
);
