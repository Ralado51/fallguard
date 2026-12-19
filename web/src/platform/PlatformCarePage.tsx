import { useCallback, useEffect, useRef, useState } from "react";
import {
  acknowledgeIncident,
  ApiError,
  getV2Coverage,
  getV2MobilityTrends,
  loadSession,
  requestManualHelp,
  resolveIncident,
  restartDemo,
  sendCheckIn,
  sendReceipt,
  type Coverage,
  type DemoSession,
  type Incident,
  type V2Coverage,
  type V2EventInfo,
  type V2MobilityTrends,
} from "../api";
import { StreamError, streamSessionEvents } from "../sse";
import { useI18n } from "../i18n/useI18n";
import { DeviceCoverageCard } from "../ui/DeviceCoverageCard";
import { InputModeBadge } from "../ui/InputModeBadge";
import { MobilityTrendCard } from "../ui/MobilityTrendCard";
import { NotificationStatus, NotificationTechDetails } from "../ui/NotificationStatus";
import { TechnicalDetails } from "../ui/TechnicalDetails";
import { PlatformFooter } from "./PlatformFooter";
import { PlatformHeader } from "./PlatformHeader";
import {
  alertTitleKey,
  dayEntries,
  dayKey,
  daySummary,
  filterCounts,
  isHelpIncident,
  lastSevenDays,
  weekSummary,
  type DiaryFilter,
} from "./diary";
import { humanDevice, humanSensor } from "./human";
import "./platform.css";

const STALE_MS = 35_000;
const BACKOFF_MAX_MS = 15_000;
const V12_UX = import.meta.env.VITE_V12_UX === "1";

type Conn = "connecting" | "live" | "down";

export function PlatformCarePage() {
  const { t, lang } = useI18n();
  const fmt = (iso: string) => new Date(iso).toLocaleString(lang === "en" ? "en-US" : "pt-BR", { hour12: false });
  const [session, setSession] = useState<DemoSession | null>(() => loadSession());
  const [incidents, setIncidents] = useState<Incident[] | null>(null);
  const [commError, setCommError] = useState<string | null>(null);
  const [conn, setConn] = useState<Conn>("connecting");
  const [lastOk, setLastOk] = useState<Date | null>(null);
  const [ended, setEnded] = useState(false);
  const [coverage, setCoverage] = useState<Coverage | null>(null);
  const [v2Coverage, setV2Coverage] = useState<V2Coverage | null>(null);
  const [v2Events, setV2Events] = useState<V2EventInfo[]>([]);
  const [v2Mobility, setV2Mobility] = useState<V2MobilityTrends | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState(false);
  const pendingActionRef = useRef(false);
  const [coverageStale, setCoverageStale] = useState(false);
  const [resolveReasons, setResolveReasons] = useState<Record<string, string>>({});
  const [resolveOpen, setResolveOpen] = useState<string | null>(null);
  const [diaryFilter, setDiaryFilter] = useState<DiaryFilter>("all");
  const [selectedDay, setSelectedDay] = useState<string>(() => dayKey(new Date().toISOString()));
  const [dayView, setDayView] = useState<"list" | "timeline">("list");
  const receiptSent = useRef<Set<string>>(new Set());
  const lastEventAt = useRef(0);

  const upsertIncident = useCallback(
    (inc: Incident) =>
      setIncidents((prev) => {
        const rest = (prev ?? []).filter((i) => i.incident_id !== inc.incident_id);
        return [inc, ...rest].sort((a, b) => b.created_at.localeCompare(a.created_at));
      }),
    [],
  );
  const maybeConfirmReceipt = useCallback(
    (inc: Incident) => {
      if (inc.status !== "ALERT_SENT" || receiptSent.current.has(inc.incident_id) || !session) return;
      receiptSent.current.add(inc.incident_id);
      sendReceipt(session, inc.incident_id)
        .then((updated) => upsertIncident(updated))
        .catch((e) => {
          receiptSent.current.delete(inc.incident_id);
          setActionError(humanError(e));
        });
    },
    [session, upsertIncident, t],
  );
  const humanError = (e: unknown) => {
    const status = (e as { status?: number } | null)?.status;
    if (status === 429) return t("platform.error.transient");
    const raw = String((e as Error)?.message ?? e);
    if (/transição inválida/i.test(raw)) return t("care.error.transition");
    return raw;
  };
  const runAction = async (fn: () => Promise<Incident>, guard?: { status: string; target: string }): Promise<boolean> => {
    // rc18: nunca dispara duas vezes (clique duplo) nem envia transição para o estado atual.
    if (pendingActionRef.current) return false;
    if (guard && guard.status === guard.target) return false;
    pendingActionRef.current = true;
    setPendingAction(true);
    setActionError(null);
    try {
      upsertIncident(await fn());
      return true;
    } catch (e) {
      setActionError(humanError(e));
      return false;
    } finally {
      pendingActionRef.current = false;
      setPendingAction(false);
    }
  };
  const restart = async () => {
    if (!confirm(t("care.confirm.restart"))) return;
    try {
      const s = await restartDemo(session);
      setIncidents(null);
      setCoverage(null);
      setV2Coverage(null);
      setV2Events([]);
      setV2Mobility(null);
      setEnded(false);
      setCommError(null);
      setCoverageStale(false);
      setSession(s);
    } catch (e) {
      setCommError(t("care.error.restart", { error: humanError(e) }));
    }
  };
  const askHelp = async () => {
    if (!session) return;
    try {
      await runAction(() => requestManualHelp(session, "pedido manual de teste"));
    } catch (e) {
      setActionError(humanError(e));
    }
  };

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    let ctrl: AbortController | null = null;
    let attempt = 0;
    const watchdog = setInterval(() => {
      if (ctrl && lastEventAt.current && Date.now() - lastEventAt.current > STALE_MS) ctrl.abort();
    }, 5_000);
    const onOffline = () => ctrl?.abort();
    window.addEventListener("offline", onOffline);
    (async () => {
      while (!cancelled) {
        ctrl = new AbortController();
        setConn((c) => (c === "down" ? "down" : "connecting"));
        try {
          await streamSessionEvents(
            session,
            (e) => {
              lastEventAt.current = Date.now();
              attempt = 0;
              setConn("live");
              setCommError(null);
              setLastOk(new Date());
              if (e.event === "snapshot") {
                const d = e.data as { incidents: Incident[]; coverage?: Coverage };
                setIncidents(d.incidents);
                d.incidents.forEach(maybeConfirmReceipt);
                if (d.coverage) setCoverage(d.coverage);
              } else if (e.event === "coverage") {
                setCoverage(e.data as Coverage);
              } else if (e.event === "v2_coverage") {
                if (V12_UX) {
                  getV2Coverage(session)
                    .then((c) => {
                      if (!cancelled) {
                        setV2Coverage(c);
                        setCoverageStale(false);
                      }
                    })
                    .catch(() => {
                      if (!cancelled) {
                        setV2Coverage(null);
                        setCoverageStale(true);
                      }
                    });
                }
              } else if (e.event === "v2_evidence") {
                if (V12_UX) {
                  const ev = e.data as V2EventInfo;
                  setV2Events((prev) => [ev, ...prev.filter((x) => x.event_id !== ev.event_id)].slice(0, 20));
                  if (ev.kind === "GAIT_WINDOW_SUMMARY" || ev.kind === "ACTIVITY_SEGMENT") {
                    getV2MobilityTrends(session)
                      .then((m) => {
                        if (!cancelled) setV2Mobility(m);
                      })
                      .catch(() => undefined);
                  }
                }
              } else if (e.event === "incident") {
                const inc = e.data as Incident;
                upsertIncident(inc);
                maybeConfirmReceipt(inc);
              } else if (e.event === "session_ended") {
                cancelled = true;
                setEnded(true);
              }
            },
            ctrl.signal,
          );
          if (cancelled) break;
          throw new Error(ctrl.signal.aborted ? "conexão perdida" : "stream encerrado pelo servidor");
        } catch (e) {
          if (cancelled) break;
          if ((e instanceof StreamError || e instanceof ApiError) && e.status === 401) {
            setEnded(true);
            break;
          }
          setConn("down");
          setCommError(ctrl?.signal.aborted ? "conexão perdida" : humanError(e));
        }
        const delay = Math.min(BACKOFF_MAX_MS, 1000 * 2 ** attempt++);
        await new Promise((r) => setTimeout(r, delay));
      }
    })();
    return () => {
      cancelled = true;
      clearInterval(watchdog);
      window.removeEventListener("offline", onOffline);
      ctrl?.abort();
    };
  }, [session, maybeConfirmReceipt, upsertIncident]);

  useEffect(() => {
    if (!V12_UX || !session) return;
    let cancelled = false;
    getV2Coverage(session)
      .then((c) => {
        if (!cancelled) {
          setV2Coverage(c);
          setCoverageStale(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setV2Coverage(null);
          setCoverageStale(true);
        }
      });
    getV2MobilityTrends(session)
      .then((m) => {
        if (!cancelled) setV2Mobility(m);
      })
      .catch(() => {
        if (!cancelled) setV2Mobility(null);
      });
    return () => {
      cancelled = true;
    };
  }, [session]);

  const useV2Main = V12_UX && v2Coverage !== null;
  const v2EmptyFallback = useV2Main && v2Coverage.coverage.length === 0 && !!coverage;
  const v2Aggregate: string = v2EmptyFallback && v2Coverage
    ? coverage!.overall === "COVERED" ? "AVAILABLE" : coverage!.overall === "PARTIAL" ? "DEGRADED" : "NO_COVERAGE"
    : (v2Coverage?.aggregate ?? "NO_COVERAGE");
  const activeInc = (incidents ?? []).find((i) => i.status !== "RESOLVED");
  const heroState: { kind: "ok" | "warn" | "alert" | "neutral"; key: string } = ended
    ? { kind: "alert", key: "care.state.ended" }
    : commError || conn === "down"
      ? { kind: "warn", key: "care.state.offline" }
      : useV2Main
          ? !v2Coverage
            ? { kind: "neutral", key: "care.state.unknown" }
            : v2Aggregate === "AVAILABLE"
              ? { kind: "ok", key: "care.state.active" }
              : v2Aggregate === "DEGRADED"
                ? { kind: "warn", key: "care.state.attention" }
                : { kind: "alert", key: "care.state.no_monitoring" }
          : !coverage
            ? { kind: "neutral", key: "care.state.unknown" }
            : coverage.overall === "COVERED"
              ? { kind: "ok", key: "care.state.active" }
              : coverage.overall === "PARTIAL"
                ? { kind: "warn", key: "care.state.attention" }
                : { kind: "alert", key: "care.state.no_monitoring" };

  const days = lastSevenDays();
  const todayKey = dayKey(new Date().toISOString());
  const counts = filterCounts(incidents ?? [], days);
  const week = weekSummary(incidents ?? [], days);
  const dayIncs = dayEntries(incidents ?? [], selectedDay, diaryFilter);
  const heroDot = heroState.kind === "ok" ? "#1b6b4a" : heroState.kind === "warn" ? "#8a5200" : heroState.kind === "alert" ? "#b42318" : "#45595e";
  const dayTitle = (k: string) => (k === todayKey ? t("platform.day.today") : k === dayKey(new Date(Date.now() - 86400000).toISOString()) ? t("platform.day.yesterday") : k);
  const alertWord = (n: number) => t(n === 1 ? "platform.day.alert_singular" : "platform.day.alerts");
  const nocovWord = (n: number) => t(n === 1 ? "platform.week.nocov_one" : "platform.week.nocov_other");
  const mobilityEvents = v2Events.filter(
    (ev) => ev.kind === "GAIT_WINDOW_SUMMARY" || ev.kind === "ACTIVITY_SEGMENT",
  );

  return (
    <div className="fg-app min-h-screen bg-paper text-ink">
      <a className="skip-link" href="#conteudo">{t("skip")}</a>
      <PlatformHeader session={session} v2Coverage={v2Coverage} onHelp={() => void askHelp()} onReset={() => void restart()} />
      <main id="conteudo" tabIndex={-1} className="fg-page" style={{ maxWidth: 1180 }}>
        <h1 style={{ fontSize: "clamp(30px, 4vw, 40px)", lineHeight: 1.1 }}>{t("platform.title")}</h1>
        <p className="fg-muted" data-testid="platform-person-note" style={{ fontSize: 13, marginTop: 2 }}>{t("platform.person.fictional")}</p>
        <p className="fg-muted" style={{ marginTop: 4 }}>{t("platform.subtitle")}</p>
        {!session ? (
          <p data-testid="no-session" className="fg-section-card">
            {t("care.no_session.before")}<a href="/spike.html">{t("care.no_session.link")}</a>{t("care.no_session.after")}
          </p>
        ) : (
          <>
            <p className={`fg-state-hero ${heroState.kind}`} data-testid="care-state-sentence" role="status" aria-live="polite">
              <span aria-hidden="true" className="inline-block size-3 shrink-0 rounded-full" style={{ background: heroDot, marginTop: 6 }} />
              <span>{t(heroState.key)}</span>
            </p>
            {actionError && (
              <p data-testid="action-error" role="alert" aria-live="assertive" className="fg-alert">⚠ {t("care.error.action", { error: actionError })}</p>
            )}
            {ended ? (
              <p data-testid="session-ended" role="alert" aria-live="assertive" className="fg-alert">⛔ {t("care.ended")}</p>
            ) : commError || conn === "down" ? (
              <p data-testid="comm-error" role="alert" aria-live="assertive" className="fg-alert">
                ⚠ {t("care.comm.error", { detail: commError ?? t("care.comm.reconnecting"), last: lastOk ? t("care.comm.last", { time: fmt(lastOk.toISOString()) }) : "" })}
              </p>
            ) : null}
            {coverageStale && <p className="fg-alert" role="alert" data-testid="coverage-stale">{t("platform.error.stale")}</p>}

            {activeInc && (
              <section className="mt-4 rounded-2xl border border-urgent bg-urgent-soft p-4" data-testid="active-alert" aria-live="polite">
                <p className="text-[12px] font-semibold tracking-[0.08em] text-urgent uppercase">{t("platform.alert.active")}</p>
                <p className="mt-1 text-[22px] leading-7 font-bold text-ink" data-testid="incident-status" data-status={activeInc.status}>{t(alertTitleKey(activeInc))}</p>
                <NotificationStatus incidentId={activeInc.incident_id} showTech={false} />
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {activeInc.status === "CHECK_IN" && (
                    <>
                      <button type="button" className="fg-btn fg-btn-secondary" data-testid="checkin-ok" disabled={pendingAction} onClick={() => runAction(() => sendCheckIn(session, activeInc.incident_id, "ok"), { status: activeInc.status, target: "RESOLVED" })}>{t("care.checkin.ok")}</button>
                      <button type="button" className="fg-btn fg-btn-primary" data-testid="checkin-help" disabled={pendingAction} onClick={() => runAction(() => sendCheckIn(session, activeInc.incident_id, "need_help"), { status: activeInc.status, target: "ALERT_SENT" })}>{t("care.checkin.help")}</button>
                    </>
                  )}
                  {activeInc.status === "RECEIVED" && (
                    <button type="button" className="fg-btn fg-btn-primary" data-testid="ack-button" disabled={pendingAction} onClick={() => runAction(() => acknowledgeIncident(session, activeInc.incident_id), { status: activeInc.status, target: "ACKNOWLEDGED" })}>{t("platform.ack")}</button>
                  )}
                  {activeInc.status !== "RESOLVED" && (
                    <button
                      type="button"
                      className="fg-btn fg-btn-secondary"
                      data-testid="resolve-button"
                      aria-expanded={resolveOpen === activeInc.incident_id}
                      disabled={pendingAction}
                      onClick={() => setResolveOpen((cur) => (cur === activeInc.incident_id ? null : activeInc.incident_id))}
                    >
                      {t("platform.resolve.open")}
                    </button>
                  )}
                  <a className="fg-link" data-testid="incident-page-link" href={`/incidents/${encodeURIComponent(activeInc.incident_id)}`}>{t("care.incident.page_link")}</a>
                </div>
                {resolveOpen === activeInc.incident_id && activeInc.status !== "RESOLVED" && (
                  <div className="mt-3 flex flex-col gap-1.5" data-testid="resolve-form">
                    <label htmlFor={`resolve-reason-${activeInc.incident_id}`} className="text-[13px] font-semibold text-ink">{t("care.resolve.placeholder")}</label>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        id={`resolve-reason-${activeInc.incident_id}`}
                        data-testid="resolve-reason"
                        className="min-w-0 flex-1 rounded-lg border border-rule bg-white px-3 py-2 text-[15px] text-ink"
                        value={resolveReasons[activeInc.incident_id] ?? ""}
                        onChange={(e) => setResolveReasons((r) => ({ ...r, [activeInc.incident_id]: e.target.value }))}
                      />
                      <button
                        type="button"
                        className="fg-btn fg-btn-primary"
                        data-testid="resolve-confirm"
                        disabled={pendingAction || !(resolveReasons[activeInc.incident_id] ?? "").trim()}
                        onClick={() => {
                          const reason = (resolveReasons[activeInc.incident_id] ?? "").trim();
                          void runAction(() => resolveIncident(session, activeInc.incident_id, reason), { status: activeInc.status, target: "RESOLVED" }).then((ok) => {
                            if (ok) setResolveOpen(null);
                          });
                        }}
                      >
                        {t("care.resolve.button")}
                      </button>
                    </div>
                  </div>
                )}
                <NotificationTechDetails incidentId={activeInc.incident_id} />
              </section>
            )}

            <section className="mt-6" data-testid="diary" aria-label={t("platform.title")}>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("platform.filter.all")}>
                {([
                  ["all", "platform.filter.all", counts.all, "bg-ink"],
                  ["alerts", "platform.filter.alerts", counts.alerts, "bg-urgent"],
                  ["help", "platform.filter.help", counts.help, "bg-pending"],
                  ["nocov", "platform.filter.nocov", counts.nocov, "bg-ink-muted"],
                ] as const).map(([key, labelKey, n, dot]) => (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={diaryFilter === key}
                    data-testid={`diary-filter-${key}`}
                    onClick={() => setDiaryFilter(key)}
                    className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-[14px] font-semibold ${diaryFilter === key ? "border-primary-strong bg-primary-soft text-ink" : "border-rule bg-white text-ink"}`}
                  >
                    <span aria-hidden="true" className={`size-2.5 rounded-full ${dot}`} />
                    <span>{t(labelKey)}</span>
                    <span data-testid={`diary-filter-count-${key}`} className="rounded-full bg-white px-1.5 text-[12px] leading-5 text-ink-muted ring-1 ring-rule">{n}</span>
                  </button>
                ))}
              </div>
              <div className="mt-5">
                <h2 className="text-[20px] font-semibold text-ink">{t("platform.week.title")}</h2>
                <p className="text-[13px] text-ink-muted">{t("platform.week.caption", { alerts: week.alerts, nocov: week.nocov, alertWord: alertWord(week.alerts), nocovWord: nocovWord(week.nocov) })}</p>
                <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
                  {days.map((d) => {
                    const s = daySummary(incidents ?? [], d);
                    const isToday = d === todayKey;
                    const selected = d === selectedDay;
                    const weekday = new Date(`${d}T12:00:00`)
                      .toLocaleDateString(lang === "en" ? "en-US" : "pt-BR", { weekday: "short" })
                      .replace(".", "")
                      .toUpperCase();
                    const dayNum = Number(d.slice(8, 10));
                    return (
                      <button
                        key={d}
                        type="button"
                        data-testid={`diary-day-${d}`}
                        aria-pressed={selected}
                        onClick={() => setSelectedDay(d)}
                        className={`min-w-[124px] rounded-2xl border px-4 py-3 text-left ${isToday ? "border-ink bg-ink text-white" : selected ? "border-primary-strong bg-primary-soft text-ink" : "border-rule bg-white text-ink"}`}
                      >
                        <span className="flex items-center justify-between gap-2 text-[12px] font-semibold tracking-[0.06em]">
                          <span>{weekday} {dayNum}</span>
                          {isToday && <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-ink">{t("platform.day.today")}</span>}
                        </span>
                        <span className="mt-1 block text-[32px] leading-9 font-bold">{s.alerts}</span>
                        <span className="block text-[13px] font-medium">{s.alerts === 0 ? t("platform.day.no_alert") : alertWord(s.alerts)}</span>
                        {s.nocov > 0 && <span className="mt-0.5 block text-[11px] opacity-80">{s.nocov} {t("platform.day.nocov")}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div id="mobilidade" className="mt-6">
                <MobilityTrendCard
                  trends={v2Mobility}
                  title={t("platform.mobility.title")}
                  note={t("platform.mobility.note")}
                  events={mobilityEvents}
                  testId="mobility-card"
                />
              </div>
              <div className="mt-6 border-t border-rule pt-5">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="text-[20px] font-semibold text-ink">{dayTitle(selectedDay)}</h2>
                  <div className="ml-auto flex gap-1 rounded-lg bg-white p-1 ring-1 ring-rule" role="radiogroup" aria-label={t("platform.view.list")}>
                    <button type="button" role="radio" aria-checked={dayView === "list"} data-testid="diary-view-list" onClick={() => setDayView("list")} className={dayView === "list" ? "rounded-md bg-primary-strong px-3 py-1 text-[13px] font-semibold text-white" : "rounded-md px-3 py-1 text-[13px] text-ink"}>{t("platform.view.list")}</button>
                    <button type="button" role="radio" aria-checked={dayView === "timeline"} data-testid="diary-view-timeline" onClick={() => setDayView("timeline")} className={dayView === "timeline" ? "rounded-md bg-primary-strong px-3 py-1 text-[13px] font-semibold text-white" : "rounded-md px-3 py-1 text-[13px] text-ink"}>{t("platform.view.timeline")}</button>
                  </div>
                </div>
                {dayIncs.length === 0 ? (
                  <div className="mt-3 flex flex-col gap-3" data-testid="diary-empty-card">
                    <p className="text-[15px] text-ink-muted" data-testid="diary-empty">{t("platform.today.empty")}</p>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className="fg-btn fg-btn-primary" data-testid="manual-help" disabled={pendingAction} onClick={() => void askHelp()}>{t("platform.menu.help")}</button>
                      <button type="button" className="fg-btn fg-btn-secondary" data-testid="care-reset-empty" onClick={() => void restart()}>{t("platform.menu.reset")}</button>
                    </div>
                  </div>
                ) : (
                  <ol className={dayView === "timeline" ? "mt-4 flex flex-col gap-3 border-l-2 border-rule pl-4" : "mt-4 flex flex-col gap-3"} data-testid="diary-entries">
                    {dayIncs.map((inc) => (
                      <li key={inc.incident_id} data-testid="diary-entry" className="rounded-xl border border-rule bg-white p-3">
                        <a href={`/incidents/${encodeURIComponent(inc.incident_id)}`} className="flex flex-wrap items-center gap-2 text-[15px] text-ink">
                          <span className="font-semibold">{fmt(inc.created_at)}</span>
                          <span className={`rounded-full px-2 py-0.5 text-[12px] font-semibold ${inc.status === "RESOLVED" ? "bg-resolved-soft text-resolved" : inc.status === "CHECK_IN" || inc.status === "ALERT_SENT" ? "bg-pending-soft text-pending" : "bg-primary-soft text-primary-strong"}`}>{inc.status === "RESOLVED" ? t("care.status.RESOLVED") : t(alertTitleKey(inc))}</span>
                          <span className="text-ink-muted">{isHelpIncident(inc) ? t("platform.filter.help") : t("platform.filter.alerts")}</span>
                        </a>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </section>

            <div className="mt-8">
              <TechnicalDetails testId="care-tech">
                <p>Sessão: <code data-testid="session-id">{session.session_id}</code> · sujeito <code>{session.subject_ref}</code> · cuidador: {t("platform.chip.caregiver")}</p>
                <p data-testid="conn-state">
                  {conn === "live" ? t("care.conn.live") : t("care.conn.connecting")}
                  {lastOk ? t("care.conn.last", { time: fmt(lastOk.toISOString()) }) : ""}
                </p>
                <p>Dispositivos: {[...new Set((v2Coverage?.coverage ?? []).map((c) => `${c.device_id} (${c.device_kind})`))].join(", ") || "—"}</p>
                <p>Cobertura: {useV2Main ? v2Aggregate : coverage?.overall ?? "UNKNOWN"} · regra {useV2Main ? v2Coverage?.rule_version : coverage?.policy.rules_version ?? "—"}</p>
                {coverageStale && <p>{t("platform.error.stale")}</p>}
                <div data-testid="coverage" aria-label={t("care.coverage.title")}>
                  <h3>{t("care.coverage.title")}</h3>
                  {useV2Main ? (
                    <>
                      {v2Aggregate === "NO_COVERAGE" && <p data-testid="no-coverage">{t("care.coverage.none")}</p>}
                      <p data-testid="coverage-v2-aggregate" data-aggregate={v2Aggregate}>{t("care.coverage.aggregate_label")}: <strong>{t(`care.v2.aggregate.${v2Aggregate}`)}</strong> · {v2Coverage?.rule_version}</p>
                      {v2EmptyFallback && coverage && (
                        <div>
                          {(["VISION", "IMU"] as const).map((m) => (
                            <p key={m} data-testid={`coverage-${m}`}> {t(`care.modality.${m}`)}: <span data-testid={`coverage-${m}-state`}>{t(`care.coverage.${coverage.modalities[m].state}`)}</span> {coverage.modalities[m].reasons.join(", ")}</p>
                          ))}
                        </div>
                      )}
                      {v2Coverage?.coverage.map((c) => (
                        <p key={`${c.device_id}|${c.sensor}`} data-testid={`coverage-v2-${c.sensor}`}>
                          {humanDevice(c.device_kind, t)} · {humanSensor(c.sensor, t)}: <span data-testid={`coverage-v2-${c.sensor}-state`} data-state={c.state}>{t(`care.v2.state.${c.state}`)}</span> <span data-testid={`coverage-v2-${c.sensor}-ago`}>{c.age_s === null ? t("platform.sensors.no_signal") : c.age_s < 60 ? t("time.now") : t("time.min_ago", { n: Math.round(c.age_s / 60) })}</span>
                        </p>
                      ))}
                      <p data-testid="coverage-v2-no-signal">{t("care.coverage.v2_no_signal")}</p>
                      <DeviceCoverageCard coverage={v2Coverage} />
                    </>
                  ) : coverage ? (
                    <>
                      {coverage.overall === "NO_COVERAGE" && <p data-testid="no-coverage">{t("care.coverage.none")}</p>}
                      {(["VISION", "IMU"] as const).length > 0 && (["VISION", "IMU"] as const).map((m) => (
                        <p key={m} data-testid={`coverage-${m}`}> {t(`care.modality.${m}`)}: <span data-testid={`coverage-${m}-state`}>{t(`care.coverage.${coverage.modalities[m].state}`)}</span></p>
                      ))}
                    </>
                  ) : null}
                </div>
                <div data-testid="v2-events">
                  <h3>{t("care.v2.events.title")}</h3>
                  {v2Events.length === 0 ? <p>{t("care.v2.events.empty")}</p> : (
                    <ul>{v2Events.map((ev) => (
                      <li key={ev.event_id} data-testid="v2-event-item"><code>{ev.event_id}</code> · {ev.kind} · {ev.device_id} ({ev.device_kind}, {ev.body_position}) · <InputModeBadge mode={ev.input_mode as "LIVE" | "REPLAY" | "SYNTHETIC"} /></li>
                    ))}</ul>
                  )}
                </div>
                <h3>{t("care.v2.coverage.title")} · {t("nav.session.current", { name: session.subject_ref })}</h3>
                <ul>
                  {(incidentsList(incidents)).map((inc) => (
                    <li key={inc.incident_id} data-testid="incident" data-status={inc.status}>
                      <code>{inc.incident_id}</code> · status {inc.status} · motivo bruto: <code>{inc.reasons.join(", ")}</code> · regra <code>{inc.rule_version}</code> · Entrega de alerta: {inc.delivery_status === "NOT_APPLICABLE" ? "NOT_APPLICABLE" : inc.delivery_status} · cobertura no momento: {JSON.stringify(inc.coverage_snapshot)}
                      {" "}<a href={`/incidents/${encodeURIComponent(inc.incident_id)}`}>{t("care.incident.page_link")}</a>
                    </li>
                  ))}
                </ul>
                <p>Cobertura v1: {coverage ? JSON.stringify({ overall: coverage.overall, modalities: coverage.modalities, evaluated_at: coverage.evaluated_at }) : "—"}</p>
                <p>Heartbeats v2: {v2Coverage ? `${v2Coverage.aggregate} · ${v2Coverage.rule_version} · ${v2Coverage.evaluated_at}` : "—"}</p>
                <p>Trends: {v2Mobility ? `${v2Mobility.rule_version} · janelas=${v2Mobility.windows.length}` : "—"}</p>
              </TechnicalDetails>
            </div>
          </>
        )}
        <PlatformFooter />
      </main>
    </div>
  );
}

function incidentsList(incidents: Incident[] | null): Incident[] {
  return incidents ?? [];
}
