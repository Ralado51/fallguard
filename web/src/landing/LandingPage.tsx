/*! Partes adaptadas de Nolie (MIT) — Copyright (c) 2026 Equipe Nolie — ver licenses/nolie-MIT.txt */
/**
 * Landing v1.2 (VITE_V12_UX=1) — estrutura e layout reproduzidos de referência MIT
 * (ver licenses/nolie-MIT.txt), com textos, marca e conteúdo do FallGuard; imagens ilustrativas
 * geradas por IA pelo PO (rc20, em web/public/images/landing/) com selo de IA no alt.
 * Paleta centralizada em `landing.css` (tokens FallGuard).
 */
import { useState } from "react";
import { ensureSession } from "../api";
import { useI18n } from "../i18n/useI18n";
import { SiteFooter } from "../ui/SiteFooter";
import { LanguageSwitcher } from "../ui/LanguageSwitcher";
import "./landing.css";
import { Family } from "./sections/Family";
import { Faq } from "./sections/Faq";
import { Hero } from "./sections/Hero";
import { HowScroll } from "./sections/HowScroll";
import { LayersSection } from "./sections/LayersSection";
import { Nav } from "./sections/Nav";
import { UseCases } from "./sections/UseCases";
import { TechIntelligence } from "./sections/TechIntelligence";
import { VerifyBand } from "./sections/VerifyBand";
import { onAnchorClick } from "./sections/scroll-to";

export function LandingPage() {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enter = async () => {
    setBusy(true);
    setError(null);
    try {
      await ensureSession();
      window.location.assign("/care");
    } catch (e) {
      setError(String((e as Error).message || e));
      setBusy(false);
    }
  };
  return (
    <div id="topo" className="fg-landing min-h-screen overflow-x-clip bg-paper text-ink">
      <Nav onEnter={() => void enter()} busy={busy} />
      <main className="-mt-[76px] md:-mt-[84px]">
        <div className="pt-[76px] md:pt-[84px]">
          {error && <p role="alert" className="mx-auto max-w-[1312px] px-4 text-[15px] text-urgent" data-testid="landing-error">⚠ {error}</p>}
          <Hero onEnter={() => void enter()} busy={busy} />
        </div>

        <section id="por-que-mais-um" className="bg-white px-4 py-24 md:px-10 lg:px-16 lg:py-[120px]" data-testid="landing-why">
          <div className="mx-auto max-w-[1312px]">
            <span className="text-[13px] leading-4 font-semibold tracking-[0.1em] text-primary-strong uppercase">{t("landing.why.eyebrow")}</span>
            <h2 className="mt-4 max-w-[900px] text-[40px] leading-[44px] font-bold tracking-[-0.04em] text-ink md:text-[56px] md:leading-[58px]">
              {t("landing.why.heading")}
            </h2>
            <p className="mt-4 max-w-[820px] text-[19px] leading-[29px] text-ink-muted">{t("landing.why.sub")}</p>
            <p className="mt-5 max-w-[760px] text-[13px] leading-5 text-ink-muted" data-testid="landing-story-note">{t("landing.why.note")}</p>
          </div>
        </section>

        <LayersSection />

        <TechIntelligence />
        <VerifyBand />

        <HowScroll />
        <UseCases onEnter={() => void enter()} busy={busy} />

        <section id="privacidade" className="bg-white px-4 py-24 md:px-10 lg:px-16 lg:py-[120px]" data-testid="landing-privacy">
          <div className="mx-auto max-w-[1312px]">
            <span className="text-[13px] leading-4 font-semibold tracking-[0.1em] text-primary-strong uppercase">{t("landing.privacy.eyebrow")}</span>
            <h2 className="mt-4 max-w-[900px] text-[40px] leading-[44px] font-bold tracking-[-0.04em] text-ink md:text-[56px] md:leading-[58px]">
              {t("landing.privacy.heading")}
            </h2>
            <p className="mt-4 max-w-[820px] text-[17px] leading-[26px] text-ink-muted">{t("landing.privacy.1")}</p>
            <p className="mt-3 max-w-[820px] text-[17px] leading-[26px] text-ink-muted">{t("landing.privacy.2")}</p>
          </div>
        </section>

        <Family onEnter={() => void enter()} busy={busy} />
        <Faq />

        <footer className="border-t border-rule bg-paper px-4 py-8 md:px-16">
          <div className="mx-auto max-w-[1312px] flex flex-col gap-4 text-[13px] leading-[18px] text-ink-muted">
            <p data-testid="landing-footer-note">{t("landing.footer.note")}</p>
            <p data-testid="landing-warning">{t("warning.home")}</p>
            <section aria-label={t("landing.footer.tech")} data-testid="landing-tech-footer" className="flex flex-col gap-2">
              <strong className="text-[13px] text-ink">{t("landing.footer.tech")}</strong>
              <p className="flex flex-wrap gap-x-3 gap-y-1">
                <a className="underline underline-offset-4" href="/benchmark">{t("nav.benchmark")}</a>
                <a className="underline underline-offset-4" href="/spike.html">{t("home.links.spike")}</a>
                <a className="underline underline-offset-4" href="/manual" data-testid="landing-footer-manual">{t("landing.footer.manual")}</a>
              </p>
            </section>
            <p>{t("landing.footer.images")}</p>
            <div className="flex flex-wrap items-center gap-4"><LanguageSwitcher /><a className="underline underline-offset-4" href="#topo" onClick={onAnchorClick}>{t("nav.back")} ↑</a></div>
          </div>
          <div className="mx-auto max-w-[1312px]"><SiteFooter /></div>
        </footer>
      </main>
    </div>
  );
}
