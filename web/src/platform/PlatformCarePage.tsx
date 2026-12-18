/**
 * /care — painel do cuidador. Modo TESTE: nenhum contato real.
 *
 * - Incidentes da sessão de demo deste navegador em TEMPO REAL via SSE (PRD §8.5):
 *   snapshot ao conectar/reconectar, depois eventos. Sem polling.
 * - Conexão caiu ou sem heartbeat → "comunicação indisponível" e reconexão com backoff;
 *   a lista anterior fica marcada como possivelmente desatualizada (RF22), nunca vazia.
 * - "Nenhum incidente identificado" NÃO significa "pessoa segura" (PRD §10).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  acknowledgeIncident,
  ApiError,
  getIncidentSummary,
  getTimeline,
  getV2Coverage,
  getV2MobilityTrends,
  loadSession,
  requestManualHelp,
  resolveIncident,
  restartDemo,
  sendCheckIn,
  sendReceipt,
  type Coverage,
  type CoverageState,
  type DemoSession,
  type Incident,
  type IncidentSummary,
  type TimelineEntry,
  type V2Coverage,
  type V2EventInfo,
  type V2MobilityTrends,
} from "../api";
import { StreamError, streamSessionEvents } from "../sse";
import { useI18n } from "../i18n/useI18n";
import { DeviceCoverageCard } from "../ui/DeviceCoverageCard";
import { IncidentSummaryCard } from "../ui/IncidentSummaryCard";
import { InputModeBadge } from "../ui/InputModeBadge";
import { MobilityTrendCard } from "../ui/MobilityTrendCard";
import { PlatformFooter } from "./PlatformFooter";
import { PlatformHeader } from "./PlatformHeader";
import "./platform.css";
import { TechnicalDetails } from "../ui/TechnicalDetails";
import { humanDevice, humanSensor } from "./human";

/** Sem nenhum evento (nem heartbeat de 15 s) por este tempo → conexão considerada morta. */
const STALE_MS = 35_000;
const BACKOFF_MAX_MS = 15_000;
/** v1.2 (VITE_V12_UX=1): cobertura por dispositivo e eventos v1.2 no painel. */
const V12_UX = import.meta.env.VITE_V12_UX === "1";

type Conn = "connecting" | "live" | "down";

// Cor só reforça; o estado está sempre escrito (PRD §10: não depender só de cor).
const COVERAGE_STYLE: Record<CoverageState, { bg: string; fg: string; icon: string }> = {
  AVAILABLE: { bg: "var(--fg-ok-bg)", fg: "var(--fg-ok-text)", icon: "●" },
  DEGRADED: { bg: "var(--fg-warn-bg)", fg: "var(--fg-warn-text)", icon: "◐" },
  UNAVAILABLE: { bg: "var(--fg-alert-bg)", fg: "var(--fg-alert-text)", icon: "○" },
  UNKNOWN: { bg: "var(--fg-neutral-bg)", fg: "var(--fg-neutral-text)", icon: "?" },
};

export function PlatformCarePage() {
  const { t, lang } = useI18n();
  const fmt = (iso: string) => new Date(iso).toLocaleString(lang === "en" ? "en-US" : "pt-BR", { hour12: false });
  const relTime = (ageS: number | null | undefined) => {
    if (ageS === null || ageS === undefined || !Number.isFinite(ageS)) return t("time.no_signal");
    if (ageS < 60) return t("time.now");
    if (ageS < 3600) return t("time.min_ago", { n: Math.round(ageS / 60) });
    if (ageS < 86400) return t("time.h_ago", { n: Math.round(ageS / 3600) });
    return t("time.days_ago", { n: Math.round(ageS / 86400) });
  };
  const plainStep = (e: TimelineEntry): string => {
    if (e.type === "EVIDENCE" && e.evidence) {
      const src = String(e.evidence.source);
      const srcKey = src === "VISION" ? "camera" : src === "IMU" ? "motion" : "other";
      return t("plain.evidence", { source: t(`plain.evidence.${srcKey}`) });
    }
    if (e.type === "FUSION") return t("plain.fusion");
    const to = e.to_status ?? "";
    const key = ["CANDIDATE", "CHECK_IN", "ALERT_PENDING", "ALERT_SENT", "RECEIVED", "ACKNOWLEDGED", "RESOLVED"].includes(to)
      ? `plain.${to.toLowerCase()}`
      : "plain.other";
    return key === "plain.other" ? t(key, { status: t(`care.status.${to}`) }) : t(key);
  };
  const [session, setSession] = useState<DemoSession | null>(() => loadSession());
  const [restarting, setRestarting] = useState(false);
  const [incidents, setIncidents] = useState<Incident[] | null>(null);
  const [commError, setCommError] = useState<string | null>(null);
  const [conn, setConn] = useState<Conn>("connecting");
  const [lastOk, setLastOk] = useState<Date | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [timeline, setTimeline] = useState<TimelineEntry[] | null>(null);
  const [summary, setSummary] = useState<IncidentSummary | null>(null);
  const [ended, setEnded] = useState(false);
  const [coverage, setCoverage] = useState<Coverage | null>(null);
  const [v2Coverage, setV2Coverage] = useState<V2Coverage | null>(null);
  const [v2Events, setV2Events] = useState<V2EventInfo[]>([]);
  const [v2Mobility, setV2Mobility] = useState<V2MobilityTrends | null>(null);
  const [mobilityRefresh, setMobilityRefresh] = useState(0);
  const [actionError, setActionError] = useState<string | null>(null);
  const [resolveReasons, setResolveReasons] = useState<Record<string, string>>({});
  const [coverageStale, setCoverageStale] = useState(false);
  const [diaryFilter, setDiaryFilter] = useState<"all" | "alerts" | "nocov" | "help">("all");
  const [selectedDay, setSelectedDay] = useState<string>(() => new Date().toISOString().slice(0, 10));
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

  // RF17: "recebido" só após confirmação técnica. O painel confirma ao receber o alerta pelo stream.
  const maybeConfirmReceipt = useCallback(
    (inc: Incident) => {
      if (inc.status !== "ALERT_SENT" || receiptSent.current.has(inc.incident_id) || !session) return;
      receiptSent.current.add(inc.incident_id);
      sendReceipt(session, inc.incident_id)
        .then((updated) => upsertIncident(updated))
        .catch((e) => {
          receiptSent.current.delete(inc.incident_id);
          setActionError(t("care.error.receipt", { error: String((e as Error).message) }));
        });
    },
    [session, upsertIncident, t],
  );

  const runAction = async (fn: () => Promise<Incident>) => {
    setActionError(null);
    try {
      const updated = await fn();
      upsertIncident(updated);
    } catch (e) {
      setActionError(humanError(e));
    }
  };

  const restart = async () => {
    if (!confirm(t("care.confirm.restart"))) return;
    setRestarting(true);
    try {
      const s = await restartDemo(session);
      setIncidents(null);
      setSelected(null);
      setTimeline(null);
      setEnded(false);
      setSession(s);
    } catch (e) {
      setCommError(t("care.error.restart", { error: String((e as Error).message) }));
    } finally {
      setRestarting(false);
    }
  };

  // Stream SSE com reconexão (backoff exponencial) e watchdog de heartbeat.
  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    let ctrl: AbortController | null = null;
    let attempt = 0;
    const watchdog = setInterval(() => {
      if (ctrl && lastEventAt.current && Date.now() - lastEventAt.current > STALE_MS) ctrl.abort(); // conexão morta
    }, 5_000);
    // O navegador avisa que ficou offline: derruba já, sem esperar o watchdog (RF22).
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
                if (V12_UX && session) {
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
                  if (ev.kind === "GAIT_WINDOW_SUMMARY") setMobilityRefresh((n) => n + 1);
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
          setCommError(ctrl?.signal.aborted ? "conexão perdida" : String((e as Error).message || e));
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
    return () => {
      cancelled = true;
    };
  }, [session]);

  useEffect(() => {
    if (!V12_UX || !session) return;
    let cancelled = false;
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
  }, [session, mobilityRefresh]);

  useEffect(() => {
    if (!session || !selected) return;
    let cancelled = false;
    getTimeline(session, selected)
      .then((r) => {
        if (!cancelled) setTimeline(r.timeline);
      })
      .catch((e) => setCommError(String((e as Error).message)));
    // Resumo determinístico é acessório: falha não derruba a timeline nem o painel.
    getIncidentSummary(session, selected, lang)
      .then((s) => {
        if (!cancelled) setSummary(s);
      })
      .catch(() => {
        if (!cancelled) setSummary(null);
      });
    return () => {
      cancelled = true;
    };
  }, [session, selected, incidents, lang]);

  const useV2Main = V12_UX && v2Coverage !== null;
  const v2EmptyFallback = useV2Main && v2Coverage.coverage.length === 0 && !!coverage;
  const v2Aggregate: string = v2EmptyFallback && v2Coverage
    ? coverage!.overall === "COVERED"
      ? "AVAILABLE"
      : coverage!.overall === "PARTIAL"
        ? "DEGRADED"
        : "NO_COVERAGE"
    : (v2Coverage?.aggregate ?? "NO_COVERAGE");
  const activeIncident = (incidents ?? []).find((i) => i.status !== "RESOLVED");
  const heroState: { kind: "ok" | "warn" | "alert" | "neutral"; key: string } = ended
    ? { kind: "alert", key: "care.state.ended" }
    : commError || conn === "down"
      ? { kind: "warn", key: "care.state.offline" }
      : activeIncident
        ? { kind: "warn", key: "care.state.incident_active" }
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

  const humanError = (e: unknown) => {
    const status = (e as { status?: number } | null)?.status;
    if (status === 429) return t("platform.error.transient");
    return String((e as Error)?.message ?? e);
  };
  const dayKey = (iso: string) => {
    const d = new Date(iso);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const todayKey = dayKey(new Date().toISOString());
  const dayList = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    return dayKey(d.toISOString());
  });
  const isHelp = (inc: Incident) => inc.reasons.some((r) => r.includes("manual_help") || r.startsWith("user:"));
  const isNoCov = (inc: Incident) => Object.values(inc.coverage_snapshot).some((v) => v !== "AVAILABLE");
  const weekIncidents = (incidents ?? []).filter((inc) => dayList.includes(dayKey(inc.created_at)));
  const counts = {
    all: weekIncidents.length,
    alerts: weekIncidents.filter((i) => !isHelp(i)).length,
    nocov: weekIncidents.filter((i) => isNoCov(i)).length,
    help: weekIncidents.filter((i) => isHelp(i)).length,
  };
  const dayIncidents = (incidents ?? [])
    .filter((inc) => dayKey(inc.created_at) === selectedDay)
    .filter((inc) => (diaryFilter === "all" ? true : diaryFilter === "alerts" ? !isHelp(inc) : diaryFilter === "nocov" ? isNoCov(inc) : isHelp(inc)));
  const dayTitle = (k: string) => (k === todayKey ? t("platform.day.today") : k === dayKey(new Date(Date.now() - 86400000).toISOString()) ? t("platform.day.yesterday") : k);
  const weekAlerts = counts.alerts;
  const weekNoCov = counts.nocov;
  const activeInc = (incidents ?? []).find((i) => i.status !== "RESOLVED");
  return (
    <div className="fg-app min-h-screen bg-paper text-ink">
      <a className="skip-link" href="#conteudo">{t("skip")}</a>
      <PlatformHeader session={session} v2Coverage={v2Coverage} />
      <main id="conteudo" tabIndex={-1} className="fg-page" style={{ maxWidth: 1180 }}>
        <div role="status" aria-live="polite" className="fg-banner">{t("banner.test")}</div>
        <h1>{t("platform.title")}</h1>
        <p className="fg-muted">{t("platform.subtitle")}</p>
        {session && (
          <p className={`fg-state-hero ${heroState.kind}`} data-testid="care-state-sentence" role="status" aria-live="polite">
            <span aria-hidden="true">{heroState.kind === "ok" ? "●" : heroState.kind === "warn" ? "◐" : heroState.kind === "alert" ? "⛔" : "?"}</span>
            <span>{t(heroState.key)}</span>
          </p>
        )}

        {session && activeInc && (
          <section className="mt-4 rounded-2xl border border-urgent bg-urgent-soft p-4" data-testid="active-alert" aria-live="polite">
            <p className="text-[12px] font-semibold tracking-[0.08em] text-urgent uppercase">{t("platform.alert.active")}</p>
            <p className="mt-1 text-[18px] font-bold text-ink">{t(`care.status.${activeInc.status}`)}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {activeInc.status === "CHECK_IN" && (
                <>
                  <button type="button" className="fg-btn fg-btn-secondary" data-testid="active-checkin-ok" onClick={() => runAction(() => sendCheckIn(session, activeInc.incident_id, "ok"))}>{t("care.checkin.ok")}</button>
                  <button type="button" className="fg-btn fg-btn-primary" data-testid="active-checkin-help" onClick={() => runAction(() => sendCheckIn(session, activeInc.incident_id, "need_help"))}>{t("care.checkin.help")}</button>
                </>
              )}
              {activeInc.status === "RECEIVED" && (
                <button type="button" className="fg-btn fg-btn-primary" data-testid="active-ack" onClick={() => runAction(() => acknowledgeIncident(session, activeInc.incident_id))}>{t("care.ack")}</button>
              )}
              <input
                data-testid="active-resolve-reason"
                aria-label={t("care.resolve.aria", { id: activeInc.incident_id })}
                placeholder={t("care.resolve.placeholder")}
                value={resolveReasons[`active-${activeInc.incident_id}`] ?? ""}
                onChange={(e) => setResolveReasons((r) => ({ ...r, [`active-${activeInc.incident_id}`]: e.target.value }))}
              />
              <button
                type="button"
                className="fg-btn fg-btn-primary"
                data-testid="active-resolve"
                disabled={!(resolveReasons[`active-${activeInc.incident_id}`] ?? "").trim()}
                onClick={() => runAction(() => resolveIncident(session, activeInc.incident_id, (resolveReasons[`active-${activeInc.incident_id}`] ?? "").trim()))}
              >
                {t("care.resolve.button")}
              </button>
              <a className="fg-link" href={`/incidents/${encodeURIComponent(activeInc.incident_id)}`}>{t("care.incident.page_link")}</a>
            </div>
          </section>
        )}

        {session && (
          <section className="mt-6" data-testid="diary" aria-label={t("platform.title")}>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("platform.filter.all")}>
              {([
                ["all", "platform.filter.all", counts.all],
                ["alerts", "platform.filter.alerts", counts.alerts],
                ["nocov", "platform.filter.nocov", counts.nocov],
                ["help", "platform.filter.help", counts.help],
              ] as const).map(([key, labelKey, n]) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={diaryFilter === key}
                  data-testid={`diary-filter-${key}`}
                  onClick={() => setDiaryFilter(key)}
                  className={diaryFilter === key ? "rounded-full bg-primary-strong px-3.5 py-2 text-[14px] font-semibold text-white" : "rounded-full border border-rule bg-white px-3.5 py-2 text-[14px] font-medium text-ink"}
                >
                  {t(labelKey)} <span className="opacity-80">{n}</span>
                </button>
              ))}
            </div>
            <div className="mt-5">
              <h2 className="text-[20px] font-semibold text-ink">{t("platform.week.title")}</h2>
              <p className="text-[13px] text-ink-muted">{t("platform.week.caption", { alerts: weekAlerts, nocov: weekNoCov })}</p>
              <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
                {dayList.map((d) => {
                  const incs = (incidents ?? []).filter((inc) => dayKey(inc.created_at) === d);
                  const alertsN = incs.filter((i) => !isHelp(i)).length;
                  const nocovN = incs.filter((i) => isNoCov(i)).length;
                  const isToday = d === todayKey;
                  const selected = d === selectedDay;
                  return (
                    <button
                      key={d}
                      type="button"
                      data-testid={`diary-day-${d}`}
                      aria-pressed={selected}
                      onClick={() => setSelectedDay(d)}
                      className={`min-w-[112px] rounded-xl border px-3 py-2 text-left ${selected ? "border-primary-strong bg-primary-strong text-white" : isToday ? "border-primary-strong bg-white text-ink" : "border-rule bg-white text-ink"}`}
                    >
                      <span className="block text-[12px] font-semibold">{isToday ? t("platform.day.today") : d.slice(5)}</span>
                      <span className="block text-[20px] font-bold leading-6">{alertsN} <span className="text-[12px] font-normal">{t("platform.day.alerts")}</span></span>
                      <span className="block text-[12px]">{nocovN} {t("platform.day.nocov")}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="mt-6 border-t border-rule pt-5">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-[20px] font-semibold text-ink">{dayTitle(selectedDay)}</h2>
                <div className="ml-auto flex gap-1 rounded-lg bg-white p-1 ring-1 ring-rule" role="radiogroup" aria-label={t("platform.view.list")}>
                  <button type="button" role="radio" aria-checked={dayView === "list"} data-testid="diary-view-list" onClick={() => setDayView("list")} className={dayView === "list" ? "rounded-md bg-primary-strong px-3 py-1 text-[13px] font-semibold text-white" : "rounded-md px-3 py-1 text-[13px] text-ink"}>{t("platform.view.list")}</button>
                  <button type="button" role="radio" aria-checked={dayView === "timeline"} data-testid="diary-view-timeline" onClick={() => setDayView("timeline")} className={dayView === "timeline" ? "rounded-md bg-primary-strong px-3 py-1 text-[13px] font-semibold text-white" : "rounded-md px-3 py-1 text-[13px] text-ink"}>{t("platform.view.timeline")}</button>
                </div>
              </div>
              {dayIncidents.length === 0 ? (
                <p className="mt-3 text-[15px] text-ink-muted" data-testid="diary-empty">{selectedDay === todayKey ? t("platform.today.empty") : t("platform.today.empty")}</p>
              ) : (
                <ol className={dayView === "timeline" ? "mt-4 flex flex-col gap-3 border-l-2 border-rule pl-4" : "mt-4 flex flex-col gap-3"} data-testid="diary-entries">
                  {dayIncidents.map((inc) => (
                    <li key={inc.incident_id} data-testid="diary-entry" className="rounded-xl border border-rule bg-white p-3">
                      <a href={`/incidents/${encodeURIComponent(inc.incident_id)}`} className="flex flex-wrap items-center gap-2 text-[15px] text-ink">
                        <span className="font-semibold">{fmt(inc.created_at)}</span>
                        <span className={`rounded-full px-2 py-0.5 text-[12px] font-semibold ${inc.status === "RESOLVED" ? "bg-resolved-soft text-resolved" : inc.status === "CHECK_IN" || inc.status === "ALERT_SENT" ? "bg-pending-soft text-pending" : "bg-primary-soft text-primary-strong"}`}>{t(`care.status.${inc.status}`)}</span>
                        <span className="text-ink-muted">{isHelp(inc) ? t("platform.filter.help") : t("platform.filter.alerts")}</span>
                      </a>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </section>
        )}

        {!session ? (
          <p data-testid="no-session" className="fg-section-card">
            {t("care.no_session.before")}
            <a href="/spike.html">{t("care.no_session.link")}</a>
            {t("care.no_session.after")}
          </p>
        ) : (
          <>
            <section className="fg-section-card" aria-label={t("care.session.aria")}>
              <p className="fg-muted" style={{ fontSize: 13, margin: 0 }}>
                {t("care.session.prefix")} <code data-testid="session-id">{session.session_id}</code> ·{" "}
                {t("care.person.fictional")} · {t("care.caregiver.fictional")}
              </p>
              <div className="fg-demo-actions">
                <button type="button" className="fg-btn fg-btn-secondary" onClick={restart} disabled={restarting}>
                  {t("care.reset")}
                </button>
                <button
                  type="button"
                  data-testid="manual-help"
                  className="fg-btn fg-btn-danger"
                  onClick={() => runAction(() => requestManualHelp(session, "pedido manual de teste"))}
                >
                  <span aria-hidden="true">⚠</span> {t("care.manual")}
                </button>
              </div>
            </section>

            {actionError && (
              <p data-testid="action-error" role="alert" aria-live="assertive" className="fg-alert">
                <span aria-hidden="true">⚠</span> {t("care.error.action", { error: actionError ?? "" })}
              </p>
            )}

            {ended ? (
              <p data-testid="session-ended" role="alert" aria-live="assertive" className="fg-alert">
                <span aria-hidden="true">⛔</span> {t("care.ended")}
              </p>
            ) : commError || conn === "down" ? (
              <p data-testid="comm-error" role="alert" aria-live="assertive" className="fg-alert">
                <span aria-hidden="true">⚠</span>{" "}
                {t("care.comm.error", {
                  detail: commError ?? t("care.comm.reconnecting"),
                  last: lastOk ? t("care.comm.last", { time: fmt(lastOk.toISOString()) }) : "",
                })}
              </p>
            ) : (
              <p data-testid="conn-state" className="fg-muted" style={{ fontSize: 12 }}>
                {conn === "live" ? t("care.conn.live") : t("care.conn.connecting")}
                {lastOk ? t("care.conn.last", { time: fmt(lastOk.toISOString()) }) : ""}
              </p>
            )}

            {coverageStale && (
              <p className="fg-alert" role="alert" data-testid="coverage-stale">{t("platform.error.stale")}</p>
            )}
            {useV2Main ? (
              <section aria-label={t("care.coverage.title")} aria-live="polite" data-testid="coverage" className="fg-section">
                <h2>{t("care.coverage.title")}</h2>
                {!v2Coverage ? (
                  <p className="fg-muted" data-testid="coverage-v2-waiting">
                    {t("care.coverage.v2_waiting")}
                  </p>
                ) : (
                  <>
                    {v2Aggregate === "NO_COVERAGE" && (
                      <p data-testid="no-coverage" role="alert" aria-live="assertive" className="fg-alert-strong">
                        <span aria-hidden="true">⛔</span> {t("care.coverage.none")}
                      </p>
                    )}
                    <p data-testid="coverage-v2-aggregate" data-aggregate={v2Aggregate}>
                      {t("care.coverage.aggregate_label")}:{" "}
                      <strong>{t(`care.v2.aggregate.${v2Aggregate}`)}</strong>{" "}
                      <span className="fg-muted" style={{ fontSize: 12 }}>
                        {t("care.v2.coverage.rule")} <code>{v2Coverage.rule_version}</code>
                      </span>
                    </p>
                    {v2Coverage.coverage.length === 0 && coverage && (
                      <div className="fg-coverage-grid">
                        {(["VISION", "IMU"] as const).map((m) => {
                          const c = coverage.modalities[m];
                          const st = COVERAGE_STYLE[c.state];
                          return (
                            <div
                              key={`v1fallback-${m}`}
                              data-testid={`coverage-${m}`}
                              className="fg-coverage-tile"
                              style={{ background: st.bg, color: st.fg }}
                            >
                              <div style={{ fontWeight: 700 }}>
                                <span aria-hidden="true">{st.icon}</span> {t(`care.modality.${m}`)}:{" "}
                                <span data-testid={`coverage-${m}-state`}>{t(`care.coverage.${c.state}`)}</span>
                              </div>
                              <div style={{ fontSize: 12 }}>
                                {c.state === "UNKNOWN"
                                  ? t("care.coverage.unknown_desc")
                                  : relTime(c.age_s)}
                                {c.reasons.length > 0 && c.state !== "UNKNOWN" && (
                                  <>
                                    {t("care.coverage.reason")}<code>{c.reasons.join(", ")}</code>
                                  </>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                    {v2Coverage.coverage.length > 0 && (
                      <div className="fg-coverage-grid">
                        {v2Coverage.coverage.map((c) => {
                          const st = COVERAGE_STYLE[(c.state === "NOT_SUPPORTED" ? "UNKNOWN" : c.state) as CoverageState];
                          return (
                            <div
                              key={`${c.device_id}|${c.sensor}|${c.body_position}`}
                              data-testid={`coverage-v2-${c.sensor}`}
                              className="fg-coverage-tile"
                              style={{ background: st.bg, color: st.fg }}
                            >
                              <div style={{ fontWeight: 700 }}>
                                <span aria-hidden="true">{st.icon}</span> {humanSensor(c.sensor, t)} · {humanDevice(c.device_kind, t)}:{" "}
                                <span data-testid={`coverage-v2-${c.sensor}-state`} data-state={c.state}>
                                  {t(`care.v2.state.${c.state}`)}
                                </span>
                              </div>
                              <div style={{ fontSize: 12 }} data-testid={`coverage-v2-${c.sensor}-ago`}>
                                {relTime(c.age_s)}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                    <p className="fg-muted" style={{ fontSize: 11, margin: "6px 0 0" }} data-testid="coverage-v2-no-signal">
                      {t("care.coverage.v2_no_signal")}
                    </p>
                    <TechnicalDetails testId="coverage-tech">
                      <p>{t("care.tech.edge")}</p>
                      <p>{t("mode.explain")}</p>
                      <p>coverage-rules-v2 · {v2Coverage.evaluated_at}</p>
                      <ul>
                        {v2Coverage.coverage.map((c) => (
                          <li key={`tech|${c.device_id}|${c.sensor}|${c.body_position}`}>
                            <code>{c.device_id}</code> · {c.device_kind} · {c.sensor} · {c.body_position} · {c.state} · age_s={String(c.age_s)} · {c.rule_version}
                          </li>
                        ))}
                      </ul>
                    </TechnicalDetails>
                  </>
                )}
              </section>
            ) : coverage ? (
              <section aria-label={t("care.coverage.title")} aria-live="polite" data-testid="coverage" className="fg-section">
                <h2>{t("care.coverage.title")}</h2>
                {coverage.overall === "NO_COVERAGE" && (
                  <p data-testid="no-coverage" role="alert" aria-live="assertive" className="fg-alert-strong">
                    <span aria-hidden="true">⛔</span> {t("care.coverage.none")}
                  </p>
                )}
                <div className="fg-coverage-grid">
                  {(["VISION", "IMU"] as const).map((m) => {
                    const c = coverage.modalities[m];
                    const st = COVERAGE_STYLE[c.state];
                    return (
                      <div
                        key={m}
                        data-testid={`coverage-${m}`}
                        className="fg-coverage-tile"
                        style={{ background: st.bg, color: st.fg }}
                      >
                        <div style={{ fontWeight: 700 }}>
                          <span aria-hidden="true">{st.icon}</span> {t(`care.modality.${m}`)}:{" "}
                          <span data-testid={`coverage-${m}-state`}>{t(`care.coverage.${c.state}`)}</span>
                        </div>
                        <div style={{ fontSize: 12 }}>
                          {c.state === "UNKNOWN"
                            ? t("care.coverage.unknown_desc")
                            : t("care.coverage.last_signal", {
                                time: new Date(
                                  new Date(coverage.evaluated_at).getTime() - (c.age_s ?? 0) * 1000,
                                ).toLocaleTimeString(lang === "en" ? "en-US" : "pt-BR", { hour12: false }),
                                mode: c.input_mode ?? "",
                              })}
                          {c.reasons.length > 0 && c.state !== "UNKNOWN" && (
                            <>
                              {t("care.coverage.reason")}<code>{c.reasons.join(", ")}</code>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <p className="fg-muted" style={{ fontSize: 11, margin: "6px 0 0" }}>
                  {t("care.coverage.policy", {
                    rules: coverage.policy.rules_version,
                    stale: coverage.policy.stale_after_s,
                    unavailable: coverage.policy.unavailable_after_s,
                  })}
                </p>
              </section>
            ) : V12_UX ? (
              <section aria-label={t("care.coverage.title")} aria-live="polite" data-testid="coverage" className="fg-section">
                <h2>{t("care.coverage.title")}</h2>
                <p className="fg-muted" data-testid="coverage-v2-waiting">
                  {t("care.coverage.v2_waiting")}
                </p>
              </section>
            ) : null}

            {V12_UX && session && (
              <>
                <DeviceCoverageCard coverage={v2Coverage} />
                <MobilityTrendCard trends={v2Mobility} />
                <section className="fg-section-card" data-testid="v2-events" aria-label={t("care.v2.events.title")}>
                  <h3 className="fg-card-title">{t("care.v2.events.title")}</h3>
                  {v2Events.length === 0 ? (
                    <p className="fg-muted">{t("care.v2.events.empty")}</p>
                  ) : (
                    <ul style={{ margin: 0, paddingLeft: 20 }}>
                      {v2Events.map((ev) => (
                        <li key={ev.event_id} data-testid="v2-event-item">
                          <code>{ev.event_id}</code> · {ev.kind} · {ev.device_id} ({ev.device_kind}, {ev.body_position}) ·{" "}
                          {ev.source && ev.source_id ? <>{ev.source}/{ev.source_id} · </> : null}
                          <InputModeBadge mode={ev.input_mode as "LIVE" | "REPLAY" | "SYNTHETIC"} />
                          {ev.incident_id ? <> · <code>{ev.incident_id}</code></> : null}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </>
            )}

            {incidents === null ? (
              <p>{t("care.loading")}</p>
            ) : incidents.length === 0 ? (
              <p data-testid="no-incidents" className="fg-section-card">
                {t("care.no_incidents.before")}
                <strong>{t("care.no_incidents.strong")}</strong>
                {t("care.no_incidents.after")}
              </p>
            ) : (
              <ul className="fg-incident-list">
                {incidents.map((inc) => (
                  <li key={inc.incident_id} data-testid="incident" className="fg-incident-card">
                    <div className="fg-incident-head">
                      <span aria-hidden="true" className="fg-incident-icon">⚠</span>
                      <div>
                        <div style={{ fontSize: 18, fontWeight: 700 }}>
                          <span data-testid="incident-status" data-status={inc.status}>
                            {t(`care.status.${inc.status}`)}
                          </span>
                        </div>
                        <a data-testid="incident-page-link" href={`/incidents/${encodeURIComponent(inc.incident_id)}`}>
                          {t("care.incident.page_link")}
                        </a>
                      </div>
                    </div>
                    <div className="fg-incident-meta">
                      <span>{t("care.incident.created", { time: fmt(inc.created_at) })}</span>
                      <span>
                        {t("care.incident.reason")}<code>{inc.reasons.join(", ")}</code>
                      </span>
                      <span>
                        {t("care.incident.rule")}<code>{inc.rule_version}</code>
                      </span>
                    </div>
                    <div className="fg-incident-meta">
                      <span>
                        {t("care.incident.coverage")}
                        {Object.entries(inc.coverage_snapshot).map(([k, v]) => (
                          <span key={k} style={{ marginRight: 8 }}>
                            {k}: <strong>{v === "UNKNOWN" ? t("care.coverage.UNKNOWN") : t(`care.coverage.${v}`)}</strong>
                          </span>
                        ))}
                      </span>
                      <span>
                        {t("care.incident.delivery")}
                        <strong>
                          {inc.delivery_status === "NOT_APPLICABLE"
                            ? t("care.incident.delivery.none")
                            : inc.delivery_status}
                        </strong>
                      </span>
                    </div>
                    {inc.resolution_reason && (
                      <div className="fg-incident-meta" data-testid="resolution-reason">
                        {t("care.incident.resolution")}<strong>{inc.resolution_reason}</strong>
                      </div>
                    )}
                    <div className="fg-incident-actions">
                      {inc.status === "CHECK_IN" && (
                        <>
                          <button
                            type="button"
                            className="fg-btn fg-btn-secondary"
                            data-testid="checkin-ok"
                            onClick={() => runAction(() => sendCheckIn(session, inc.incident_id, "ok"))}
                          >
                            {t("care.checkin.ok")}
                          </button>
                          <button
                            type="button"
                            className="fg-btn fg-btn-primary"
                            data-testid="checkin-help"
                            onClick={() => runAction(() => sendCheckIn(session, inc.incident_id, "need_help"))}
                          >
                            {t("care.checkin.help")}
                          </button>
                        </>
                      )}
                      {inc.status === "RECEIVED" && (
                        <button
                          type="button"
                          className="fg-btn fg-btn-primary"
                          data-testid="ack-button"
                          onClick={() => runAction(() => acknowledgeIncident(session, inc.incident_id))}
                        >
                          {t("care.ack")}
                        </button>
                      )}
                      {inc.status !== "RESOLVED" && (
                        <>
                          <input
                            data-testid="resolve-reason"
                            aria-label={t("care.resolve.aria", { id: inc.incident_id })}
                            placeholder={t("care.resolve.placeholder")}
                            value={resolveReasons[inc.incident_id] ?? ""}
                            onChange={(e) => setResolveReasons((r) => ({ ...r, [inc.incident_id]: e.target.value }))}
                          />
                          <button
                            type="button"
                            className="fg-btn fg-btn-primary"
                            data-testid="resolve-button"
                            disabled={!(resolveReasons[inc.incident_id] ?? "").trim()}
                            onClick={() =>
                              runAction(() =>
                                resolveIncident(session, inc.incident_id, (resolveReasons[inc.incident_id] ?? "").trim()),
                              )
                            }
                          >
                            {t("care.resolve.button")}
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        className="fg-btn fg-btn-secondary"
                        onClick={() => {
                          const closing = selected === inc.incident_id;
                          setSelected(closing ? null : inc.incident_id);
                          if (closing) {
                            setTimeline(null);
                            setSummary(null);
                          }
                        }}
                        aria-expanded={selected === inc.incident_id}
                      >
                        {selected === inc.incident_id ? t("care.timeline.hide") : t("care.timeline.show")}
                      </button>
                    </div>
                    {selected === inc.incident_id && summary && (
                      <IncidentSummaryCard summary={summary} testId="care-summary" />
                    )}
                    {selected === inc.incident_id && timeline && (
                      <div data-testid="timeline">
                        <h3 className="fg-card-title">{t("plain.timeline.title")}</h3>
                        <ol className="fg-plain-list">
                          {timeline.map((e, i) => (
                            <li key={`plain-${i}`}>{plainStep(e)}</li>
                          ))}
                        </ol>
                        <TechnicalDetails testId="timeline-tech">
                      <ol className="fg-timeline">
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
                                {t("care.timeline.evidence")}<code>{String(e.evidence.kind)}</code> ({String(e.evidence.source)},{" "}
                                <InputModeBadge
                                  mode={String(e.evidence.input_mode) as "LIVE" | "REPLAY" | "SYNTHETIC"}
                                />, {t("care.timeline.source")}<code>{String(e.evidence.source_id)}</code>, {t("care.timeline.detector")}{" "}
                                <code>{String(e.evidence.detector_version)}</code>
                                {e.evidence.ordering === "out_of_order" && (
                                  <>
                                    {" "}· <strong data-testid="evidence-out-of-order">{t("care.timeline.out_of_order")}</strong>{" "}
                                    {t("care.timeline.delay", { delay: String(e.evidence.delay_s ?? "?") })}
                                  </>
                                )}
                                )
                                <pre>{JSON.stringify(e.evidence.features, null, 2)}</pre>
                              </>
                            ) : e.type === "FUSION" ? (
                              <>
                                {t("care.timeline.fusion")}<code>{e.rule_version}</code>) · {t("care.timeline.reasons")}{e.reasons.join(", ")}
                              </>
                            ) : (
                              <>
                                {t("care.timeline.transition")}{e.from_status ?? "∅"} → <strong>{e.to_status}</strong>{" "}
                                {t("care.timeline.rule")}<code>{e.rule_version}</code>) · {t("care.timeline.reasons")}{e.reasons.join(", ")}
                              </>
                            )}
                          </li>
                        ))}
                      </ol>
                        </TechnicalDetails>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        <PlatformFooter />
      </main>
    </div>
  );
}
