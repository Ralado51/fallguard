/** v1.2 (VITE_V12_UX): cobertura adaptativa por dispositivo + sensor + posição. */
import type { V2Coverage } from "../api";
import { useI18n } from "../i18n/useI18n";

export function DeviceCoverageCard({ coverage }: { coverage: V2Coverage | null }) {
  const { t, lang } = useI18n();
  const fmt = (iso: string) => new Date(iso).toLocaleString(lang === "en" ? "en-US" : "pt-BR", { hour12: false });
  const lastHeartbeat = (evaluatedAt: string, ageS: number | null | undefined): string | null => {
    if (ageS === null || ageS === undefined || !Number.isFinite(ageS)) return null;
    return new Date(new Date(evaluatedAt).getTime() - ageS * 1000).toISOString();
  };
  return (
    <section className="fg-section-card" data-testid="device-coverage" aria-label={t("care.v2.coverage.title")}>
      <h3 className="fg-card-title">{t("care.v2.coverage.title")}</h3>
      {!coverage ? (
        <p className="fg-muted" data-testid="device-coverage-empty">{t("care.v2.coverage.empty")}</p>
      ) : (
        <>
          <p style={{ margin: "0 0 8px" }}>
            {t("care.v2.coverage.aggregate")}:{" "}
            <strong data-testid="device-coverage-aggregate" data-aggregate={coverage.aggregate}>
              {t(`care.v2.aggregate.${coverage.aggregate}`)}
            </strong>{" "}
            <span className="fg-muted" style={{ fontSize: 12 }}>
              {t("care.v2.coverage.rule")} <code>{coverage.rule_version}</code>
            </span>
          </p>
          {coverage.coverage.length === 0 ? (
            <p className="fg-muted">{t("care.v2.coverage.empty")}</p>
          ) : (
            <ul data-testid="device-coverage-list" style={{ margin: 0, paddingLeft: 20 }}>
              {coverage.coverage.map((c) => (
                <li key={`${c.device_id}|${c.sensor}|${c.body_position}`} data-testid="device-coverage-item">
                  <code>{c.device_id}</code> · {c.device_kind} · <strong>{c.sensor}</strong> · {c.body_position} ·{" "}
                  <span data-testid={`device-coverage-state-${c.sensor}`} data-state={c.state}>
                    {t(`care.v2.state.${c.state}`)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <div data-testid="last-heartbeat" style={{ marginTop: 10, fontSize: 12 }}>
        <strong>{t("care.v2.coverage.last_heartbeat_title")}:</strong>
        {!coverage || coverage.coverage.length === 0 ? (
          <p className="fg-muted" style={{ margin: "4px 0 0" }} data-testid="last-heartbeat-empty">
            {t("care.v2.coverage.no_heartbeat")}
          </p>
        ) : (
          <ul style={{ margin: "4px 0 0", paddingLeft: 20 }}>
            {coverage.coverage.map((c) => {
              const hb = lastHeartbeat(coverage.evaluated_at, c.age_s);
              return (
                <li key={`hb|${c.device_id}|${c.sensor}|${c.body_position}`} data-testid="last-heartbeat-item">
                  <code>{c.device_id}</code> · {c.sensor} ·{" "}
                  {hb ? t("care.v2.coverage.last_heartbeat", { time: fmt(hb) }) : t("care.v2.coverage.no_heartbeat")}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
