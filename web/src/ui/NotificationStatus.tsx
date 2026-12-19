/**
 * v1.2 (rc16/rc20/rc21): status do aviso ao cuidador fora da tela.
 * Uma linha humana no alerta ativo ("Aviso por e-mail: enviado" / "não foi possível enviar
 * agora") e o motivo técnico (ex.: gaierror) só em Ver detalhes técnicos. Status separado do
 * ciclo do incidente: "enviado" nunca vira recebido nem reconhecido. Só destinatário mascarado.
 */
import { useEffect, useState } from "react";
import { getIncidentNotifications, loadSession, type NotificationDelivery } from "../api";
import { useI18n } from "../i18n/useI18n";
import { TechnicalDetails } from "./TechnicalDetails";

const CHANNEL_ORDER: NotificationDelivery["channel"][] = ["EMAIL_SMTP", "WHATSAPP_D360_SANDBOX", "WHATSAPP_META", "SIMULATED"];

function useIncidentNotifications(incidentId: string) {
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
  return { items, error };
}

/** Detalhes técnicos do aviso (canal/adaptador/destinatário mascarado/status/motivo). */
export function NotificationTechDetails({ incidentId }: { incidentId: string }) {
  const { t } = useI18n();
  const { items } = useIncidentNotifications(incidentId);
  if (!items || items.length === 0) return null;
  return (
    <TechnicalDetails testId="notification-tech">
      <ul>
        {items.map((n) => (
          <li key={`${n.channel}-${n.recipient_masked}`}>
            {n.channel} · {n.adapter} · {n.recipient_masked} · {n.status}
            {n.reason ? ` · ${n.reason}` : ""} · {t("notify.attempts", { n: n.attempts })}
          </li>
        ))}
      </ul>
    </TechnicalDetails>
  );
}

export function NotificationStatus({ incidentId, showTech = true }: { incidentId: string; showTech?: boolean }) {
  const { t } = useI18n();
  const { items, error } = useIncidentNotifications(incidentId);

  if (error) return <p data-testid="notification-status" className="fg-muted" style={{ fontSize: 12 }}>{t("notify.empty")}</p>;
  if (!items) return null;
  if (items.length === 0) {
    return <p data-testid="notification-status" className="fg-muted" style={{ fontSize: 13, margin: "6px 0" }}>{t("notify.empty")}</p>;
  }

  const groups = CHANNEL_ORDER.map((channel) => {
    const list = items.filter((n) => n.channel === channel);
    if (list.length === 0) return null;
    const status: NotificationDelivery["status"] = list.some((n) => n.status === "FAILED")
      ? "FAILED"
      : list.some((n) => n.status === "QUEUED")
        ? "QUEUED"
        : "SENT";
    return { channel, status, list };
  }).filter((g): g is NonNullable<typeof g> => g !== null);

  return (
    <div data-testid="notification-status" style={{ margin: "6px 0" }}>
      <p className="fg-muted" style={{ fontSize: 13, margin: 0 }} data-testid="notification-summary">
        {groups.map((g, i) => {
          const label = t(`notify.summary.${g.channel}`);
          const state =
            g.channel === "SIMULATED"
              ? t("notify.summary.simulated")
              : t(`notify.summary.${g.status.toLowerCase()}`);
          return (
            <span key={g.channel} data-testid="notification-item" data-channel={g.channel} data-status={g.status}>
              {i > 0 && " · "}
              {label}: <strong>{state}</strong>
            </span>
          );
        })}{" "}
        <span data-testid="notification-note">{t("notify.note")}</span>
      </p>
      {showTech && <NotificationTechDetails incidentId={incidentId} />}
    </div>
  );
}
