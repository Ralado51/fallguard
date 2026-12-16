-- 0001 — esquema inicial (PRD §8, §8.3, §8.4). Sessões efêmeras de demo, evidências
-- idempotentes, incidentes e timeline append-only.

CREATE TABLE sessions (
    session_id   text PRIMARY KEY,
    subject_ref  text NOT NULL UNIQUE,
    token_hash   text NOT NULL UNIQUE,          -- só o hash SHA-256; o token nunca é gravado
    created_at   timestamptz NOT NULL,
    expires_at   timestamptz NOT NULL
);
CREATE INDEX sessions_expires_at_idx ON sessions (expires_at);

CREATE TABLE evidence (
    session_id    text NOT NULL REFERENCES sessions (session_id) ON DELETE CASCADE,
    event_id      text NOT NULL,
    payload_hash  text NOT NULL,
    source        text NOT NULL,
    source_id     text NOT NULL,
    sequence      integer NOT NULL CHECK (sequence >= 0),
    received_at   timestamptz NOT NULL,
    record        jsonb NOT NULL,                -- EvidenceRecord (sem imagem: ver validação)
    incident_id   text,
    PRIMARY KEY (session_id, event_id),          -- idempotência (RF20)
    UNIQUE (session_id, source, source_id, sequence)
);

CREATE TABLE incidents (
    incident_id    text PRIMARY KEY,
    session_id     text NOT NULL REFERENCES sessions (session_id) ON DELETE CASCADE,
    status         text NOT NULL,
    audit_version  integer NOT NULL,
    created_at     timestamptz NOT NULL,
    updated_at     timestamptz NOT NULL,
    data           jsonb NOT NULL                -- Incident (PRD §8.4)
);
CREATE INDEX incidents_session_idx ON incidents (session_id, created_at DESC);

ALTER TABLE evidence
    ADD CONSTRAINT evidence_incident_fk FOREIGN KEY (incident_id) REFERENCES incidents (incident_id) ON DELETE CASCADE;

CREATE TABLE incident_timeline (
    entry_id     bigserial PRIMARY KEY,
    incident_id  text NOT NULL REFERENCES incidents (incident_id) ON DELETE CASCADE,
    at           timestamptz NOT NULL,
    entry        jsonb NOT NULL
);
CREATE INDEX incident_timeline_idx ON incident_timeline (incident_id, entry_id);

-- Timeline append-only (PRD §8.4): UPDATE é proibido no próprio banco.
-- DELETE só ocorre em cascata, na limpeza/encerramento da sessão de demo.
CREATE FUNCTION forbid_timeline_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'incident_timeline é append-only';
END $$;
CREATE TRIGGER incident_timeline_no_update BEFORE UPDATE ON incident_timeline
    FOR EACH ROW EXECUTE FUNCTION forbid_timeline_update();
