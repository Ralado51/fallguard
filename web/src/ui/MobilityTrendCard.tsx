/**
 * v1.2 (RF36, VITE_V12_UX=1): tendências mínimas de mobilidade no /care.
 * Candidato/experimental; sem rótulo clínico; sem gráfico; só valores devolvidos pela API.
 */
import type { V2MobilityTrends } from "../api";
import { useI18n } from "../i18n/useI18n";
import { InputModeBadge } from "./InputModeBadge";
import { TechnicalDetails } from "./TechnicalDetails";
import { formatSeconds, formatSpm, formatTrendDelta, trendClass, trendDirection } from "./mobilityTrend";

export interface MobilityCardEvent {
  event_id: string;
  kind: string;
  device_id: string;
  device_kind: string;
  body_position: string;
  input_mode: string;
}

export function MobilityTrendCard({
  trends,
  title,
  note,
  events,
  testId = "mobility-trends",
}: {
  trends: V2MobilityTrends | null;
  title?: string;
  note?: string;
  events?: MobilityCardEvent[];
  testId?: string;
}) {
  const { t, lang } = useI18n();
  const fmt = (iso: string | null) =>
    iso ? new Date(iso).toLocaleString(lang === "en" ? "en-US" : "pt-BR", { hour12: false }) : "—";
  const dir = trendDirection(trends?.trend ?? null);
  const dirIcon = dir === "UP" ? "▲" : dir === "DOWN" ? "▼" : "●";

  return (
    <section className="fg-section-card" data-testid={testId} aria-label={title ?? t("care.v2.mobility.title")}>
      <h3 className="fg-card-title">{title ?? t("care.v2.mobility.title")}</h3>
      <p className="fg-muted" data-testid="mobility-trends-note" style={{ fontSize: 12, margin: "0 0 8px" }}>
        {note ?? t("care.v2.mobility.note")}
      </p>
      {!trends ? (
        <p className="fg-muted" data-testid="mobility-trends-empty">
          {t("care.v2.mobility.empty")}
        </p>
      ) : trends.windows.length === 0 ? (
        <p className="fg-muted" data-testid="mobility-trends-empty">
          {t("care.v2.mobility.empty")}
        </p>
      ) : (
        <>
          <h4 style={{ margin: "8px 0 4px", fontSize: 14 }}>
            {t("care.v2.mobility.windows", { limit: String(trends.window_limit) })}
          </h4>
          <ul data-testid="mobility-trends-list" style={{ margin: 0, paddingLeft: 20 }}>
            {trends.windows.map((w) => (
              <li key={w.event_id} data-testid="mobility-trends-window">
                <strong>{fmt(w.observed_at ?? w.received_at)}</strong> ·{" "}
                <span data-testid="mobility-trends-mode">
                  <InputModeBadge mode={w.input_mode} />
                </span>{" "}
                · <code>{w.device_id}</code> ({w.body_position}) · {t("care.v2.mobility.steps")}:{" "}
                <span>{w.features.steps_candidate ?? "—"}</span> · {t("care.v2.mobility.cadence")}:{" "}
                <span>{formatSpm(w.features.cadence_spm)}</span> · {t("care.v2.mobility.regularity")}:{" "}
                <span>{w.features.regularity_band ?? "—"}</span> · {t("care.v2.mobility.oscillation")}:{" "}
                <span>
                  {typeof w.features.oscillation_index === "number" ? w.features.oscillation_index.toFixed(3) : "—"}
                </span>{" "}
                · {t("care.v2.mobility.window")}: <span>{formatSeconds(w.features.window_s)}</span> ·{" "}
                <code>GAIT_WINDOW_SUMMARY</code>
              </li>
            ))}
          </ul>
          <div data-testid="mobility-trends-trend" style={{ marginTop: 8 }}>
            <strong>{t("care.v2.mobility.trend.title")}</strong>
            {!trends.trend ? (
              <p className="fg-muted" data-testid="mobility-trends-trend-none" style={{ margin: "4px 0 0" }}>
                {t("care.v2.mobility.trend.none")}
              </p>
            ) : (
              <p style={{ margin: "4px 0 0" }} className={trendClass(dir)}>
                <span aria-hidden="true">{dirIcon}</span> {t("care.v2.mobility.trend.direction")}:{" "}
                <strong data-testid="mobility-trends-direction">
                  {dir ? t(`care.v2.mobility.direction.${dir}`) : "—"}
                </strong>{" "}
                · {t("care.v2.mobility.trend.baseline")}:{" "}
                <span data-testid="mobility-trends-baseline">{formatSpm(trends.trend.baseline_value)}</span> ·{" "}
                {t("care.v2.mobility.trend.current")}:{" "}
                <span data-testid="mobility-trends-current">{formatSpm(trends.trend.current_value)}</span> ·{" "}
                {t("care.v2.mobility.trend.delta")}:{" "}
                <span data-testid="mobility-trends-delta">{formatTrendDelta(trends.trend)}</span>
                {trends.baseline && (
                  <>
                    {" "}
                    · {t("care.v2.mobility.trend.windows")}: <span>{trends.baseline.windows}</span>
                  </>
                )}
              </p>
            )}
          </div>
        </>
      )}
      {trends && (
        <TechnicalDetails testId={`${testId}-tech`}>
          <p className="fg-muted" style={{ fontSize: 11, margin: "6px 0 0" }} data-testid={`${testId}-rule`}>
            {t("care.v2.mobility.rule")} <code>{trends.rule_version}</code>
          </p>
        </TechnicalDetails>
      )}
      {events !== undefined && (
        <div data-testid={`${testId}-events`} style={{ marginTop: 10 }}>
          <h4 style={{ margin: "8px 0 4px", fontSize: 14 }}>{t("platform.mobility.events_title")}</h4>
          {events.length === 0 ? (
            <p className="fg-muted" data-testid={`${testId}-events-empty`} style={{ margin: 0 }}>
              {t("platform.mobility.no_events")}
            </p>
          ) : (
            <ul style={{ margin: 0, paddingLeft: 20 }}>
              {events.map((ev) => (
                <li key={ev.event_id} data-testid={`${testId}-event`} data-kind={ev.kind}>
                  <code>{ev.kind}</code> ·{" "}
                  {t(`platform.mobility.kind.${ev.kind}`)} · <code>{ev.device_id}</code> ({ev.device_kind},{" "}
                  {ev.body_position}) ·{" "}
                  <InputModeBadge mode={ev.input_mode as "LIVE" | "REPLAY" | "SYNTHETIC"} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
