/** rc23: Diário da Dona Cleusa no layout largo do painel de referência (dados reais da sessão). */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  acknowledgeIncident,
  ApiError,
  ensureSession,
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
import { SensorModal } from "../ui/SensorModal";
import { TechnicalDetails } from "../ui/TechnicalDetails";
import { PlatformFooter } from "./PlatformFooter";
import { PlatformHeader } from "./PlatformHeader";
import {
  dayCategories,
  dayIncidents,
  dayKey,
  dayMobility,
  dayNumber,
  dayTitleFull,
  FILTERS,
  filterCounts,
  incidentSourceKey,
  isHelpIncident,
  mobilityRows,
  shiftDate,
  todayKey,
  weekDays,
  weekRangeLabel,
  weekdayShort,
  type DiaryFilter,
} from "./analytics";
import { alertTitleKey } from "./diary";
import { humanDevice, humanSensor } from "./human";
import "./platform.css";

const STALE_MS = 35_000;
const BACKOFF_MAX_MS = 15_000;
const V12_UX = import.meta.env.VITE_V12_UX === "1";
type Conn = "connecting" | "live" | "down";

const FILTER_META: Record<DiaryFilter, { label: string; dot: string; active: string }> = {
  all: { label: "platform.filter.all", dot: "bg-ink", active: "bg-ink text-white" },
  alerts: { label: "platform.filter.alerts", dot: "bg-urgent", active: "bg-urgent text-white" },
  help: { label: "platform.filter.help", dot: "bg-pending", active: "bg-pending-soft text-pending ring-2 ring-pending/40" },
  nocov: { label: "platform.filter.nocov", dot: "bg-ink-muted", active: "bg-paper text-ink ring-2 ring-ink-muted/40" },
  mobility: { label: "platform.filter.mobility", dot: "bg-primary-strong", active: "bg-primary-soft text-primary-strong ring-2 ring-primary-strong/40" },
};

export function PlatformCarePage() {
  const { t, lang } = useI18n();
  const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString(lang === "en" ? "en-US" : "pt-BR", { hour: "2-digit", minute: "2-digit", hour12: false });
  const fmtFull = (iso: string) => new Date(iso).toLocaleString(lang === "en" ? "en-US" : "pt-BR", { hour12: false });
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
  const today = todayKey();
  const [filter, setFilter] = useState<DiaryFilter>("all");
  const [weekEnd, setWeekEnd] = useState<string>(today);
  const [selectedDay, setSelectedDay] = useState<string>(today);
  const [dayView, setDayView] = useState<"list" | "timeline">("list");
  const receiptSent = useRef<Set<string>>(new Set());
  const lastEventAt = useRef(0);

  // rc27: /care sem sessão cria a sessão de teste automaticamente (fluxo landing → /care → incidente).
  useEffect(() => {
    if (session) return;
    let cancelled = false;
    ensureSession()
      .then((s) => {
        if (!cancelled) setSession(s);
      })
      .catch((e) => {
        if (!cancelled) setCommError(String((e as Error)?.message ?? e));
      });
    return () => {
      cancelled = true;
    };
  }, [session]);

  const upsertIncident = useCallback(
    (inc: Incident) =>
      setIncidents((prev) => {
        const rest = (prev ?? []).filter((i) => i.incident_id !== inc.incident_id);
        return [inc, ...rest].sort((a, b) => b.created_at.localeCompare(a.created_at));
      }),
    [],
  );
  const humanError = (e: unknown) => {
    const status = (e as { status?: number } | null)?.status;
    if (status === 429) return t("platform.error.transient");
    const raw = String((e as Error)?.message ?? e);
    if (/transição inválida/i.test(raw)) return t("care.error.transition");
    if (/sequence_reused/.test(raw)) return t("capture.error.sequence_reused");
    return raw;
  };
  const upsertIncidentRef = useRef(upsertIncident);
  upsertIncidentRef.current = upsertIncident;
  const maybeConfirm = useCallback(
    (inc: Incident) => {
      if (inc.status !== "ALERT_SENT" || receiptSent.current.has(inc.incident_id) || !session) return;
      receiptSent.current.add(inc.incident_id);
      sendReceipt(session, inc.incident_id)
        .then((updated) => upsertIncidentRef.current(updated))
        .catch((e) => {
          receiptSent.current.delete(inc.incident_id);
          setActionError(String((e as Error)?.message ?? e));
        });
    },
    [session],
  );

  const runAction = async (fn: () => Promise<Incident>, guard?: { status: string; target: string }): Promise<boolean> => {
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
    await runAction(() => requestManualHelp(session, "pedido manual de teste"));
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
                d.incidents.forEach(maybeConfirm);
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
                maybeConfirm(inc);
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
  }, [session, maybeConfirm, upsertIncident]);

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
  const incidentsReady = incidents !== null;
  const incidentsError = !incidentsReady && !ended && (commError !== null || conn === "down");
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
  const heroDot = heroState.kind === "ok" ? "#1b6b4a" : heroState.kind === "warn" ? "#8a5200" : heroState.kind === "alert" ? "#b42318" : "#45595e";

  const mobility = mobilityRows(v2Mobility);
  const days = weekDays(weekEnd);
  const counts = filterCounts(incidents ?? [], mobility, days);
  const dayIncs = dayIncidents(incidents ?? [], selectedDay, filter);
  const dayMob = dayMobility(mobility, selectedDay, filter);
  const dayTitle = dayTitleFull(selectedDay, today, lang);
  const weekAlerts = incidents?.filter((i) => days.includes(dayKey(i.created_at))).length ?? 0;
  const weekNocov = incidents?.filter((i) => days.includes(dayKey(i.created_at)) && Object.values(i.coverage_snapshot).some((v) => v !== "AVAILABLE")).length ?? 0;
  const canNext = weekEnd < today;
  const alertWord = (n: number) => t(n === 1 ? "platform.day.alert_singular" : "platform.day.alerts");
  const nocovWord = (n: number) => t(n === 1 ? "platform.week.nocov_one" : "platform.week.nocov_other");
  const sourceLabel = (inc: Incident) => t(`platform.source.${incidentSourceKey(inc)}`);
  const incidentTypeLabel = (inc: Incident) => (isHelpIncident(inc) ? t("platform.type.help") : t("platform.type.fall"));
  const incidentStateLabel = (inc: Incident) => (inc.status === "RESOLVED" ? t("care.status.RESOLVED") : inc.status === "ACKNOWLEDGED" ? t("platform.alert.acknowledged") : t(alertTitleKey(inc)));

  const itemsForDay = [
    ...dayIncs.map((inc) => ({ kind: "incident" as const, at: inc.created_at, inc })),
    ...dayMob.map((m) => ({ kind: "mobility" as const, at: m.at, mob: m })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  return (
    <div className="fg-app min-h-screen bg-white text-ink">
      <a className="skip-link" href="#conteudo">{t("skip")}</a>
      <PlatformHeader session={session} v2Coverage={v2Coverage} onHelp={() => void askHelp()} onReset={() => void restart()} active="care" />
      <main id="conteudo" tabIndex={-1} className="mx-auto flex max-w-[1440px] flex-col gap-7 px-4 pt-6 pb-14 md:gap-8 md:px-16 md:pt-8">
        {!session ? (
          <p data-testid="no-session" className="fg-section-card">
            {t("care.no_session.before")}<a href="/spike.html">{t("care.no_session.link")}</a>{t("care.no_session.after")}
          </p>
        ) : (
          <>
            <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between md:gap-10">
              <div className="flex max-w-[820px] flex-col gap-1.5">
                <h1 style={{ fontSize: "clamp(28px, 3vw, 32px)", lineHeight: 1.15, fontWeight: 600, letterSpacing: "-0.025em" }}>{t("platform.title")}</h1>
                <p className="fg-muted" data-testid="platform-person-note" style={{ fontSize: 13 }}>{t("platform.person.fictional")}</p>
                <p className="fg-muted">{t("platform.subtitle")}</p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <SensorModal session={session} label={t("platform.simulate_phone")} testId="care-simulate-phone" />
              </div>
            </div>

            <p className={`flex flex-wrap items-center gap-2 rounded-xl border border-rule px-3 py-2 text-[13px] ${heroState.kind === "ok" ? "bg-resolved-soft text-resolved" : heroState.kind === "warn" ? "bg-pending-soft text-pending" : heroState.kind === "alert" ? "bg-urgent-soft text-urgent" : "bg-paper text-ink-muted"}`} data-testid="care-state-sentence" role="status" aria-live="polite">
              <span aria-hidden="true" className="inline-block size-2.5 shrink-0 rounded-full" style={{ background: heroDot }} />
              <span>{t(heroState.key)}</span>
            </p>

            {actionError && (
              <p data-testid="action-error" role="alert" aria-live="assertive" className="fg-alert">⚠ {t("care.error.action", { error: actionError })}</p>
            )}
            {ended ? (
              <p data-testid="session-ended" role="alert" aria-live="assertive" className="fg-alert">⛔ {t("care.ended")}</p>
            ) : commError || conn === "down" ? (
              <p data-testid="comm-error" role="alert" aria-live="assertive" className="fg-alert">
                ⚠ {t("care.comm.error", { detail: commError ?? t("care.comm.reconnecting"), last: lastOk ? t("care.comm.last", { time: fmtFull(lastOk.toISOString()) }) : "" })}
              </p>
            ) : null}
            {coverageStale && <p className="fg-alert" role="alert" data-testid="coverage-stale">{t("platform.error.stale")}</p>}

            {!incidentsReady ? (
              incidentsError ? (
                <p data-testid="care-load-error" role="alert" aria-live="assertive" className="fg-alert">⚠ {t("platform.load_error")}</p>
              ) : (
                <p data-testid="care-loading" role="status" aria-live="polite" className="fg-section-card">{t("platform.loading")}</p>
              )
            ) : (
              <>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("platform.filter.all")}>
              {FILTERS.map((key) => {
                const meta = FILTER_META[key];
                const on = filter === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    data-testid={`diary-filter-${key}`}
                    onClick={() => setFilter(key)}
                    className={`inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-[14px] leading-[18px] font-medium transition ${on ? meta.active : "bg-paper text-ink hover:bg-rule"}`}
                    style={{ paddingInline: 14, paddingBlock: 8 }}
                  >
                    <span aria-hidden="true" className={`size-2 rounded-full ${on && (key === "all" || key === "alerts") ? "bg-white" : meta.dot}`} />
                    {t(meta.label)}
                    <span className={`text-[13px] font-semibold ${on && (key === "all" || key === "alerts") ? "text-white" : "text-ink-muted"}`} data-testid={`diary-filter-count-${key}`}>{counts[key]}</span>
                  </button>
                );
              })}
            </div>

            <section aria-label={t("platform.week.title")} className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <button type="button" aria-label={t("platform.week.prev")} data-testid="diary-week-prev" onClick={() => { const next = shiftDate(weekEnd, -7); setWeekEnd(next); setSelectedDay(next); }} className="flex size-8 items-center justify-center rounded-lg border border-rule text-ink hover:bg-paper">‹</button>
                  <span className="text-[16px] leading-[22px] font-semibold text-ink" data-testid="diary-week-range">{weekRangeLabel(weekEnd, lang)}</span>
                  <button type="button" aria-label={t("platform.week.next")} data-testid="diary-week-next" disabled={!canNext} onClick={() => { const next = shiftDate(weekEnd, 7) > today ? today : shiftDate(weekEnd, 7); setWeekEnd(next); setSelectedDay(next); }} className="flex size-8 items-center justify-center rounded-lg border border-rule text-ink hover:bg-paper disabled:opacity-30">›</button>
                </div>
                <span className="text-[13px] leading-4 text-ink-muted" data-testid="diary-week-caption">
                  {t("platform.week.caption", { alerts: weekAlerts, nocov: weekNocov, alertWord: alertWord(weekAlerts), nocovWord: nocovWord(weekNocov) })} · {t("platform.week.bar_caption")}
                </span>
              </div>
              <div className="-mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
                {days.map((d) => {
                  const cats = dayCategories(incidents ?? [], mobility, d);
                  const total = cats.alerts + cats.help + cats.mobility;
                  const alertsTotal = cats.alerts + cats.help;
                  const isToday = d === today;
                  const selected = d === selectedDay;
                  return (
                    <button
                      key={d}
                      type="button"
                      data-testid={`diary-day-${d}`}
                      aria-pressed={selected}
                      onClick={() => setSelectedDay(d)}
                      className={`flex min-w-[124px] flex-1 shrink-0 flex-col gap-1.5 rounded-2xl border px-4 py-3 text-left transition ${isToday ? "border-ink bg-ink text-white" : selected ? "border-primary-strong bg-primary-soft text-ink" : "border-rule bg-white text-ink hover:bg-paper"}`}
                    >
                      <span className="flex items-center justify-between gap-2 text-[12px] leading-4 font-semibold tracking-[0.06em]">
                        <span>{weekdayShort(d, lang)} {dayNumber(d)}</span>
                        {isToday && <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-ink">{t("platform.day.today")}</span>}
                      </span>
                      <span className="text-[32px] leading-9 font-bold" data-testid={`diary-day-count-${d}`}>{alertsTotal}</span>
                      <span className="text-[13px] leading-[18px] font-medium">{alertsTotal === 0 ? t("platform.day.no_alert") : alertWord(alertsTotal)}</span>
                      <span className="flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full bg-rule/40" aria-hidden="true" data-testid={`diary-day-bar-${d}`}>
                        {total > 0 && (
                          <>
                            {cats.alerts > 0 && <span className="bg-urgent" style={{ flex: cats.alerts }} />}
                            {cats.help > 0 && <span className="bg-pending" style={{ flex: cats.help }} />}
                            {cats.mobility > 0 && <span className="bg-primary-strong" style={{ flex: cats.mobility }} />}
                            {cats.nocov > 0 && <span className="bg-ink-muted" style={{ flex: cats.nocov }} />}
                          </>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="flex flex-col gap-5 border-t border-rule pt-6" data-testid="diary" aria-label={t("platform.title")}>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <h2 className="text-[20px] leading-[26px] font-semibold text-ink" data-testid="diary-day-title">{dayTitle}</h2>
                <div className="ml-auto flex gap-0.5 rounded-[10px] bg-paper p-[3px]" role="radiogroup" aria-label={t("platform.view.list")}>
                  <button type="button" role="radio" aria-checked={dayView === "list"} data-testid="diary-view-list" onClick={() => setDayView("list")} className={`rounded-lg px-3 py-1.5 text-[13px] leading-4 ${dayView === "list" ? "bg-white font-semibold text-ink shadow-sm" : "font-medium text-ink-muted"}`}>{t("platform.view.list")}</button>
                  <button type="button" role="radio" aria-checked={dayView === "timeline"} data-testid="diary-view-timeline" onClick={() => setDayView("timeline")} className={`rounded-lg px-3 py-1.5 text-[13px] leading-4 ${dayView === "timeline" ? "bg-white font-semibold text-ink shadow-sm" : "font-medium text-ink-muted"}`}>{t("platform.view.timeline")}</button>
                </div>
              </div>

              {activeInc && (
                <section className="rounded-2xl border border-urgent bg-urgent-soft p-4" data-testid="active-alert" aria-live="polite">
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
                      <button type="button" className="fg-btn fg-btn-secondary" data-testid="resolve-button" aria-expanded={resolveOpen === activeInc.incident_id} disabled={pendingAction} onClick={() => setResolveOpen((cur) => (cur === activeInc.incident_id ? null : activeInc.incident_id))}>{t("platform.resolve.open")}</button>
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
                          className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-rule bg-white px-3 py-2 text-[15px] text-ink"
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

              {itemsForDay.length === 0 ? (
                <div className="flex flex-col gap-3" data-testid="diary-empty-card">
                  <p className="text-[15px] text-ink-muted" data-testid="diary-empty">{t("platform.today.empty")}</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="fg-btn fg-btn-primary" data-testid="manual-help" disabled={pendingAction} onClick={() => void askHelp()}>{t("platform.menu.help")}</button>
                    <button type="button" className="fg-btn fg-btn-secondary" data-testid="care-reset-empty" onClick={() => void restart()}>{t("platform.menu.reset")}</button>
                  </div>
                </div>
              ) : (
                <ol className={dayView === "timeline" ? "flex flex-col gap-3 border-l-2 border-rule pl-4" : "flex flex-col gap-3"} data-testid="diary-entries">
                  {itemsForDay.map((it) =>
                    it.kind === "incident" ? (
                      <li key={`inc-${it.inc.incident_id}`} data-testid="diary-entry" className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-rule bg-white px-4 py-3">
                        <span className="w-12 shrink-0 text-[15px] leading-[22px] font-semibold text-ink">{fmtTime(it.at)}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[15px] leading-[22px] font-semibold text-ink">{incidentTypeLabel(it.inc)}</span>
                          <span className="block text-[13px] leading-[18px] text-ink-muted">{t("platform.source.label")} {sourceLabel(it.inc)} · {t("platform.state.label")} {incidentStateLabel(it.inc)}</span>
                        </span>
                        <span className={`rounded-full px-2.5 py-1 text-[12px] font-semibold ${it.inc.status === "RESOLVED" ? "bg-resolved-soft text-resolved" : it.inc.status === "ACKNOWLEDGED" ? "bg-primary-soft text-primary-strong" : "bg-pending-soft text-pending"}`}>{incidentStateLabel(it.inc)}</span>
                        <a className="fg-link text-[13px] font-semibold" data-testid="diary-entry-link" href={`/incidents/${encodeURIComponent(it.inc.incident_id)}`}>{t("platform.entry.open_incident")}</a>
                      </li>
                    ) : (
                      <li key={`mob-${it.mob.id}`} data-testid="diary-mobility-entry" className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-rule bg-white px-4 py-3">
                        <span className="w-12 shrink-0 text-[15px] leading-[22px] font-semibold text-ink">{fmtTime(it.at)}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[15px] leading-[22px] font-semibold text-ink">{t("platform.mobility.window_type")}</span>
                          <span className="block text-[13px] leading-[18px] text-ink-muted">{t("platform.source.label")} {humanDevice(it.mob.device_kind, t)} · {t("platform.mobility.candidate")}</span>
                        </span>
                        <InputModeBadge mode={it.mob.input_mode} />
                      </li>
                    ),
                  )}
                </ol>
              )}
            </section>

              </>
            )}
            <div id="mobilidade" className="mt-2">
              <MobilityTrendCard
                trends={v2Mobility}
                title={t("platform.mobility.title")}
                note={t("platform.mobility.note")}
                events={v2Events.filter((ev) => ev.kind === "GAIT_WINDOW_SUMMARY" || ev.kind === "ACTIVITY_SEGMENT")}
                testId="mobility-card"
              />
            </div>

            <div className="mt-4">
              <TechnicalDetails testId="care-tech">
                <p>Sessão: <code data-testid="session-id">{session.session_id}</code> · sujeito <code>{session.subject_ref}</code> · cuidador: {t("platform.chip.caregiver")}</p>
                <p data-testid="conn-state">
                  {conn === "live" ? t("care.conn.live") : t("care.conn.connecting")}
                  {lastOk ? t("care.conn.last", { time: fmtFull(lastOk.toISOString()) }) : ""}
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
                      {(["VISION", "IMU"] as const).map((m) => (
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
                  {(incidents ?? []).map((inc) => (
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
