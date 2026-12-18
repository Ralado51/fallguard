/**
 * / — página inicial pública (protótipo experimental, modo TESTE).
 * Textos em `src/i18n/messages.ts` (pt-BR padrão, EN alternável).
 */
import { useI18n } from "../i18n/useI18n";
import { InputModeBadge } from "../ui/InputModeBadge";
import { PoseSkeleton } from "../ui/PoseSkeleton";
import { CoverageIcon, EvidenceIcon, LocalIcon } from "../ui/PrincipleIcons";
import { SiteFooter } from "../ui/SiteFooter";
import { SiteHeader } from "../ui/SiteHeader";
import { QuickTests } from "../ui/QuickTests";
import { createIsolatedSession } from "../api";
import { useState } from "react";

const V12_UX = import.meta.env.VITE_V12_UX === "1";

const FACTS = ["home.fact.1", "home.fact.2", "home.fact.3", "home.fact.4", "home.fact.5"];
const PRINCIPLES = [
  { icon: <LocalIcon />, title: "home.principle.local.title", text: "home.principle.local.text" },
  { icon: <EvidenceIcon />, title: "home.principle.evidence.title", text: "home.principle.evidence.text" },
  { icon: <CoverageIcon />, title: "home.principle.coverage.title", text: "home.principle.coverage.text" },
];

function renderStep1(text: string) {
  return text.split(/(\{replay\}|\{synthetic\}|\{live\})/g).map((part, i) => {
    if (part === "{replay}") return <InputModeBadge key={i} mode="REPLAY" />;
    if (part === "{synthetic}") return <InputModeBadge key={i} mode="SYNTHETIC" />;
    if (part === "{live}") return <InputModeBadge key={i} mode="LIVE" />;
    return part;
  });
}

export function HomePage() {
  const { t } = useI18n();
  const [evalBusy, setEvalBusy] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);
  const enterAsCaregiver = async () => {
    setEvalBusy(true);
    setEvalError(null);
    try {
      await createIsolatedSession();
      window.location.assign("/care");
    } catch (e) {
      setEvalError(String((e as Error).message || e));
      setEvalBusy(false);
    }
  };
  const pairPhone = async () => {
    setEvalBusy(true);
    setEvalError(null);
    try {
      await createIsolatedSession();
      window.location.assign("/care#parear");
    } catch (e) {
      setEvalError(String((e as Error).message || e));
      setEvalBusy(false);
    }
  };
  const step3 = t("home.step3.text").split("/care");
  return (
    <>
      <a className="skip-link" href="#conteudo">{t("skip")}</a>
      <SiteHeader />
      <main id="conteudo" tabIndex={-1} className="fg-home">
        <header className="fg-hero" aria-labelledby="hero-title">
          <div className="fg-hero-glow fg-hero-glow-a" aria-hidden="true" />
          <div className="fg-hero-glow fg-hero-glow-b" aria-hidden="true" />
          <div className="fg-hero-inner">
            <div className="fg-hero-copy">
              <h1 id="hero-title" className="fg-hero-title">
                FallGuard
                <span className="fg-hero-tagline">{t("home.tagline")}</span>
              </h1>
              <p className="fg-hero-sub">{t("home.subtitle")}</p>
              <ul className="fg-plain-list" data-testid="home-plain" style={{ margin: "8px 0 12px" }}>
                <li>{t("home.plain.what")}</li>
                <li>{t("home.plain.who")}</li>
                <li>{t("home.plain.not")}</li>
              </ul>
              {evalError && (
                <p role="alert" className="fg-alert" data-testid="eval-error">⚠ {evalError}</p>
              )}
              <div className="fg-hero-actions">
                {V12_UX && (
                  <button type="button" className="fg-btn fg-btn-hero-primary" data-testid="eval-enter-caregiver" onClick={enterAsCaregiver} disabled={evalBusy}>
                    {t("eval.cta")}
                  </button>
                )}
                <a className={V12_UX ? "fg-btn fg-btn-ghost" : "fg-btn fg-btn-hero-primary"} href="/demo">{t("home.cta.demo")}</a>
                <a className="fg-btn fg-btn-ghost" href="/benchmark">{t("home.cta.benchmark")}</a>
              </div>
              {V12_UX && <p className="fg-hero-sub" style={{ fontSize: 12, marginTop: 4 }}>{t("eval.cta.hint")}</p>}
            </div>
            <div className="fg-hero-art" aria-hidden="true">
              <PoseSkeleton />
            </div>
          </div>
        </header>

        <div className="fg-home-body">
          <div role="note" aria-label={t("warning.important")} className="fg-warning-card">
            <span aria-hidden="true">⚠</span> {t("warning.home")}
          </div>

          {V12_UX && <QuickTests onPairPhone={pairPhone} />}

          <ul className="fg-principles" aria-label={t("home.principles.aria")}>
            {PRINCIPLES.map((p) => (
              <li key={p.title} className="fg-glass-card fg-principle">
                <span className="fg-principle-icon" aria-hidden="true">{p.icon}</span>
                <div>
                  <h2 className="fg-principle-title">{t(p.title)}</h2>
                  <p>{t(p.text)}</p>
                </div>
              </li>
            ))}
          </ul>

          <section aria-labelledby="steps-title" className="fg-section">
            <h2 id="steps-title">{t("home.steps.title")}</h2>
            <ol className="fg-steps">
              <li className="fg-glass-card">
                <span className="fg-chip">1</span> <strong>{t("home.step1.title")}</strong>
                <p>{renderStep1(t("home.step1.text"))}</p>
              </li>
              <li className="fg-glass-card">
                <span className="fg-chip">2</span> <strong>{t("home.step2.title")}</strong>
                <p>{t("home.step2.text")}</p>
              </li>
              <li className="fg-glass-card">
                <span className="fg-chip">3</span> <strong>{t("home.step3.title")}</strong>
                <p>
                  {step3[0]}
                  <a className="fg-link" href="/care">/care</a>
                  {step3[1]}
                </p>
              </li>
            </ol>
          </section>

          <section aria-label={t("home.facts.aria")} className="fg-facts">
            <h2>{t("home.facts.title")}</h2>
            <ul>
              {FACTS.map((f) => (
                <li key={f}>{t(f)}</li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="privacidade" className="fg-glass-card fg-privacy">
            <h2 id="privacidade">{t("home.privacy.title")}</h2>
            <ul>
              <li><strong>{t("home.privacy.1.strong")}</strong> {t("home.privacy.1.text")}</li>
              <li><strong>{t("home.privacy.2.strong")}</strong> {t("home.privacy.2.text")}</li>
              <li><strong>{t("home.privacy.3.strong")}</strong> {t("home.privacy.3.text")}</li>
              <li>{t("home.privacy.4")}</li>
            </ul>
          </section>

          <p className="fg-home-links">
            <a className="fg-link" href="/demo" style={{ fontWeight: 700 }}>{t("home.links.demo")}</a>
            {" · "}
            <a className="fg-link" href="/benchmark">{t("home.links.benchmark")}</a>
            {" · "}
            <a className="fg-link" href="/spike.html">{t("home.links.spike")}</a>
          </p>

          <SiteFooter />
        </div>
      </main>
    </>
  );
}
