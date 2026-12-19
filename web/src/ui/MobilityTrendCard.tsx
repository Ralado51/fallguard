/**
 * rc23 (RF36, VITE_V12_UX=1): atividade e mobilidade para o cuidador (candidato/experimental).
 * Sem rótulo clínico; IDs, regras e JSON só em Ver detalhes técnicos.
 */
import type { V2MobilityTrends } from "../api";
import { useI18n } from "../i18n/useI18n";
import { humanDevice, humanDeviceName } from "../platform/human";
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
  const windows = trends?.windows ?? [];
  const latest = windows.at(-1);
  const hasSteps = typeof latest?.features.steps_candidate === "number" && (latest.features.steps_candidate ?? 0) >= 1;

  return (
    <section className="fg-section-card" data-testid={testId} aria-label={title ?? t("care.v2.mobility.title")}>
      <h3 className="fg-card-title">{title ?? t("care.v2.mobility.title")}</h3>
      <p className="fg-muted" data-testid="mobility-trends-note" style={{ fontSize: 12, margin: "0 0 8px" }}>
        {note ?? t("care.v2.mobility.note")}
      </p>
      {windows.length === 0 ? (
        <p className="fg-muted" data-testid="mobility-trends-empty">
          {t("care.v2.mobility.empty")}
        </p>
      ) : (
        <>
          <p data-testid="mobility-trends-activity" style={{ fontWeight: 600, margin: "4px 0" }}>
            {hasSteps ? t("platform.mobility.activity_walking") : t("platform.mobility.activity_no_steps")}
          </p>
          <p className="fg-muted" data-testid="mobility-trends-count" style={{ fontSize: 13 }}>
            {t("platform.mobility.windows_count", { n: windows.length })}
          </p>
          <ul data-testid="mobility-trends-list" style={{ margin: "8px 0 0", paddingLeft: 20 }}>
            {windows.map((w) => (
              <li key={w.event_id} data-testid="mobility-trends-window" style={{ marginBottom: 6 }}>
                <strong>{fmt(w.observed_at ?? w.received_at)}</strong> ·{" "}
                <span data-testid="mobility-trends-mode">
                  <InputModeBadge mode={w.input_mode} />
                </span>{" "}
                · {t("platform.source.label")} {humanDeviceName(w.device_kind, w.device_id, t)} ·{" "}
                {t("platform.mobility.activity")}: {typeof w.features.steps_candidate === "number" && w.features.steps_candidate > 0 ? t("platform.mobility.walking") : t("platform.mobility.no_steps")}
                {typeof w.features.steps_candidate === "number" && (
                  <> · {t("care.v2.mobility.steps")}: <span>{w.features.steps_candidate}</span></>
                )}
                {typeof w.features.cadence_spm === "number" && (
                  <> · {t("care.v2.mobility.cadence")}: <span>{formatSpm(w.features.cadence_spm)}</span></>
                )}
                {typeof w.features.regularity_band === "string" && w.features.regularity_band && (
                  <> · {t("care.v2.mobility.regularity")}: <span>{w.features.regularity_band}</span></>
                )}
                {typeof w.features.window_s === "number" && (
                  <> · {t("care.v2.mobility.window")}: <span>{formatSeconds(w.features.window_s)}</span></>
                )}
              </li>
            ))}
          </ul>
          <div data-testid="mobility-trends-trend" style={{ marginTop: 8 }}>
            <strong>{t("care.v2.mobility.trend.title")}</strong>
            {!trends?.trend ? (
              <p className="fg-muted" data-testid="mobility-trends-trend-none" style={{ margin: "4px 0 0" }}>
                {t("care.v2.mobility.trend.none")}
              </p>
            ) : (
              <p style={{ margin: "4px 0 0" }} className={trendClass(dir)}>
                <span aria-hidden="true">{dirIcon}</span> {t("care.v2.mobility.trend.direction")}:{" "}
                <strong data-testid="mobility-trends-direction">{dir ? t(`care.v2.mobility.direction.${dir}`) : "—"}</strong>{" "}
                · {t("care.v2.mobility.trend.baseline")}: <span data-testid="mobility-trends-baseline">{formatSpm(trends.trend.baseline_value)}</span>{" "}
                · {t("care.v2.mobility.trend.current")}: <span data-testid="mobility-trends-current">{formatSpm(trends.trend.current_value)}</span>{" "}
                · {t("care.v2.mobility.trend.delta")}: <span data-testid="mobility-trends-delta">{formatTrendDelta(trends.trend)}</span>
                {trends.baseline && (
                  <> · {t("care.v2.mobility.trend.windows")}: <span>{trends.baseline.windows}</span></>
                )}
              </p>
            )}
          </div>
        </>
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
                  {t(`platform.mobility.kind.${ev.kind}`)} · {humanDevice(ev.device_kind, t)} ·{" "}
                  <InputModeBadge mode={ev.input_mode as "LIVE" | "REPLAY" | "SYNTHETIC"} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {trends && (
        <TechnicalDetails testId={`${testId}-tech`}>
          <p className="fg-muted" style={{ fontSize: 11, margin: "6px 0 0" }} data-testid={`${testId}-rule`}>
            {t("care.v2.mobility.rule")} <code>{trends.rule_version}</code>
          </p>
          <ul style={{ margin: 0, paddingLeft: 20 }}>
            {windows.map((w) => (
              <li key={w.event_id}>
                <code>{w.event_id}</code> · <code>GAIT_WINDOW_SUMMARY</code> · {w.device_id} ({w.body_position})
              </li>
            ))}
          </ul>
          <pre style={{ fontSize: 11, overflowX: "auto" }}>{JSON.stringify({ baseline: trends.baseline, trend: trends.trend }, null, 2)}</pre>
        </TechnicalDetails>
      )}
    </section>
  );
}
