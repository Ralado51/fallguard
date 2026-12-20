/** rc24: /incidents/{id} no estilo do Diário (humano à vista; técnico só em Ver detalhes técnicos). */
import { useCallback, useEffect, useState } from "react";
import {
  acknowledgeIncident,
  getIncidentSummary,
  getTimeline,
  loadSession,
  resolveIncident,
  sendCheckIn,
  type DemoSession,
  type Incident,
  type IncidentSummary,
  type TimelineEntry,
} from "../api";
import { useI18n } from "../i18n/useI18n";
import { IncidentSummaryCard } from "../ui/IncidentSummaryCard";
import { InputModeBadge } from "../ui/InputModeBadge";
import { NotificationStatus, NotificationTechDetails } from "../ui/NotificationStatus";
import { fusionSources, incidentSensors, v2DeviceLabel } from "../ui/incidentTimeline";
import { TechnicalDetails } from "../ui/TechnicalDetails";
import { incidentSourceKey, isHelpIncident } from "./analytics";
import { IncidentAgentsCard } from "./IncidentAgentsCard";
import { PlatformFooter } from "./PlatformFooter";
import { PlatformHeader } from "./PlatformHeader";
import "./platform.css";

export function PlatformIncidentPage({ incidentId }: { incidentId: string }) {
  const { t, lang } = useI18n();
  const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString(lang === "en" ? "en-US" : "pt-BR", { hour: "2-digit", minute: "2-digit", hour12: false });
  const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(lang === "en" ? "en-US" : "pt-BR");
  const fmt = (iso: string) => new Date(iso).toLocaleString(lang === "en" ? "en-US" : "pt-BR", { hour12: false });
  const [session] = useState<DemoSession | null>(() => loadSession());
  const [incident, setIncident] = useState<Incident | null>(null);
  const [timeline, setTimeline] = useState<TimelineEntry[] | null>(null);
  const [summary, setSummary] = useState<IncidentSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [resolveOpen, setResolveOpen] = useState(false);
  const [resolveReason, setResolveReason] = useState("");

  const load = useCallback(async () => {
    if (!session) return;
    const r = await getTimeline(session, incidentId);
    setIncident(r.incident);
    setTimeline(r.timeline);
    setError(null);
    getIncidentSummary(session, incidentId, lang)
      .then((s) => setSummary(s))
      .catch(() => setSummary(null));
  }, [session, incidentId, lang]);

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    load().catch((e) => {
      if (!cancelled) setError(String((e as Error).message || e));
    });
    return () => {
      cancelled = true;
    };
  }, [session, load]);

  const humanError = (e: unknown) => {
    const raw = String((e as Error)?.message ?? e);
    if (/transição inválida/i.test(raw)) return t("care.error.transition");
    return raw;
  };
  const act = async (fn: () => Promise<Incident>) => {
    if (pending) return;
    setPending(true);
    setActionError(null);
    try {
      await fn();
      await load();
    } catch (e) {
      setActionError(humanError(e));
    } finally {
      setPending(false);
    }
  };

  const coverageValue = (v: string) => (v === "UNKNOWN" ? t("care.coverage.UNKNOWN") : t(`care.coverage.${v}`));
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

  const title = incident ? t(isHelpIncident(incident) ? "incident.human.help" : "incident.human.fall") : t("incident.title");
  const firstV2 = (timeline ?? []).find((e) => e.type === "V2_EVIDENCE" && e.v2_evidence)?.v2_evidence;
  const sourceHuman = firstV2 ? v2DeviceLabel(firstV2, t) : incident ? t(`platform.source.${incidentSourceKey(incident)}`) : "—";

  const humanLine = (e: TimelineEntry, i: number) => {
    if (e.type === "V2_EVIDENCE" && e.v2_evidence) {
      const v = e.v2_evidence;
      return (
        <>
          {t("incident.human.evidence", { source: v2DeviceLabel(v, t) })} <InputModeBadge mode={v.input_mode} />
        </>
      );
    }
    if (e.type === "EVIDENCE" && e.evidence) {
      const src = String(e.evidence.source);
      const label = src === "VISION" ? t("platform.source.camera") : src === "IMU" ? t("platform.source.motion") : t("platform.source.sensor");
      return (
        <>
          {t("incident.human.evidence", { source: label })}{" "}
          <InputModeBadge mode={String(e.evidence.input_mode) as "LIVE" | "REPLAY" | "SYNTHETIC"} />
        </>
      );
    }
    if (e.type === "FUSION") return t("incident.human.fusion", { sources: fusionSources(timeline ?? [], i, t) });
    const to = e.to_status ?? "";
    if (to === "RECEIVED") return t("incident.human.received");
    if (to === "ACKNOWLEDGED") return t("incident.human.acknowledged");
    if (to === "RESOLVED") {
      if (e.actor_type === "CAREGIVER") return t("incident.human.resolved_caregiver");
      if (e.actor_type === "USER") return t("incident.human.resolved_user");
      return t("incident.human.resolved");
    }
    if (to === "CANDIDATE") return t("incident.human.candidate");
    if (to === "CHECK_IN") return t("incident.human.check_in");
    if (to === "ALERT_PENDING") return t("incident.human.alert_pending");
    if (to === "ALERT_SENT") return t("incident.human.alert_sent");
    return t("incident.human.other", { status: t(`care.status.${to}`) });
  };

  return (
    <div className="fg-app min-h-screen bg-white text-ink">
      <a className="skip-link" href="#conteudo">{t("skip")}</a>
      <PlatformHeader session={session} v2Coverage={null} />
      <main id="conteudo" tabIndex={-1} className="mx-auto flex max-w-[1440px] flex-col gap-6 px-4 pt-6 pb-14 md:gap-7 md:px-16 md:pt-8">
        <p>
          <a className="fg-back-link" href="/care">{t("incident.back_care")}</a> · <a className="fg-back-link" href="/insights">{t("platform.tab.insights")}</a>
        </p>
        {!session ? (
          <section data-testid="incident-no-session" className="fg-section-card" role="status" aria-live="polite">
            <h2 className="fg-card-title">{t("incident.no_session.title")}</h2>
            <p data-testid="incident-no-session-message" style={{ fontWeight: 600 }}>{t("incident.no_session")}</p>
            <p className="fg-muted">{t("incident.no_session.hint")}</p>
            <p className="fg-demo-actions">
              <a className="fg-btn fg-btn-primary" href="/care">{t("incident.no_session.care")}</a>
            </p>
          </section>
        ) : error ? (
          <p data-testid="incident-error" role="alert" aria-live="assertive" className="fg-alert">⚠ {t("incident.error", { error })}</p>
        ) : !incident || !timeline ? (
          <p>{t("incident.loading")}</p>
        ) : (
          <>
            <div className="flex flex-col gap-1.5">
              <h1 style={{ fontSize: "clamp(28px, 3vw, 32px)", lineHeight: 1.15, fontWeight: 600, letterSpacing: "-0.025em" }} data-testid="incident-human-title">{title}</h1>
              <p className="fg-muted" data-testid="incident-human-meta">
                <strong>{fmtTime(incident.created_at)}</strong> · {fmtDate(incident.created_at)} · {t("platform.source.label")} {sourceHuman}
              </p>
              <p className={`fg-state-hero ${heroKind}`} data-testid="incident-state-sentence" role="status" aria-live="polite">
                <span aria-hidden="true">{heroKind === "ok" ? "●" : heroKind === "warn" ? "◐" : "⛔"}</span>
                <span>{t(heroKey)}</span>
              </p>
            </div>

            <section aria-label={t("platform.incident.cycle")} data-testid="incident-cycle">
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

            <section className="rounded-2xl border border-rule bg-white p-4" aria-label={t("incident.actions")}>
              <NotificationStatus incidentId={incidentId} showTech={false} />
              {actionError && <p data-testid="incident-action-error" role="alert" className="fg-alert">⚠ {t("care.error.action", { error: actionError })}</p>}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {incident.status === "CHECK_IN" && (
                  <>
                    <button type="button" className="fg-btn fg-btn-secondary" data-testid="checkin-ok" disabled={pending} onClick={() => void act(() => sendCheckIn(session, incidentId, "ok"))}>{t("care.checkin.ok")}</button>
                    <button type="button" className="fg-btn fg-btn-primary" data-testid="checkin-help" disabled={pending} onClick={() => void act(() => sendCheckIn(session, incidentId, "need_help"))}>{t("care.checkin.help")}</button>
                  </>
                )}
                {incident.status === "RECEIVED" && (
                  <button type="button" className="fg-btn fg-btn-primary" data-testid="ack-button" disabled={pending} onClick={() => void act(() => acknowledgeIncident(session, incidentId))}>{t("platform.ack")}</button>
                )}
                {incident.status !== "RESOLVED" && (
                  <button type="button" className="fg-btn fg-btn-secondary" data-testid="resolve-button" aria-expanded={resolveOpen} disabled={pending} onClick={() => setResolveOpen((v) => !v)}>{t("platform.resolve.open")}</button>
                )}
              </div>
              {resolveOpen && incident.status !== "RESOLVED" && (
                <div className="mt-3 flex flex-col gap-1.5" data-testid="resolve-form">
                  <label htmlFor="incident-resolve-reason" className="text-[13px] font-semibold text-ink">{t("care.resolve.placeholder")}</label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      id="incident-resolve-reason"
                      data-testid="resolve-reason"
                      className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-rule bg-white px-3 py-2 text-[15px] text-ink"
                      value={resolveReason}
                      onChange={(e) => setResolveReason(e.target.value)}
                    />
                    <button
                      type="button"
                      className="fg-btn fg-btn-primary"
                      data-testid="resolve-confirm"
                      disabled={pending || !resolveReason.trim()}
                      onClick={() => void act(() => resolveIncident(session, incidentId, resolveReason.trim())).then(() => { setResolveOpen(false); setResolveReason(""); })}
                    >
                      {t("care.resolve.button")}
                    </button>
                  </div>
                </div>
              )}
            </section>

            <section aria-labelledby="timeline-title">
              <h2 id="timeline-title" className="text-[18px] leading-6 font-semibold text-ink">{t("incident.timeline_title")}</h2>
              <ol className="mt-3 flex flex-col gap-2 border-l-2 border-rule pl-4" data-testid="incident-page-timeline">
                {timeline.map((e, i) => (
                  <li key={`human-${i}`} data-type={e.type} data-testid="incident-human-timeline-item" className="flex flex-wrap items-baseline gap-2 py-1 text-[15px] leading-6 text-ink">
                    <strong className="text-ink-muted">{fmtTime(e.at)}</strong>
                    <span>·</span>
                    <span>{humanLine(e, i)}</span>
                  </li>
                ))}
              </ol>
            </section>

            <IncidentAgentsCard incident={incident} timeline={timeline} />

            <div className="mt-2">
              <TechnicalDetails testId="incident-tech">
                <section data-testid="incident-page-summary">
                  <h3>{t("incident.title")} <code data-testid="incident-page-id">{incidentId}</code></h3>
                  <p>{t("incident.state")} <span data-testid="incident-page-status" data-status={incident.status}>{incident.status}</span></p>
                  <p>{t("incident.created_updated_actor", { created: fmt(incident.created_at), updated: fmt(incident.updated_at) })}<code>{incident.actor_type}</code></p>
                  <p>{t("incident.rule_policy_audit")}<code>{incident.rule_version}</code>{t("incident.policy")}<code>{incident.policy_version}</code>{t("incident.audit")}{incident.audit_version}</p>
                  <p>{t("incident.reasons")}<code>{incident.reasons.join(", ")}</code></p>
                  <p>{t("incident.coverage_at")}{Object.keys(incident.coverage_snapshot).length === 0 ? t("incident.no_sensors") : Object.entries(incident.coverage_snapshot).map(([k, v]) => `${k}: ${coverageValue(v)}`).join(" · ")}</p>
                  <p data-testid="incident-sensors">{incidentSensors(timeline, t).length > 0 ? t("incident.sensors_line", { sensors: incidentSensors(timeline, t).join("; ") }) : t("incident.sensors_none")}</p>
                  <p>{t("incident.alert_delivery")}<strong>{incident.delivery_status}</strong>{incident.resolution_reason && <>{t("incident.resolution_reason")}<strong>{incident.resolution_reason}</strong></>}</p>
                </section>
                {summary && <IncidentSummaryCard summary={summary} />}
                <NotificationTechDetails incidentId={incidentId} />
                <TechnicalDetails testId="incident-timeline-tech">
                  <ol className="fg-timeline">
                    {timeline.map((e, i) => (
                      <li key={i} data-type={e.type} className={e.type === "FUSION" ? "fg-timeline-fusion" : e.type === "TRANSITION" && e.to_status === "RESOLVED" ? "" : "fg-timeline-alert"}>
                        <span aria-hidden="true">{e.type === "EVIDENCE" || e.type === "V2_EVIDENCE" ? "▣ " : e.type === "FUSION" ? "◈ " : "➜ "}</span>
                        <strong>{fmt(e.at)}</strong> · {e.actor_type} ·{" "}
                        {e.type === "V2_EVIDENCE" && e.v2_evidence ? (
                          <>
                            {t("incident.v2_evidence")}<code>{e.v2_evidence.kind}</code> ({v2DeviceLabel(e.v2_evidence, t)},{" "}
                            <InputModeBadge mode={e.v2_evidence.input_mode} />, {t("incident.source")}<code>{e.v2_evidence.source}</code> · <code>{e.v2_evidence.source_id}</code>,{" "}
                            {t("incident.device")}<code>{e.v2_evidence.device_kind}</code> · <code>{e.v2_evidence.device_id}</code>, {t("incident.quality")}<code>{e.v2_evidence.quality_state}</code>)
                          </>
                        ) : e.type === "EVIDENCE" && e.evidence ? (
                          <>
                            {t("incident.evidence")}<code>{String(e.evidence.kind)}</code> ({String(e.evidence.source)},{" "}
                            <InputModeBadge mode={String(e.evidence.input_mode) as "LIVE" | "REPLAY" | "SYNTHETIC"} />, {t("incident.source")}<code>{String(e.evidence.source_id)}</code>, {t("incident.detector")}{" "}
                            <code>{String(e.evidence.detector_version)}</code>, {t("incident.quality")}<code>{String((e.evidence as { quality?: { state?: string } }).quality?.state ?? "")}</code>)
                            {e.evidence.ordering === "out_of_order" && (<> · <strong data-testid="evidence-out-of-order">{t("incident.out_of_order")}</strong>{t("incident.delay", { delay: String(e.evidence.delay_s ?? "?") })}</>)}
                            <pre>{JSON.stringify(e.evidence.features, null, 2)}</pre>
                          </>
                        ) : e.type === "FUSION" ? (
                          <>{t("incident.fusion_combined", { sources: fusionSources(timeline, i, t) })} · <code>{e.rule_version}</code> · {t("incident.reasons_inline")}{e.reasons.join(", ")}</>
                        ) : (
                          <>{t("incident.transition")}{e.from_status ?? "∅"} → <strong>{e.to_status}</strong> {t("incident.rule")}<code>{e.rule_version}</code>) · {t("incident.reasons_inline")}{e.reasons.join(", ")}</>
                        )}
                      </li>
                    ))}
                  </ol>
                </TechnicalDetails>
              </TechnicalDetails>
            </div>
          </>
        )}
        <PlatformFooter />
      </main>
    </div>
  );
}
