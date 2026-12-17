/** v1.2 (VITE_V12_UX): cobertura adaptativa por dispositivo + sensor + posição. */
import type { V2Coverage } from "../api";
import { useI18n } from "../i18n/useI18n";

export function DeviceCoverageCard({ coverage }: { coverage: V2Coverage | null }) {
  const { t } = useI18n();
  return (
    <section className="fg-section-card" data-testid="device-coverage" aria-label={t("care.v2.coverage.title")}>
      <h3 className="fg-card-title">{t("care.v2.coverage.title")}</h3>
      {!coverage ? (
        <p className="fg-muted" data-testid="device-coverage-empty">{t("care.v2.coverage.empty")}</p>
      ) : (
        <>
          <p style={{ margin: "0 0 8px" }}>
            {t("care.v2.coverage.aggregate")}: <strong data-testid="device-coverage-aggregate">{coverage.aggregate}</strong>{" "}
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
                  <span data-testid={`device-coverage-state-${c.sensor}`}>{c.state}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
