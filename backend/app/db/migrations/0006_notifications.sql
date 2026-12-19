-- 0006 — v1.2: avisos ao cuidador fora da tela (rc16).
-- Status do aviso é SEPARADO do ciclo do incidente (nunca vira "recebido" nem "reconhecido").
-- Idempotência: um aviso por incidente por canal por destinatário (hash; o destinatário bruto
-- não é gravado nem devolvido pela API — só a versão mascarada).
CREATE TABLE notification_deliveries (
    delivery_id      bigserial PRIMARY KEY,
    session_id       text NOT NULL REFERENCES sessions (session_id) ON DELETE CASCADE,
    incident_id      text NOT NULL REFERENCES incidents (incident_id) ON DELETE CASCADE,
    channel          text NOT NULL CHECK (channel IN ('SIMULATED', 'EMAIL_SMTP', 'WHATSAPP_META')),
    adapter_label    text NOT NULL,
    recipient_hash   text NOT NULL,
    recipient_masked text NOT NULL,
    status           text NOT NULL CHECK (status IN ('QUEUED', 'SENT', 'FAILED')),
    reason           text,
    attempts         integer NOT NULL DEFAULT 0,
    created_at       timestamptz NOT NULL,
    updated_at       timestamptz NOT NULL,
    UNIQUE (incident_id, channel, recipient_hash)
);
CREATE INDEX notification_deliveries_session_idx ON notification_deliveries (session_id, incident_id);
CREATE INDEX notification_deliveries_status_idx ON notification_deliveries (status);
