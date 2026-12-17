/**
 * Cartão de resumo do incidente (RF29/RF30). Sempre rotulado "Resumo determinístico
 * (não é IA)": nenhum provedor de LLM real está ligado; fatos vêm da timeline e trazem
 * referências internas de evidência (event_id).
 */
import type { IncidentSummary } from "../api";
import { useI18n } from "../i18n/useI18n";

export function IncidentSummaryCard({
  summary,
  testId = "incident-summary",
}: {
  summary: IncidentSummary;
  testId?: string;
}) {
  const { t } = useI18n();
  const label = t("summary.label");
  return (
    <section data-testid={testId} className="fg-section-card" aria-label={label}>
      <h3 className="fg-card-title" data-testid={`${testId}-label`}>
        {label}
      </h3>
      {summary.kind === "OMITTED" ? (
        <p data-testid={`${testId}-omitted`} className="fg-muted">
          {t("summary.omitted")}
        </p>
      ) : (
        <>
          <ul data-testid={`${testId}-facts`} style={{ margin: "0 0 8px", paddingLeft: 20 }}>
            {summary.facts.map((f, i) => (
              <li key={i} style={{ marginBottom: 6 }}>
                {f.text}{" "}
                <span className="fg-muted" style={{ fontSize: 12 }}>
                  refs: {f.refs.map((r) => (
                    <code key={r} style={{ marginRight: 4 }}>
                      {r}
                    </code>
                  ))}
                </span>
              </li>
            ))}
          </ul>
          <div data-testid={`${testId}-limits`} className="fg-muted" style={{ fontSize: 12 }}>
            <strong>{t("summary.limits")}</strong>
            <ul style={{ margin: "4px 0 0", paddingLeft: 20 }}>
              {summary.limits.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          </div>
        </>
      )}
    </section>
  );
}
