/**
 * v1.2 (rc16): status do aviso ao cuidador fora da tela.
 * Componente próprio, inserido com UMA linha no alerta ativo do Diário e no topo do
 * incidente. Status separado do ciclo do incidente: "enviado" nunca vira recebido nem
 * reconhecido. Só destinatários mascarados; nenhum segredo ou token.
 */
import { useEffect, useState } from "react";
import { getIncidentNotifications, loadSession, type NotificationDelivery } from "../api";
import { useI18n } from "../i18n/useI18n";

export function NotificationStatus({ incidentId }: { incidentId: string }) {
  const { t } = useI18n();
  const [items, setItems] = useState<NotificationDelivery[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const session = loadSession();
    if (!session) return;
    let cancelled = false;
    let timer: number | undefined;
    const load = () => {
      getIncidentNotifications(session, incidentId)
        .then((r) => {
          if (cancelled) return;
          setItems(r.notifications);
          setError(false);
          if (r.notifications.some((n) => n.status === "QUEUED")) {
            timer = window.setTimeout(load, 3000);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setItems(null);
            setError(true);
          }
        });
    };
    load();
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [incidentId]);

  if (error) return <p data-testid="notification-status" className="fg-muted" style={{ fontSize: 12 }}>{t("notify.title")} {t("notify.empty")}</p>;
  if (!items) return null;
  return (
    <p data-testid="notification-status" className="fg-muted" style={{ fontSize: 13, margin: "6px 0" }}>
      <strong>{t("notify.title")}</strong>{" "}
      {items.length === 0 ? (
        t("notify.empty")
      ) : (
        <>
          {items.map((n, i) => (
            <span key={`${n.channel}-${n.recipient_masked}`} data-testid="notification-item" data-channel={n.channel} data-status={n.status}>
              {i > 0 && " · "}
              {t(`notify.channel.${n.channel}`)} → {n.recipient_masked}: <strong>{t(`notify.${n.status.toLowerCase()}`)}</strong>
              {n.status === "FAILED" && n.reason ? ` (${n.reason})` : ""}
            </span>
          ))}
          {" "}
          <span data-testid="notification-note">{t("notify.note")}</span>
        </>
      )}
    </p>
  );
}
