/**
 * /incidents/{id} — timeline e evidências de um incidente da própria sessão (PRD §10, RF23).
 * Modo TESTE. Incidente de outra sessão é indistinguível de inexistente (404, RF25).
 * Textos em pt-BR (padrão) e EN pelo seletor de idioma.
 */
import { useEffect, useState } from "react";
import {
  getIncidentSummary,
  getTimeline,
  loadSession,
  type DemoSession,
  type Incident,
  type IncidentSummary,
  type TimelineEntry,
} from "../api";
import { useI18n } from "../i18n/useI18n";
import { IncidentSummaryCard } from "../ui/IncidentSummaryCard";
import { InputModeBadge } from "../ui/InputModeBadge";
import { SiteFooter } from "../ui/SiteFooter";
import { SiteHeader } from "../ui/SiteHeader";

export function IncidentPage({ incidentId }: { incidentId: string }) {
  const { t, lang } = useI18n();
  const fmt = (iso: string) => new Date(iso).toLocaleString(lang === "en" ? "en-US" : "pt-BR", { hour12: false });
  const [session] = useState<DemoSession | null>(() => loadSession());
  const [incident, setIncident] = useState<Incident | null>(null);
  const [timeline, setTimeline] = useState<TimelineEntry[] | null>(null);
  const [summary, setSummary] = useState<IncidentSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    getTimeline(session, incidentId)
      .then((r) => {
        if (cancelled) return;
        setIncident(r.incident);
        setTimeline(r.timeline);
        setError(null);
        // Resumo é acessório: falha vira "sem resumo", nunca derruba a timeline.
        getIncidentSummary(session, incidentId, lang)
          .then((s) => {
            if (!cancelled) setSummary(s);
          })
          .catch(() => {
            if (!cancelled) setSummary(null);
          });
      })
      .catch((e) => {
        if (!cancelled) setError(String((e as Error).message || e));
      });
    return () => {
      cancelled = true;
    };
  }, [session, incidentId, lang]);

  const coverageValue = (v: string) => (v === "UNKNOWN" ? t("care.coverage.UNKNOWN") : t(`care.coverage.${v}`));

  return (
    <>
      <a className="skip-link" href="#conteudo">{t("incident.skip")}</a>
      <SiteHeader />
      <main id="conteudo" tabIndex={-1} className="fg-page">
        <div role="status" aria-live="polite" className="fg-banner">
          {t("banner.test.short")}
        </div>
        <h1>
          {t("incident.title")} <code data-testid="incident-page-id">{incidentId}</code>
        </h1>
        <p>
          <a className="fg-back-link" href="/care">
            {t("incident.back_care")}
          </a>{" "}
          ·{" "}
          <a className="fg-back-link" href="/demo">
            {t("incident.back_demo")}
          </a>
        </p>

        {!session ? (
          <p data-testid="incident-no-session" className="fg-section-card">
            {t("incident.no_session")}
          </p>
        ) : error ? (
          <p data-testid="incident-error" role="alert" aria-live="assertive" className="fg-alert">
            <span aria-hidden="true">⚠</span> {t("incident.error", { error })}
          </p>
        ) : !incident || !timeline ? (
          <p>{t("incident.loading")}</p>
        ) : (
          <>
            <section
              data-testid="incident-page-summary"
              className="fg-section-card"
              style={{ borderColor: "var(--fg-alert-border)" }}
            >
              <h2 className="fg-card-title">
                <span aria-hidden="true">⚠</span> {t("incident.state")}{" "}
                <span data-testid="incident-page-status" data-status={incident.status}>
                  {t(`care.status.${incident.status}`)}
                </span>
              </h2>
              <div className="fg-summary-grid">
                <span>
                  {t("incident.created_updated_actor", {
                    created: fmt(incident.created_at),
                    updated: fmt(incident.updated_at),
                  })}
                  <code>{incident.actor_type}</code>
                </span>
                <span>
                  {t("incident.rule_policy_audit")}
                  <code>{incident.rule_version}</code>
                  {t("incident.policy")}
                  <code>{incident.policy_version}</code>
                  {t("incident.audit")}
                  {incident.audit_version}
                </span>
                <span>
                  {t("incident.reasons")}
                  <code>{incident.reasons.join(", ")}</code>
                </span>
                <span>
                  {t("incident.coverage_at")}
                  {Object.keys(incident.coverage_snapshot).length === 0
                    ? t("incident.no_sensors")
                    : Object.entries(incident.coverage_snapshot)
                        .map(([k, v]) => `${k}: ${coverageValue(v)}`)
                        .join(" · ")}
                </span>
                <span>
                  {t("incident.alert_delivery")}
                  <strong>{incident.delivery_status}</strong>
                  {incident.resolution_reason && (
                    <>
                      {t("incident.resolution_reason")}
                      <strong>{incident.resolution_reason}</strong>
                    </>
                  )}
                </span>
              </div>
            </section>

            {summary && <IncidentSummaryCard summary={summary} />}

            <section className="fg-section" aria-labelledby="timeline-title">
              <h2 id="timeline-title">{t("incident.timeline_title")}</h2>
              <ol data-testid="incident-page-timeline" className="fg-timeline">
                {timeline.map((e, i) => (
                  <li
                    key={i}
                    className={
                      e.type === "FUSION"
                        ? "fg-timeline-fusion"
                        : e.type === "TRANSITION" && e.to_status === "RESOLVED"
                          ? ""
                          : "fg-timeline-alert"
                    }
                  >
                    <span aria-hidden="true">
                      {e.type === "EVIDENCE" ? "▣ " : e.type === "FUSION" ? "◈ " : "➜ "}
                    </span>
                    <strong>{fmt(e.at)}</strong> · {e.actor_type} ·{" "}
                    {e.type === "EVIDENCE" && e.evidence ? (
                      <>
                        {t("incident.evidence")}<code>{String(e.evidence.kind)}</code> ({String(e.evidence.source)},{" "}
                        <InputModeBadge
                          mode={String(e.evidence.input_mode) as "LIVE" | "REPLAY" | "SYNTHETIC"}
                        />, {t("incident.source")}<code>{String(e.evidence.source_id)}</code>, {t("incident.detector")}{" "}
                        <code>{String(e.evidence.detector_version)}</code>, {t("incident.quality")}
                        <code>{String((e.evidence as { quality?: { state?: string } }).quality?.state ?? "")}</code>)
                        {e.evidence.ordering === "out_of_order" && (
                          <>
                            {" "}· <strong data-testid="evidence-out-of-order">{t("incident.out_of_order")}</strong>
                            {t("incident.delay", { delay: String(e.evidence.delay_s ?? "?") })}
                          </>
                        )}
                        <pre>{JSON.stringify(e.evidence.features, null, 2)}</pre>
                      </>
                    ) : e.type === "FUSION" ? (
                      <>
                        {t("incident.fusion")}<code>{e.rule_version}</code>) · {t("incident.reasons_inline")}
                        {e.reasons.join(", ")}
                      </>
                    ) : (
                      <>
                        {t("incident.transition")}{e.from_status ?? "∅"} → <strong>{e.to_status}</strong>{" "}
                        {t("incident.rule")}<code>{e.rule_version}</code>) · {t("incident.reasons_inline")}
                        {e.reasons.join(", ")}
                      </>
                    )}
                  </li>
                ))}
              </ol>
            </section>
          </>
        )}
        <SiteFooter />
      </main>
    </>
  );
}
