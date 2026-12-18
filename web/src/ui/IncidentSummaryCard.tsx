/**
 * Cartão de resumo do incidente (RF29/RF30). Sempre rotulado "Resumo determinístico
 * (não é IA)": nenhum provedor de LLM real está ligado; fatos vêm da timeline e trazem
 * referências internas de evidência (event_id).
 */
import type { IncidentSummary } from "../api";
import { useI18n } from "../i18n/useI18n";
import { isDeterministicFallback, summaryLabelKind } from "./summaryLabel";

export function IncidentSummaryCard({
  summary,
  testId = "incident-summary",
}: {
  summary: IncidentSummary;
  testId?: string;
}) {
  const { t } = useI18n();
  const labelKind = summaryLabelKind(summary);
  const label = labelKind === "AI" ? t("summary.ai_label") : t("summary.label");
  const fallback = isDeterministicFallback(summary);
  return (
    <section data-testid={testId} className="fg-section-card" aria-label={label}>
      <h3 className="fg-card-title" data-testid={`${testId}-label`}>
        {label}
      </h3>
      {labelKind === "AI" && summary.ai && (
        <div data-testid={`${testId}-ai`} className="fg-ai-note">
          <p className="fg-muted" style={{ fontSize: 12, margin: "0 0 6px" }}>{t("summary.ai_note")}</p>
          <ul style={{ margin: "0 0 8px", paddingLeft: 20 }}>
            {summary.ai.statements.map((st, i) => (
              <li key={i}>
                {st.text}{" "}
                <span className="fg-muted" style={{ fontSize: 12 }}>
                  {t("summary.refs")}{st.refs.map((r) => (
                    <code key={r} style={{ marginRight: 4 }}>{r}</code>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {fallback && (
        <p data-testid={`${testId}-fallback`} className="fg-fallback-note">
          {t("summary.fallback")}
        </p>
      )}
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
                  {t("summary.refs")}{f.refs.map((r) => (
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
