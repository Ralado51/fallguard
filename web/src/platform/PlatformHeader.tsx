/** rc23/rc35: cabeçalho largo (fundo branco) com chip de aparelhos e cobertura v2 ao vivo. */
import { useEffect, useState } from "react";
import { createIsolatedSession, getV2Coverage, loadSession, type DemoSession, type V2Coverage } from "../api";
import { streamSessionEvents } from "../sse";
import { useI18n } from "../i18n/useI18n";
import { LanguageSwitcher } from "../ui/LanguageSwitcher";
import { SensorModal } from "../ui/SensorModal";
import { formatValidUntil } from "../ui/sessionValidity";
import { DeviceIcon } from "./DeviceIcon";
import { humanDevice, humanSensor, stateLabel } from "./human";
import { coverageDevices } from "./sensorsChip";

export function PlatformHeader({
  session,
  v2Coverage,
  onHelp,
  onReset,
  active = "care",
  showSessionInfo = true,
}: {
  session: DemoSession | null;
  /** Opcional: quando ausente, o próprio cabeçalho busca a cobertura v2 e acompanha o SSE. */
  v2Coverage?: V2Coverage | null;
  onHelp?: () => void;
  onReset?: () => void;
  active?: "care" | "insights";
  showSessionInfo?: boolean;
}) {
  const { t, lang } = useI18n();
  const [cur, setCur] = useState<DemoSession | null>(session ?? loadSession());
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const [autoCoverage, setAutoCoverage] = useState<V2Coverage | null>(null);
  useEffect(() => {
    if (session) setCur(session);
  }, [session]);
  useEffect(() => {
    if (v2Coverage !== undefined || !cur) return;
    let cancelled = false;
    let ctrl: AbortController | null = null;
    const refresh = () => {
      getV2Coverage(cur)
        .then((c) => {
          if (!cancelled) setAutoCoverage(c);
        })
        .catch(() => {
          if (!cancelled) setAutoCoverage(null);
        });
    };
    refresh();
    (async () => {
      while (!cancelled) {
        ctrl = new AbortController();
        try {
          await streamSessionEvents(
            cur,
            (e) => {
              if (e.event === "v2_coverage" || e.event === "v2_evidence" || e.event === "snapshot") refresh();
              if (e.event === "session_ended") cancelled = true;
            },
            ctrl.signal,
          );
          if (cancelled) break;
          throw new Error("stream encerrado");
        } catch {
          if (cancelled) break;
        }
        await new Promise((r) => setTimeout(r, 3000));
      }
    })();
    return () => {
      cancelled = true;
      ctrl?.abort();
    };
  }, [v2Coverage, cur]);
  const shortName = cur ? (cur.subject_ref.replace(/^subject-/, "").slice(0, 16) || cur.session_id.slice(-8)) : "";
  const coverage = v2Coverage === undefined ? autoCoverage : v2Coverage;
  const devices = (coverage?.coverage ?? []).map((c) => ({
    name: `${humanDevice(c.device_kind, t)} · ${humanSensor(c.sensor, t)}`,
    state: stateLabel(c.state, t),
  }));
  const chips = coverageDevices(coverage?.coverage);
  const hasActive = chips.some((c) => c.active);
  const createNew = async () => {
    setBusy(true);
    try {
      const s = await createIsolatedSession();
      setCur(s);
      setMenu(false);
      window.location.assign(active === "insights" ? "/insights" : "/care");
    } finally {
      setBusy(false);
    }
  };
  const tabClass = (on: boolean) =>
    `rounded-full px-3.5 py-2 text-[15px] leading-5 font-medium transition-colors ${on ? "bg-ink text-white" : "text-ink-muted hover:text-ink"}`;
  return (
    <header className="sticky top-0 z-30 border-b border-rule bg-white" data-testid="platform-header">
      <div className="border-b border-rule bg-paper px-3 py-1 text-center text-[11px] leading-4 font-semibold tracking-[0.04em] text-ink-muted" data-testid="platform-test-banner">
        {t("banner.test.short")}
      </div>
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 md:px-8 md:py-[14px] lg:flex-nowrap lg:gap-x-8 lg:px-16">
        <a href="/" className="flex shrink-0 items-center gap-2 text-[19px] leading-6 font-bold tracking-[-0.02em] text-ink" aria-label="FallGuard">
          <img src="/logo.svg" alt="" width={26} height={26} />
          <span className="flex flex-col leading-tight">
            <span>FallGuard</span>
            <span className="fg-brand-sub hidden font-normal md:block" style={{ fontSize: 11 }}>{t("brand.subtitle")}</span>
          </span>
        </a>
        <nav aria-label={t("nav.aria")} className="flex flex-1 items-center gap-1.5">
          <a href="/care" className={tabClass(active === "care")} aria-current={active === "care" ? "page" : undefined} data-testid="platform-tab-panel">
            {t("platform.tab.diary")}
          </a>
          <a href="/insights" className={tabClass(active === "insights")} aria-current={active === "insights" ? "page" : undefined} data-testid="platform-tab-insights">
            {t("platform.tab.insights")}
          </a>
          <a href="/technology" className="rounded-full px-3.5 py-2 text-[15px] leading-5 font-medium text-ink-muted transition-colors hover:text-ink" data-testid="platform-link-technology">
            {t("platform.link.tech")}
          </a>
        </nav>
        <div className="ml-auto flex flex-wrap items-center gap-2 md:flex-nowrap md:gap-3">
          {cur && (
            <SensorModal
              session={cur}
              devices={devices}
              content={
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span className="sr-only">{t("platform.sensors.button")}</span>
                  {chips.map((d) => (
                    <span
                      key={d.key}
                      className="inline-flex items-center gap-1.5"
                      data-testid={`sensors-chip-${d.device_kind}`}
                      data-device-id={d.device_id}
                      data-active={d.active ? "true" : "false"}
                    >
                      <DeviceIcon kind={d.iconKind} />
                      <span className="hidden md:inline" data-testid={`sensors-chip-name-${d.device_kind}`}>
                        {t(d.labelKey)}
                      </span>
                      <span
                        aria-hidden="true"
                        className={`inline-block size-2 shrink-0 rounded-full ${d.active ? "bg-resolved" : "bg-ink-muted"}`}
                        data-testid={`sensors-chip-dot-${d.device_kind}`}
                      />
                      <span className="sr-only">
                        {t(d.active ? "platform.sensors.chip.active" : "platform.sensors.chip.inactive", {
                          device: t(d.labelKey),
                        })}
                      </span>
                    </span>
                  ))}
                  {!hasActive && (
                    <span
                      className="rounded-full bg-pending-soft px-2 py-0.5 text-[12px] leading-4 font-semibold text-pending"
                      data-testid="sensors-chip-no-coverage"
                    >
                      {t("platform.sensors.no_coverage")}
                    </span>
                  )}
                </span>
              }
            />
          )}
          <div className="shrink-0"><LanguageSwitcher /></div>
          {cur && (
            <div className="relative" data-testid="header-session">
              {showSessionInfo && <span className="sr-only">{t("nav.session.current", { name: shortName })}</span>}
              <button
                type="button"
                className="flex shrink-0 items-center gap-2 rounded-full border border-rule bg-white py-1 pr-3 pl-1 text-left transition-colors hover:bg-paper"
                data-testid="switch-session"
                aria-expanded={menu}
                aria-haspopup="menu"
                onClick={() => setMenu((v) => !v)}
              >
                <span aria-hidden="true" className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-primary text-[14px] leading-[18px] font-semibold text-ink">C</span>
                <span className="hidden flex-col leading-tight sm:flex">
                  <span className="text-[14px] leading-[18px] font-medium text-ink">{t("platform.chip.caregiver_name")}</span>
                  <span className="text-[12px] leading-4 text-ink-muted">{t("platform.chip.caregiver_relation")}</span>
                </span>
              </button>
              {menu && (
                <div className="absolute right-0 z-40 mt-2 flex w-[min(360px,calc(100vw-32px))] flex-col gap-2 rounded-xl border border-rule bg-white p-3 shadow-lg" data-testid="switch-session-panel" role="menu">
                  <button type="button" className="rounded-lg border border-rule px-3 py-2 text-left text-[14px]" data-testid="switch-continue" onClick={() => setMenu(false)}>
                    {t("nav.session.continue")}
                  </button>
                  <button type="button" className="rounded-lg bg-primary-strong px-3 py-2 text-left text-[14px] font-semibold text-white" data-testid="switch-new" onClick={() => void createNew()} disabled={busy}>
                    {t("platform.menu.switch")}
                  </button>
                  <button type="button" className="rounded-lg border border-rule px-3 py-2 text-left text-[14px]" data-testid="menu-manual-help" onClick={() => { setMenu(false); onHelp?.(); }}>
                    {t("platform.menu.help")}
                  </button>
                  {onReset && (
                    <button type="button" className="rounded-lg border border-rule px-3 py-2 text-left text-[14px]" data-testid="care-reset" onClick={() => { setMenu(false); onReset?.(); }}>
                      {t("platform.menu.reset")}
                    </button>
                  )}
                  {showSessionInfo && cur.expires_at ? (
                    <p className="text-[12px]" style={{ color: "var(--color-ink-muted)" }} data-testid="session-valid-until">
                      {t("platform.session.valid_until", { when: formatValidUntil(cur.expires_at, lang) })}
                    </p>
                  ) : null}
                  {showSessionInfo && <p className="text-[12px]" style={{ color: "var(--color-ink-muted)" }}>{t("nav.session.current", { name: shortName })}</p>}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
