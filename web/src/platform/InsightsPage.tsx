/** rc23: Insights da Dona Cleusa — layout do painel de referência com dados determinísticos (sem LLM). */
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import {
  ApiError,
  getIncidentNotifications,
  getSessionAgentTraces,
  getV2Coverage,
  getV2MobilityTrends,
  loadSession,
  requestManualHelp,
  restartDemo,
  type AgentTrace,
  type DemoSession,
  type Incident,
  type V2Coverage,
  type V2MobilityTrends,
} from "../api";
import { StreamError, streamSessionEvents } from "../sse";
import { useI18n } from "../i18n/useI18n";
import { InputModeBadge } from "../ui/InputModeBadge";
import { PlatformFooter } from "./PlatformFooter";
import { PlatformHeader } from "./PlatformHeader";
import {
  attentionItems,
  categoryItems,
  dailySeries,
  dayKey,
  dayNumber,
  INSIGHT_CATEGORIES,
  insightItems,
  insightRecords,
  lastSevenDays,
  mobilityRows,
  repeats,
  todayKey,
  weekRangeLabel,
  weekdayShort,
  type InsightCategory,
  type InsightItem,
} from "./analytics";
import { humanDevice, humanSensor } from "./human";
import "./platform.css";

const CAT_LABEL: Record<InsightCategory, string> = {
  mobility: "platform.insights.cat.mobility",
  alerts: "platform.insights.cat.alerts",
  help: "platform.insights.cat.help",
  coverage: "platform.insights.cat.coverage",
  devices: "platform.insights.cat.devices",
};
const CAT_DOT: Record<InsightCategory, string> = {
  mobility: "bg-primary-strong",
  alerts: "bg-urgent",
  help: "bg-pending",
  coverage: "bg-ink-muted",
  devices: "bg-primary-strong",
};

export function InsightsPage() {
  const { t, lang } = useI18n();
  const [session, setSession] = useState<DemoSession | null>(() => loadSession());
  const [incidents, setIncidents] = useState<Incident[] | null>(null);
  const [v2Coverage, setV2Coverage] = useState<V2Coverage | null>(null);
  const [v2Mobility, setV2Mobility] = useState<V2MobilityTrends | null>(null);
  const [cat, setCat] = useState<InsightCategory>("mobility");
  const [error, setError] = useState<string | null>(null);
  const [agentTraces, setAgentTraces] = useState<AgentTrace[] | null>(null);
  const [noticesSent, setNoticesSent] = useState<number | null>(null);

  const refresh = useCallback(
    (s: DemoSession) => {
      getV2Coverage(s).then(setV2Coverage).catch(() => setV2Coverage(null));
      getV2MobilityTrends(s).then(setV2Mobility).catch(() => setV2Mobility(null));
    },
    [],
  );

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    let ctrl: AbortController | null = null;
    refresh(session);
    (async () => {
      while (!cancelled) {
        ctrl = new AbortController();
        try {
          await streamSessionEvents(
            session,
            (e) => {
              if (e.event === "snapshot") {
                setIncidents((e.data as { incidents: Incident[] }).incidents);
              } else if (e.event === "incident") {
                const inc = e.data as Incident;
                setIncidents((prev) => [inc, ...(prev ?? []).filter((i) => i.incident_id !== inc.incident_id)]);
              } else if (e.event === "v2_coverage" || e.event === "v2_evidence") {
                refresh(session);
              } else if (e.event === "session_ended") {
                cancelled = true;
              }
            },
            ctrl.signal,
          );
          if (cancelled) break;
          throw new Error("stream encerrado");
        } catch (e) {
          if (cancelled) break;
          if (e instanceof StreamError || e instanceof ApiError) {
            if (e.status === 401) break;
          }
          setError(String((e as Error)?.message ?? e));
        }
        await new Promise((r) => setTimeout(r, 3000));
      }
    })();
    return () => {
      cancelled = true;
      ctrl?.abort();
    };
  }, [session, refresh]);

  const askHelp = async () => {
    if (!session) return;
    try {
      await requestManualHelp(session, "pedido manual de teste");
    } catch {
      /* o SSE atualiza quando o pedido chegar */
    }
  };
  const restart = async () => {
    if (!confirm(t("care.confirm.restart"))) return;
    try {
      const s = await restartDemo(session);
      setSession(s);
      setIncidents(null);
    } catch {
      /* mantém a sessão atual */
    }
  };

  const today = todayKey();
  const days = useMemo(() => lastSevenDays(), []);
  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    getSessionAgentTraces(session)
      .then((r) => { if (!cancelled) setAgentTraces(r.traces); })
      .catch(() => { if (!cancelled) setAgentTraces([]); });
    return () => { cancelled = true; };
  }, [session]);
  useEffect(() => {
    if (!session || !incidents) return;
    let cancelled = false;
    const week = incidents.filter((i) => days.includes(dayKey(i.created_at)));
    Promise.all(week.map((i) => getIncidentNotifications(session, i.incident_id).catch(() => ({ notifications: [] }))))
      .then((all) => {
        if (cancelled) return;
        setNoticesSent(all.reduce((n, r) => n + r.notifications.filter((x) => x.status === "SENT").length, 0));
      })
      .catch(() => { if (!cancelled) setNoticesSent(0); });
    return () => { cancelled = true; };
  }, [session, incidents, days]);
  const mobility = mobilityRows(v2Mobility);
  const items = useMemo(() => insightItems(incidents ?? [], mobility), [incidents, mobility]);
  const mine = categoryItems(cat, items, days);
  const counts = useMemo(() => {
    const out = {} as Record<InsightCategory, number>;
    for (const c of INSIGHT_CATEGORIES) out[c] = categoryItems(c, items, days).length;
    return out;
  }, [items, days]);
  const series = dailySeries(mine, days);
  const max = Math.max(1, ...series.map((s) => s.total));
  const rep = repeats(mine, cat);
  const attention = attentionItems(incidents ?? [], items, v2Coverage);
  const records = insightRecords(items, days);
  const liveN = mine.filter((i) => i.mode === "LIVE").length;
  const synN = mine.filter((i) => i.mode === "SYNTHETIC").length;
  const repN = mine.filter((i) => i.mode === "REPLAY").length;
  const summary = t(`platform.insights.summary.${cat}.${mine.length === 0 ? "0" : mine.length === 1 ? "1" : "n"}`, { n: mine.length });
  const modeSummary = t("platform.insights.summary.modes", { live: liveN, synthetic: synN, replay: repN });
  const fmtTime = (iso: string | undefined) =>
    iso ? new Date(iso).toLocaleTimeString(lang === "en" ? "en-US" : "pt-BR", { hour: "2-digit", minute: "2-digit", hour12: false }) : "—";
  const MODE_STYLE: Record<"LIVE" | "SYNTHETIC" | "REPLAY", CSSProperties> = {
    LIVE: { backgroundColor: "#1b6b4a" },
    SYNTHETIC: {
      backgroundColor: "#0d5c61",
      backgroundImage: "repeating-linear-gradient(45deg, rgba(255,255,255,0.65) 0 2px, transparent 2px 6px)",
    },
    REPLAY: {
      backgroundColor: "#8a5200",
      backgroundImage: "repeating-linear-gradient(135deg, rgba(255,255,255,0.7) 0 2px, transparent 2px 5px)",
    },
  };

  const sourceHuman = (it: InsightItem) => {
    if (it.device_id) {
      const kind = it.sourceKey === "phone" ? "PHONE_ANDROID" : it.sourceKey === "wear" ? "WEAR_OS" : it.sourceKey === "esp32" ? "ESP32_C3_MPU6050" : it.sourceKey === "webcam" ? "WEBCAM" : "OTHER";
      return humanDevice(kind, t);
    }
    return t(`platform.source.${it.sourceKey}`);
  };
  const kindLabel = (it: InsightItem) => t(`platform.insights.kind.${it.kind}`);

  const weekTraces = (agentTraces ?? []).filter((tr) => days.includes(dayKey(tr.at)));
  const fusedCount = weekTraces.filter((tr) => tr.agent === "fusion" && tr.decision === "fuse").length;
  const divergedCount = weekTraces.filter((tr) => tr.agent === "fusion" && tr.decision === "diverge").length;
  const agentsUnavailable = agentTraces === null;

  return (
    <div className="fg-app min-h-screen bg-white text-ink">
      <a className="skip-link" href="#conteudo">{t("skip")}</a>
      <PlatformHeader session={session} v2Coverage={v2Coverage} onHelp={() => void askHelp()} onReset={() => void restart()} active="insights" />
      <main id="conteudo" tabIndex={-1} className="mx-auto flex max-w-[1440px] flex-col gap-7 px-4 pt-6 pb-14 md:gap-8 md:px-16 md:pt-8">
        <div className="flex flex-col gap-1.5">
          <h1 style={{ fontSize: "clamp(28px, 3vw, 32px)", lineHeight: 1.15, fontWeight: 600, letterSpacing: "-0.025em" }}>{t("platform.insights.title")}</h1>
          <p className="fg-muted">{t("platform.insights.subtitle", { range: weekRangeLabel(today, lang) })}</p>
        </div>
        {!session ? (
          <p data-testid="insights-no-session" className="fg-section-card">{t("platform.insights.no_session")}</p>
        ) : (
          <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-10" data-testid="insights-page">
            <nav aria-label={t("platform.insights.categories")} className="flex shrink-0 flex-col gap-2 lg:w-[280px]">
              <span className="text-[12px] leading-4 font-semibold tracking-[0.06em] text-ink-muted uppercase">{t("platform.insights.categories_7d")}</span>
              <div className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
                {INSIGHT_CATEGORIES.map((c) => {
                  const on = c === cat;
                  return (
                    <button
                      key={c}
                      type="button"
                      aria-current={on ? "page" : undefined}
                      data-testid={`insights-cat-${c}`}
                      onClick={() => setCat(c)}
                      className={`flex min-w-[180px] items-start gap-3 rounded-xl border px-4 py-3.5 text-left transition ${on ? "border-primary-strong bg-primary-soft text-ink" : "border-rule bg-white hover:bg-paper"}`}
                    >
                      <span aria-hidden="true" className={`mt-[5px] size-2.5 shrink-0 rounded-full ${CAT_DOT[c]}`} />
                      <span className="flex flex-1 flex-col gap-0.5">
                        <span className="text-[15px] leading-5 font-semibold text-ink">{t(CAT_LABEL[c])}</span>
                        <span className="text-[13px] leading-[18px] text-ink-muted">{t(`platform.insights.cat_hint.${c}`)}</span>
                      </span>
                      <span className="text-[15px] leading-5 font-semibold text-ink-muted" data-testid={`insights-cat-count-${c}`}>{counts[c]}</span>
                    </button>
                  );
                })}
              </div>
            </nav>
            <div className="flex min-w-0 flex-1 flex-col gap-5">
              {error && <p className="fg-alert" role="alert" data-testid="insights-error">{t("platform.error.stale")}</p>}
              <section className="flex flex-col gap-2 rounded-2xl bg-ink p-6" data-testid="insights-summary">
                <span className="text-[12px] leading-4 font-semibold tracking-[0.06em] text-primary uppercase">{t("platform.insights.summary.title")}</span>
                <p className="text-[20px] leading-7 font-medium text-white" data-testid="insights-summary-text">{summary}</p>
                <p className="text-[13px] leading-5 text-primary-soft" data-testid="insights-summary-modes">{modeSummary}</p>
                <p className="text-[12px] leading-4 text-primary-soft">{t("platform.insights.summary.disclaimer")}</p>
              </section>
              <section className="flex flex-col gap-2 rounded-2xl border border-rule bg-white p-5" data-testid="insights-agents-line">
                <h2 className="text-[16px] leading-[22px] font-semibold text-ink">{t("platform.insights.agents.title")}</h2>
                <dl className="flex flex-wrap gap-x-6 gap-y-2 text-[14px] leading-5">
                  <div className="flex flex-col"><dt className="text-ink-muted">{t("platform.insights.agents.fused")}</dt><dd className="font-semibold text-ink" data-testid="insights-agents-fused">{agentsUnavailable ? "—" : fusedCount}</dd></div>
                  <div className="flex flex-col"><dt className="text-ink-muted">{t("platform.insights.agents.diverged")}</dt><dd className="font-semibold text-ink" data-testid="insights-agents-diverged">{agentsUnavailable ? "—" : divergedCount}</dd></div>
                  <div className="flex flex-col"><dt className="text-ink-muted">{t("platform.insights.agents.nocov")}</dt><dd className="font-semibold text-ink" data-testid="insights-agents-nocov">{counts.coverage}</dd></div>
                  <div className="flex flex-col"><dt className="text-ink-muted">{t("platform.insights.agents.notices")}</dt><dd className="font-semibold text-ink" data-testid="insights-agents-notices">{noticesSent === null ? "—" : noticesSent}</dd></div>
                </dl>
                <p className="text-[12px] leading-4 text-ink-muted">{t("platform.insights.agents.note")}</p>
              </section>
              <div className="flex flex-col gap-5 md:flex-row">
                <section className="flex flex-1 flex-col gap-4 rounded-2xl border border-rule bg-white p-6">
                  <h2 className="text-[16px] leading-[22px] font-semibold text-ink">{t("platform.insights.chart.title")}</h2>
                  <div className="flex flex-wrap gap-4 text-[12px] text-ink-muted" data-testid="insights-legend">
                    {(["LIVE", "SYNTHETIC", "REPLAY"] as const).map((m) => (
                      <span key={m} className="inline-flex items-center gap-1.5" data-testid={`insights-legend-${m}`}>
                        <span aria-hidden="true" className="inline-block h-3 w-3 rounded-sm" style={MODE_STYLE[m]} />
                        {m}
                      </span>
                    ))}
                  </div>
                  <div className="flex h-[150px] items-end gap-2" role="img" aria-label={series.map((s) => `${s.date}: ${s.total}`).join(", ")} data-testid="insights-chart">
                    {series.map((s) => (
                      <div key={s.date} className="flex flex-1 flex-col items-center gap-1.5" data-testid={`insights-bar-${s.date}`} data-live={s.LIVE} data-synthetic={s.SYNTHETIC} data-replay={s.REPLAY} data-total={s.total}>
                        <div className="flex h-[110px] w-full flex-col-reverse items-center justify-start gap-0.5">
                          {s.total === 0 ? (
                            <span className="mx-auto block h-1 w-7 rounded bg-rule" />
                          ) : (
                            <>
                              {s.LIVE > 0 && <span className="mx-auto w-7 rounded-t" data-mode="LIVE" style={{ height: `${Math.max(6, (s.LIVE / max) * 100)}px`, ...MODE_STYLE.LIVE }} />}
                              {s.SYNTHETIC > 0 && <span className="mx-auto w-7" data-mode="SYNTHETIC" style={{ height: `${Math.max(6, (s.SYNTHETIC / max) * 100)}px`, ...MODE_STYLE.SYNTHETIC }} />}
                              {s.REPLAY > 0 && <span className="mx-auto w-7 rounded-t" data-mode="REPLAY" style={{ height: `${Math.max(6, (s.REPLAY / max) * 100)}px`, ...MODE_STYLE.REPLAY }} />}
                            </>
                          )}
                        </div>
                        <span className={`text-[12px] ${s.date === today ? "font-semibold text-ink" : "text-ink-muted"}`}>{weekdayShort(s.date, lang)} {dayNumber(s.date)}</span>
                      </div>
                    ))}
                  </div>
                </section>
                <section className="flex flex-col gap-1.5 rounded-2xl border border-rule bg-white p-6 md:w-[340px]" data-testid="insights-repeats">
                  <h2 className="pb-1.5 text-[16px] leading-[22px] font-semibold text-ink">{t("platform.insights.repeats.title")}</h2>
                  {rep.length === 0 ? (
                    <p className="text-[14px] leading-5 text-ink-muted">{t("platform.insights.repeats.not_enough")}</p>
                  ) : (
                    rep.map((r) => (
                      <div key={r.key} className="flex items-center gap-3 border-t border-rule py-2.5">
                        <span className="w-10 shrink-0 text-[18px] leading-6 font-semibold text-primary-strong">{r.count}×</span>
                        <span className="text-[14px] leading-5 text-ink">{r.key}</span>
                      </div>
                    ))
                  )}
                </section>
              </div>
              <section className="flex flex-col gap-2 rounded-2xl border border-rule bg-white p-6" data-testid="insights-attention">
                <h2 className="text-[16px] leading-[22px] font-semibold text-ink">{t("platform.insights.attention.title")}</h2>
                {attention.length === 0 ? (
                  <p className="text-[14px] leading-5 text-ink-muted">{t("platform.insights.attention.none")}</p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {attention.map((a) => (
                      <li key={a.id} className="rounded-xl bg-paper px-3 py-2 text-[14px] leading-5 text-ink" data-testid="insights-attention-item" data-kind={a.kind}>
                        {a.kind === "device_unavailable" && t("platform.insights.attention.device_unavailable", { device: humanDevice(a.device_kind ?? "OTHER", t), sensor: humanSensor(a.sensor ?? "other", t) })}
                        {a.kind === "coverage_degraded" && t("platform.insights.attention.coverage_degraded", { device: humanDevice(a.device_kind ?? "OTHER", t), sensor: humanSensor(a.sensor ?? "other", t) })}
                        {a.kind === "pending_incident" && (
                          <>
                            {t(a.help ? (a.acknowledged ? "platform.insights.attention.help_ack" : "platform.insights.attention.help_pending") : a.acknowledged ? "platform.insights.attention.fall_ack" : "platform.insights.attention.fall_pending", { time: fmtTime(a.at) })}{" "}
                            <a className="underline underline-offset-4" href={`/incidents/${encodeURIComponent(a.incident_id ?? "")}`}>{t("platform.entry.open_incident")}</a>
                          </>
                        )}
                        {a.kind === "experimental_evidence" && t("platform.insights.attention.experimental_evidence")}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section className="flex flex-col rounded-2xl border border-rule bg-white p-6" data-testid="insights-records">
                <h2 className="pb-2 text-[16px] leading-[22px] font-semibold text-ink">{t("platform.insights.records.title")}</h2>
                {records.length === 0 ? (
                  <p className="text-[14px] leading-5 text-ink-muted" data-testid="insights-empty">{t("platform.insights.records.empty")}</p>
                ) : (
                  <ul>
                    {records.map((r) => (
                      <li key={`${r.kind}-${r.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-rule py-3 text-[14px] leading-5" data-testid="insights-record" data-mode={r.mode} data-source={r.sourceKey}>
                        <span className="w-[130px] shrink-0 text-[13px] font-semibold text-ink-muted">
                          {new Date(r.at).toLocaleString(lang === "en" ? "en-US" : "pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })}
                        </span>
                        <span className="font-semibold text-ink">{kindLabel(r)}</span>
                        <span className="text-ink-muted">{t("platform.source.label")} {sourceHuman(r)}</span>
                        <InputModeBadge mode={r.mode} />
                        {r.incident_id && <a className="underline underline-offset-4" href={`/incidents/${encodeURIComponent(r.incident_id)}`}>{t("platform.entry.open_incident")}</a>}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>
        )}
        <PlatformFooter />
      </main>
    </div>
  );
}

