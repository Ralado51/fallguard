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
import { NotificationStatus } from "../ui/NotificationStatus";
import { fusionSources, incidentSensors, v2DeviceLabel } from "../ui/incidentTimeline";
import { PlatformFooter } from "./PlatformFooter";
import { PlatformHeader } from "./PlatformHeader";
import "./platform.css";
import { alertTitleKey } from "./diary";
import { TechnicalDetails } from "../ui/TechnicalDetails";

export function PlatformIncidentPage({ incidentId }: { incidentId: string }) {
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
  const plainStep = (e: TimelineEntry, i: number): string => {
    if (e.type === "V2_EVIDENCE" && e.v2_evidence) {
      const v = e.v2_evidence;
      return t("plain.v2_evidence", { source: v2DeviceLabel(v, t), kind: v.kind });
    }
    if (e.type === "EVIDENCE" && e.evidence) {
      const src = String(e.evidence.source);
      const srcKey = src === "VISION" ? "camera" : src === "IMU" ? "motion" : "other";
      return t("plain.evidence", { source: t(`plain.evidence.${srcKey}`) });
    }
    if (e.type === "FUSION") return t("plain.fusion_combined", { sources: fusionSources(timeline ?? [], i, t) });
    const to = e.to_status ?? "";
    const key = ["CANDIDATE", "CHECK_IN", "ALERT_PENDING", "ALERT_SENT", "RECEIVED", "ACKNOWLEDGED", "RESOLVED"].includes(to)
      ? `plain.${to.toLowerCase()}`
      : "plain.other";
    return key === "plain.other" ? t(key, { status: t(`care.status.${to}`) }) : t(key);
  };
  const heroKey = incident && ["RESOLVED", "ACKNOWLEDGED", "RECEIVED", "ALERT_SENT", "CHECK_IN", "CANDIDATE", "ALERT_PENDING"].includes(incident.status)
    ? `incident.hero.${incident.status}`
    : "incident.hero.other";
  const heroKind = incident?.status === "RESOLVED" ? "ok" : incident?.status === "ACKNOWLEDGED" || incident?.status === "RECEIVED" ? "warn" : "alert";

  const reached = (status: string) => {
    const order = ["RECEIVED", "ACKNOWLEDGED", "RESOLVED"];
    const seen = new Set((timeline ?? []).map((e) => e.to_status).filter(Boolean) as string[]);
    if (incident) seen.add(incident.status);
    return seen.has(status) || order.indexOf(incident?.status ?? "") > order.indexOf(status);
  };
  return (
    <div className="fg-app min-h-screen bg-paper text-ink">
      <a className="skip-link" href="#conteudo">{t("skip")}</a>
      <PlatformHeader session={session} v2Coverage={null} />
      <main id="conteudo" tabIndex={-1} className="fg-page" style={{ maxWidth: 1180 }}>
        <div role="status" aria-live="polite" className="fg-banner">
          {t("banner.test.short")}
        </div>
        <h1>
          {t("incident.title")} <code data-testid="incident-page-id">{incidentId}</code>
        </h1>
        {incident && (
          <p className={`fg-state-hero ${heroKind}`} data-testid="incident-state-sentence" role="status" aria-live="polite">
            <span aria-hidden="true">{heroKind === "ok" ? "●" : heroKind === "warn" ? "◐" : "⛔"}</span>
            <span>{t(heroKey)}</span>
          </p>
        )}

        <NotificationStatus incidentId={incidentId} />

        {incident && (
          <section className="mt-4" aria-label={t("platform.incident.cycle")} data-testid="incident-cycle">
            <h2 className="text-[16px] font-semibold text-ink">{t("platform.incident.cycle")}</h2>
            <ol className="mt-2 flex flex-wrap items-center gap-2">
              {(["RECEIVED", "ACKNOWLEDGED", "RESOLVED"] as const).map((st, i) => {
                const on = reached(st);
                const label = st === "RECEIVED" ? t("platform.incident.received") : st === "ACKNOWLEDGED" ? t("platform.incident.acknowledged") : t("platform.incident.resolved");
                return (
                  <li key={st} className="flex items-center gap-2">
                    <span data-testid={`cycle-${st.toLowerCase()}`} data-reached={on ? "true" : "false"} className={`rounded-full px-3 py-1.5 text-[14px] font-semibold ${on ? "bg-resolved-soft text-resolved" : "border border-rule bg-white text-ink-muted"}`}>
                      {on ? "● " : "○ "}{label}
                    </span>
                    {i < 2 && <span aria-hidden="true" className="text-ink-muted">→</span>}
                  </li>
                );
              })}
            </ol>
          </section>
        )}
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
          <section data-testid="incident-no-session" className="fg-section-card" role="status" aria-live="polite">
            <h2 className="fg-card-title">{t("incident.no_session.title")}</h2>
            <p data-testid="incident-no-session-message" style={{ fontWeight: 600 }}>{t("incident.no_session")}</p>
            <p className="fg-muted">{t("incident.no_session.hint")}</p>
            <p className="fg-demo-actions">
              <a className="fg-btn fg-btn-primary" href="/care">{t("incident.no_session.care")}</a>
              <a className="fg-btn fg-btn-secondary" href="/demo">{t("incident.no_session.demo")}</a>
            </p>
          </section>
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
                  {incident.status === "RESOLVED" ? t("care.status.RESOLVED") : t(alertTitleKey(incident))}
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
                <span data-testid="incident-sensors">
                  {incidentSensors(timeline ?? [], t).length > 0
                    ? t("incident.sensors_line", { sensors: incidentSensors(timeline ?? [], t).join("; ") })
                    : t("incident.sensors_none")}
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
              <div data-testid="incident-page-timeline">
                <h3 className="fg-card-title">{t("plain.timeline.title")}</h3>
                <ol className="fg-plain-list">
                  {timeline.map((e, i) => (
                    <li key={`plain-${i}`} data-type={e.type}>{plainStep(e, i)}</li>
                  ))}
                </ol>
                <TechnicalDetails testId="incident-timeline-tech">
              <ol className="fg-timeline">
                {timeline.map((e, i) => (
                  <li
                    key={i}
                    data-type={e.type}
                    className={
                      e.type === "FUSION"
                        ? "fg-timeline-fusion"
                        : e.type === "TRANSITION" && e.to_status === "RESOLVED"
                          ? ""
                          : "fg-timeline-alert"
                    }
                  >
                    <span aria-hidden="true">
                      {e.type === "EVIDENCE" || e.type === "V2_EVIDENCE" ? "▣ " : e.type === "FUSION" ? "◈ " : "➜ "}
                    </span>
                    <strong>{fmt(e.at)}</strong> · {e.actor_type} ·{" "}
                    {e.type === "V2_EVIDENCE" && e.v2_evidence ? (
                      <>
                        {t("incident.v2_evidence")}<code>{e.v2_evidence.kind}</code> ({v2DeviceLabel(e.v2_evidence, t)},{" "}
                        <InputModeBadge mode={e.v2_evidence.input_mode} />, {t("incident.source")}
                        <code>{e.v2_evidence.source}</code> · <code>{e.v2_evidence.source_id}</code>,{" "}
                        {t("incident.device")}<code>{e.v2_evidence.device_kind}</code> ·{" "}
                        <code>{e.v2_evidence.device_id}</code>, {t("incident.quality")}
                        <code>{e.v2_evidence.quality_state}</code>)
                      </>
                    ) : e.type === "EVIDENCE" && e.evidence ? (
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
                        {t("incident.fusion_combined", { sources: fusionSources(timeline, i, t) })} ·{" "}
                        <code>{e.rule_version}</code> · {t("incident.reasons_inline")}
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
                </TechnicalDetails>
              </div>
            </section>
          </>
        )}
        <PlatformFooter />
      </main>
    </div>
  );
}
