import { useEffect, useState } from "react";
import { createIsolatedSession, loadSession, type DemoSession, type V2Coverage } from "../api";
import { useI18n } from "../i18n/useI18n";
import { LanguageSwitcher } from "../ui/LanguageSwitcher";
import { SensorModal } from "../ui/SensorModal";
import { formatValidUntil } from "../ui/sessionValidity";
import { aggregateDot, humanDevice, humanSensor, stateLabel } from "./human";

export function PlatformHeader({ session, v2Coverage, onHelp, onReset }: { session: DemoSession | null; v2Coverage: V2Coverage | null; onHelp?: () => void; onReset?: () => void }) {
  const { t, lang } = useI18n();
  const [cur, setCur] = useState<DemoSession | null>(session ?? loadSession());
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (session) setCur(session);
  }, [session]);
  const shortName = cur ? (cur.subject_ref.replace(/^subject-/, "").slice(0, 16) || cur.session_id.slice(-8)) : "";
  const devices = (v2Coverage?.coverage ?? []).map((c) => ({
    name: `${humanDevice(c.device_kind, t)} · ${humanSensor(c.sensor, t)}`,
    state: stateLabel(c.state, t),
  }));
  const dot = aggregateDot(v2Coverage?.aggregate ?? "UNKNOWN");
  const createNew = async () => {
    setBusy(true);
    try {
      const s = await createIsolatedSession();
      setCur(s);
      setMenu(false);
      window.location.assign("/care");
    } finally {
      setBusy(false);
    }
  };
  return (
    <header className="sticky top-0 z-30 border-b border-rule bg-[rgba(255,255,255,0.95)] backdrop-blur" data-testid="platform-header">
      <div className="border-b border-rule bg-paper px-3 py-1 text-center text-[11px] leading-4 font-semibold tracking-[0.04em] text-ink-muted" data-testid="platform-test-banner">
        {t("banner.test.short")}
      </div>
      <div className="mx-auto flex max-w-[1280px] flex-nowrap items-center gap-2 px-3 py-2.5 md:gap-4 md:px-8">
        <a href="/" className="flex shrink-0 items-center gap-2 text-[18px] leading-6 font-bold tracking-[-0.02em] text-ink">
          <img src="/logo.svg" alt="" width={26} height={26} />
          <span className="hidden flex-col leading-tight md:flex">
            <span>FallGuard</span>
            <span className="fg-brand-sub font-normal" style={{ fontSize: 11 }}>{t("brand.subtitle")}</span>
          </span>
        </a>
        <nav aria-label={t("nav.aria")} className="hidden items-center gap-1 md:flex">
          <a href="/care" className="rounded-full bg-primary-soft px-3 py-1.5 text-[14px] font-semibold text-primary-strong" data-testid="platform-tab-panel">{t("platform.tab.panel")}</a>
          <a href="/care#mobilidade" className="hidden rounded-full px-3 py-1.5 text-[14px] font-medium text-ink-muted hover:text-ink md:inline-block" data-testid="platform-tab-mobility">{t("platform.tab.mobility")}</a>
        </nav>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {cur && (
            <SensorModal
              session={cur}
              label={t("platform.sensors.button")}
              dotColor={dot}
              devices={devices}
            />
          )}
          <div className="shrink-0"><LanguageSwitcher /></div>
          {cur && (
            <div className="relative" data-testid="header-session">
              <span className="sr-only">{t("nav.session.current", { name: shortName })}</span>
              <button
                type="button"
                className="flex shrink-0 items-center gap-1 rounded-full border border-rule bg-paper px-2.5 py-1.5 text-[12px] font-semibold whitespace-nowrap text-ink md:px-3 md:text-[14px]"
                data-testid="switch-session"
                aria-expanded={menu}
                onClick={() => setMenu((v) => !v)}
              >
                {t("platform.chip.caregiver")}
              </button>
              {menu && (
                <div className="absolute right-0 z-40 mt-2 flex w-[min(360px,calc(100vw-32px))] flex-col gap-2 rounded-xl border border-rule bg-white p-3 shadow-lg" data-testid="switch-session-panel">
                  <button type="button" className="rounded-lg border border-rule px-3 py-2 text-left text-[14px]" data-testid="switch-continue" onClick={() => setMenu(false)}>
                    {t("nav.session.continue")}
                  </button>
                  <button type="button" className="rounded-lg bg-primary-strong px-3 py-2 text-left text-[14px] font-semibold text-white" data-testid="switch-new" onClick={() => void createNew()} disabled={busy}>
                    {t("nav.session.new")}
                  </button>
                  <button type="button" className="rounded-lg border border-rule px-3 py-2 text-left text-[14px]" data-testid="menu-manual-help" onClick={() => { setMenu(false); onHelp?.(); }}>
                    {t("platform.menu.help")}
                  </button>
                  <button type="button" className="rounded-lg border border-rule px-3 py-2 text-left text-[14px]" data-testid="care-reset" onClick={() => { setMenu(false); onReset?.(); }}>
                    {t("platform.menu.reset")}
                  </button>
                  <p className="text-[12px] text-ink-muted" data-testid="session-valid-until">
                    {t("platform.session.valid_until", { when: formatValidUntil(cur.expires_at, lang) })}
                  </p>
                  <p className="text-[12px] text-ink-muted">{t("nav.session.current", { name: shortName })}</p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
