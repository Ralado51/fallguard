/** rc23/rc35: cabeçalho largo (fundo branco) com chip de aparelhos e cobertura v2 ao vivo. */
import { useEffect, useState } from "react";
import { createIsolatedSession, getV2Coverage, loadSession, type DemoSession, type V2Coverage } from "../api";
import { streamSessionEvents } from "../sse";
import { useI18n } from "../i18n/useI18n";
import { LanguageSwitcher } from "../ui/LanguageSwitcher";
import { SensorModal } from "../ui/SensorModal";
import { formatValidUntil } from "../ui/sessionValidity";
import { DeviceIcon } from "./DeviceIcon";
import { humanDeviceName, stateLabel } from "./human";
import { coverageDevices, type SensorChipDevice, type SensorDeviceStatus } from "./sensorsChip";

const V12_UX = import.meta.env.VITE_V12_UX === "1";

function minutesWithoutSignal(ageS: number | null): number | null {
  if (ageS === null || !Number.isFinite(ageS)) return null;
  return Math.max(1, Math.round(ageS / 60));
}

function deviceTooltip(device: SensorDeviceStatus, t: (key: string, vars?: Record<string, string | number>) => string): string {
  if (device.active) return t("platform.sensors.chip.tooltip.active");
  const minutes = minutesWithoutSignal(device.age_s);
  return minutes === null
    ? t("platform.sensors.chip.tooltip.unknown")
    : t("platform.sensors.chip.tooltip.inactive", { n: minutes });
}

function chipTooltip(chip: SensorChipDevice, t: (key: string, vars?: Record<string, string | number>) => string): string {
  if (chip.count === 1) return deviceTooltip(chip.devices[0]!, t);
  return chip.devices.map((d) => `${d.device_id}: ${deviceTooltip(d, t)}`).join("\n");
}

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
  active?: "care" | "insights" | "manual";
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
  const chips = coverageDevices(coverage?.coverage);
  const devices = chips.flatMap((chip) =>
    chip.devices.map((d) => ({
      name: `${humanDeviceName(d.device_kind, d.device_id, t)} · ${d.device_id}`,
      state: stateLabel(d.state, t),
    })),
  );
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
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 md:px-8 md:py-[14px] lg:gap-x-8 lg:px-16 xl:flex-nowrap">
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
          {V12_UX && (
            <a href="/manual" className="rounded-full px-3.5 py-2 text-[15px] leading-5 font-medium text-ink-muted transition-colors hover:text-ink" data-testid="platform-link-manual">
              {t("platform.link.manual")}
            </a>
          )}
        </nav>
        <div className="ml-auto flex min-w-0 flex-wrap items-center gap-2 md:flex-nowrap md:gap-3">
          {cur && (
            <SensorModal
              session={cur}
              devices={devices}
              buttonClassName="fg-sensors-chip-btn"
              content={
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <span className="sr-only">{t("platform.sensors.button")}</span>
                  {chips.map((d) => {
                    const label = d.count > 1 ? t("platform.sensors.chip.count", { device: t(d.labelKey), n: d.count }) : t(d.labelKey);
                    const title = chipTooltip(d, t);
                    return (
                      <span
                        key={d.kind}
                        className={`inline-flex items-center gap-1 ${d.active ? "text-ink" : "text-ink-muted"}`}
                        data-testid={`sensors-chip-${d.kind}`}
                        data-active={d.active ? "true" : "false"}
                        data-count={d.count}
                        data-device-ids={d.devices.map((x) => x.device_id).join(",")}
                        title={title}
                      >
                        <span className="fg-sensors-chip-icon" aria-hidden="true">
                          <DeviceIcon kind={d.iconKind} />
                        </span>
                        <span className="fg-sensors-chip-name" data-testid={`sensors-chip-name-${d.kind}`}>
                          {label}
                        </span>
                        <span
                          aria-hidden="true"
                          className={`fg-sensors-chip-dot inline-block ${
                            d.active ? "bg-resolved" : "border-[1.5px] border-ink-muted bg-transparent"
                          }`}
                          data-testid={`sensors-chip-dot-${d.kind}`}
                        />
                        <span className="sr-only">
                          {t(d.active ? "platform.sensors.chip.active" : "platform.sensors.chip.inactive", {
                            device: label,
                          })}
                        </span>
                      </span>
                    );
                  })}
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
            <div className="relative min-w-0 shrink" data-testid="header-session">
              {showSessionInfo && <span className="sr-only">{t("nav.session.current", { name: shortName })}</span>}
              <button
                type="button"
                className="flex max-w-full min-w-0 shrink items-center gap-2 rounded-full border border-rule bg-white py-1 pr-3 pl-1 text-left transition-colors hover:bg-paper"
                data-testid="switch-session"
                aria-expanded={menu}
                aria-haspopup="menu"
                onClick={() => setMenu((v) => !v)}
              >
                <span aria-hidden="true" className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-primary text-[14px] leading-[18px] font-semibold text-ink">C</span>
                <span className="hidden min-w-0 flex-col leading-tight sm:flex">
                  <span className="truncate text-[14px] leading-[18px] font-medium whitespace-nowrap text-ink" title={t("platform.chip.caregiver_name")} data-testid="switch-session-name">
                    {t("platform.chip.caregiver_name")}
                  </span>
                  <span className="truncate text-[12px] leading-4 whitespace-nowrap text-ink-muted" title={t("platform.chip.caregiver_relation")} data-testid="switch-session-relation">
                    {t("platform.chip.caregiver_relation")}
                  </span>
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
