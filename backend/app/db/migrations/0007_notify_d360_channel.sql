-- 0007 — v1.2 rc25: novo canal WHATSAPP_D360_SANDBOX na fila de avisos.
ALTER TABLE notification_deliveries DROP CONSTRAINT notification_deliveries_channel_check;
ALTER TABLE notification_deliveries ADD CONSTRAINT notification_deliveries_channel_check
    CHECK (channel IN ('SIMULATED', 'EMAIL_SMTP', 'WHATSAPP_META', 'WHATSAPP_D360_SANDBOX'));
