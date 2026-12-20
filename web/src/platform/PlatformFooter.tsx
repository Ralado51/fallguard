import { useI18n } from "../i18n/useI18n";

const V12_UX = import.meta.env.VITE_V12_UX === "1";

export function PlatformFooter() {
  const { t } = useI18n();
  return (
    <footer className="mt-10 border-t border-rule bg-white px-4 py-6 text-[13px] leading-5 text-ink-muted md:px-8" data-testid="platform-footer">
      <div className="mx-auto flex max-w-[1280px] flex-col gap-2">
        <p className="font-semibold text-ink" data-testid="platform-footer-notice">{t("platform.footer.test")}</p>
        <p className="flex flex-wrap gap-x-3 gap-y-1">
          <span>{t("platform.footer.tech")}:</span>
          {!V12_UX && <a className="underline underline-offset-4" href="/monitor">{t("nav.monitor")}</a>}
          <a className="underline underline-offset-4" href="/benchmark">{t("nav.benchmark")}</a>
          {V12_UX && <a className="underline underline-offset-4" href="/manual" data-testid="platform-footer-manual">{t("platform.footer.manual")}</a>}
          {!V12_UX && <a className="underline underline-offset-4" href="/demo">{t("nav.demo")}</a>}
        </p>
      </div>
    </footer>
  );
}
