/**
 * Landing v1.2 (VITE_V12_UX=1): site de produto + entrada para a plataforma.
 * Estrutura própria (menu curto, hero, 4 passos, casos, cuidador, FAQ, rodapé técnico).
 * Sem promessas de segurança, sem pessoas reais/fotos/logos de terceiros.
 */
import { useEffect, useRef, useState } from "react";
import { ensureSession } from "../api";
import { useI18n } from "../i18n/useI18n";
import { Brand } from "../ui/Brand";
import { InputModeBadge } from "../ui/InputModeBadge";
import { LanguageSwitcher } from "../ui/LanguageSwitcher";
import { PoseSkeleton } from "../ui/PoseSkeleton";
import { SiteFooter } from "../ui/SiteFooter";
import { LANDING_CASES, LANDING_FAQ, LANDING_STEPS } from "./content";

export function LandingPage() {
  const { t } = useI18n();
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stepRefs = useRef<Array<HTMLLIElement | null>>([]);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined" || window.innerWidth > 720) return;
    const obs = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            const idx = Number((e.target as HTMLElement).dataset.step);
            if (!Number.isNaN(idx)) setActive(idx);
          }
        }
      },
      { threshold: 0.6 },
    );
    for (const el of stepRefs.current) if (el) obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const goStep = (i: number) => {
    setActive(i);
    const reduced = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    stepRefs.current[i]?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
  };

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
    <>
      <a className="skip-link" href="#conteudo">{t("skip")}</a>
      <header className="fg-site-header fg-landing-header" data-testid="landing-header">
        <div className="fg-site-header-inner">
          <Brand tone="light" subtitle={t("brand.subtitle")} />
          <nav aria-label={t("nav.aria")}>
            <ul className="fg-nav">
              <li><a className="fg-nav-link" href="#como-funciona" data-testid="landing-anchor-how">{t("landing.menu.how")}</a></li>
              <li><a className="fg-nav-link" href="#casos-de-uso" data-testid="landing-anchor-cases">{t("landing.menu.cases")}</a></li>
              <li><a className="fg-nav-link" href="#para-o-cuidador" data-testid="landing-anchor-care">{t("landing.menu.care")}</a></li>
              <li><a className="fg-nav-link" href="#duvidas" data-testid="landing-anchor-faq">{t("landing.menu.faq")}</a></li>
            </ul>
          </nav>
          <button type="button" className="fg-btn fg-btn-primary" data-testid="landing-enter" onClick={() => void enter()} disabled={busy}>
            {t("landing.menu.enter")}
          </button>
          <LanguageSwitcher />
        </div>
      </header>

      <main id="conteudo" tabIndex={-1} className="fg-page fg-landing">
        <p className="fg-muted" style={{ fontSize: 12 }} data-testid="landing-badge">
          <strong>{t("home.badge")}</strong> · {t("banner.test.short")}
        </p>
        <section className="fg-landing-hero" aria-labelledby="landing-title">
          <div className="fg-landing-hero-copy">
            <p className="fg-muted" style={{ fontSize: 13 }}>{t("home.tagline")}</p>
            <h1 id="landing-title">{t("landing.hero.promise")}</h1>
            <p className="fg-landing-sub">{t("landing.hero.sub")}</p>
            {error && <p role="alert" className="fg-alert" data-testid="landing-error">⚠ {error}</p>}
            <div className="fg-hero-actions">
              <button type="button" className="fg-btn fg-btn-hero-primary" data-testid="landing-enter-hero" onClick={() => void enter()} disabled={busy}>
                {t("landing.hero.cta")}
              </button>
              <a className="fg-link" href="#como-funciona">{t("landing.hero.how")}</a>
            </div>
          </div>
          <div className="fg-landing-hero-art" role="img" aria-label={t("landing.hero.illustration")}>
            <PoseSkeleton />
          </div>
        </section>

        <div role="note" aria-label={t("warning.important")} className="fg-warning-card">
          <span aria-hidden="true">⚠</span> {t("warning.home")}
        </div>

        <section id="como-funciona" aria-labelledby="landing-how-title" className="fg-section">
          <h2 id="landing-how-title">{t("landing.how.title")}</h2>
          <div className="fg-landing-how">
            <ol className="fg-landing-steps">
              {LANDING_STEPS.map((s, i) => (
                <li key={s.title} ref={(el) => { stepRefs.current[i] = el; }} data-step={i} className={active === i ? "fg-landing-step is-active" : "fg-landing-step"}>
                  <button type="button" className="fg-landing-step-btn" aria-pressed={active === i} onClick={() => goStep(i)} data-testid={`landing-step-${i + 1}`}>
                    <span className="fg-chip">{i + 1}</span> <strong>{t(s.title)}</strong>
                    <span className="fg-scenario-text">{t(s.text)}</span>
                  </button>
                </li>
              ))}
            </ol>
            <div className="fg-landing-illustration" data-testid="landing-illustration" aria-live="polite">
              {active === 0 && <div className="fg-landing-art"><PoseSkeleton /></div>}
              {active === 1 && <div className="fg-state-hero warn" style={{ fontSize: 16 }}><span aria-hidden="true">⚠</span><span>{t("landing.how.2.title")}</span></div>}
              {active === 2 && <div className="fg-state-hero alert" style={{ fontSize: 16 }}><span aria-hidden="true">⛔</span><span>{t("landing.how.3.text")}</span></div>}
              {active === 3 && <div className="fg-state-hero ok" style={{ fontSize: 16 }}><span aria-hidden="true">●</span><span>{t("landing.how.4.text")}</span></div>}
              <p className="fg-muted" style={{ fontSize: 12 }}>{t(LANDING_STEPS[active].illu)}</p>
            </div>
          </div>
        </section>

        <section id="casos-de-uso" aria-labelledby="landing-cases-title" className="fg-section">
          <h2 id="landing-cases-title">{t("landing.cases.title")}</h2>
          <ul className="fg-scenario-grid" style={{ listStyle: "none", padding: 0 }}>
            {LANDING_CASES.map((c, i) => (
              <li key={c.title} data-testid={`landing-case-${i + 1}`}>
                <div className="fg-scenario-card">
                  <span className="fg-scenario-body">
                    <strong className="fg-scenario-title">{t(c.title)}</strong>{" "}
                    {c.modes.map((m) => <InputModeBadge key={m} mode={m} />)}
                    <span className="fg-scenario-text">{t(c.text)}</span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section id="para-o-cuidador" aria-labelledby="landing-care-title" className="fg-section">
          <h2 id="landing-care-title">{t("landing.care.title")}</h2>
          <div className="fg-section-card" data-testid="landing-care-mock">
            <p className="fg-state-hero alert" style={{ fontSize: 16 }}>
              <span aria-hidden="true">⛔</span>
              <span>{t("landing.care.state")}</span>
            </p>
            <h3 className="fg-card-title">{t("landing.care.cycle.title")}</h3>
            <ol className="fg-plain-list">
              <li>{t("landing.care.cycle.1")}</li>
              <li>{t("landing.care.cycle.2")}</li>
              <li>{t("landing.care.cycle.3")}</li>
            </ol>
          </div>
        </section>

        <section id="duvidas" aria-labelledby="landing-faq-title" className="fg-section" data-testid="landing-faq">
          <h2 id="landing-faq-title">{t("landing.faq.title")}</h2>
          {LANDING_FAQ.map((f) => (
            <details key={f.q} className="fg-section-card" style={{ marginBottom: 8 }}>
              <summary style={{ fontWeight: 700, cursor: "pointer", minHeight: 44, display: "flex", alignItems: "center" }}>{t(f.q)}</summary>
              <p>{t(f.a)}</p>
            </details>
          ))}
        </section>

        <p className="fg-muted" style={{ fontSize: 12 }}>{t("landing.footer.images")}</p>
        <section aria-label={t("landing.footer.tech")} data-testid="landing-tech-footer">
          <h2 className="fg-card-title">{t("landing.footer.tech")}</h2>
          <p className="fg-home-links">
            <a className="fg-link" href="/monitor">{t("nav.monitor")}</a>
            {" · "}
            <a className="fg-link" href="/benchmark">{t("nav.benchmark")}</a>
            {" · "}
            <a className="fg-link" href="/spike.html">{t("home.links.spike")}</a>
            {" · "}
            <a className="fg-link" href="/demo">{t("nav.demo")}</a>
          </p>
        </section>
        <SiteFooter />
      </main>
    </>
  );
}
