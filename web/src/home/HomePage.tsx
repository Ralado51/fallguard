/**
 * / — página inicial linear (v1.2): menu curto com âncoras, dois papéis, como funciona,
 * teste em 1 minuto e segurança. Textos em `src/i18n/messages.ts` (pt-BR padrão, EN).
 */
import { useState } from "react";
import { createIsolatedSession, loadSession, type DemoSession } from "../api";
import { useI18n } from "../i18n/useI18n";
import { InputModeBadge } from "../ui/InputModeBadge";
import { PoseSkeleton } from "../ui/PoseSkeleton";
import { SiteFooter } from "../ui/SiteFooter";
import { SiteHeader } from "../ui/SiteHeader";
import { buildPairingLink } from "../ui/pairing";
import { normalizePublicOrigin } from "../ui/publicOrigin";
import { LandingPage } from "../landing/LandingPage";

const V12_UX = import.meta.env.VITE_V12_UX === "1";

function HomeLegacy() {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choice, setChoice] = useState<"caregiver" | "monitored" | null>(null);
  const [existing, setExisting] = useState<DemoSession | null>(null);

  const finishCaregiver = (s: DemoSession) => {
    setChoice(null);
    setExisting(null);
    if (s) window.location.assign("/care");
  };
  const finishMonitored = (s: DemoSession) => {
    const configured = normalizePublicOrigin(import.meta.env.VITE_PUBLIC_ORIGIN as string | undefined);
    const origin = configured || location.origin;
    const link = buildPairingLink(origin, {
      session_id: s.session_id,
      subject_ref: s.subject_ref,
      token: s.token,
      device_id: "web-capture-phone",
      body_position: "POCKET",
    });
    window.location.assign(link);
  };
  const createAndGo = async (role: "caregiver" | "monitored") => {
    setBusy(true);
    setError(null);
    try {
      const s = await createIsolatedSession();
      if (role === "caregiver") finishCaregiver(s);
      else finishMonitored(s);
    } catch (e) {
      setError(String((e as Error).message || e));
      setBusy(false);
    }
  };
  const startRole = async (role: "caregiver" | "monitored") => {
    const cur = loadSession();
    if (cur) {
      setExisting(cur);
      setChoice(role);
      return;
    }
    await createAndGo(role);
  };
  const continueExisting = () => {
    if (!existing || !choice) return;
    if (choice === "caregiver") finishCaregiver(existing);
    else finishMonitored(existing);
  };

  return (
    <>
      <a className="skip-link" href="#conteudo">{t("skip")}</a>
      <SiteHeader />
      <main id="conteudo" tabIndex={-1} className="fg-home">
        <div className="fg-page" style={{ maxWidth: 1080 }}>
          <p className="fg-muted" style={{ fontSize: 12, marginBottom: 4 }}>
            <strong>{t("home.badge")}</strong>
          </p>
          <nav aria-label={t("nav.aria")} className="fg-home-anchors" data-testid="home-anchors">
            <a className="fg-link" href="#como-funciona">{t("home.menu.how")}</a>
            {" · "}
            <a className="fg-link" href="#teste-1-minuto">{t("home.menu.minute")}</a>
            {" · "}
            <a className="fg-link" href="#seguranca">{t("home.menu.safety")}</a>
          </nav>

          <header className="fg-hero" aria-labelledby="hero-title">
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
                {error && <p role="alert" className="fg-alert" data-testid="eval-error">⚠ {error}</p>}
                {V12_UX ? (
                  <>
                    <h2 className="fg-hero-sub" style={{ marginTop: 8, fontWeight: 700 }}>{t("home.role.title")}</h2>
                    <div className="fg-hero-actions">
                      <button
                        type="button"
                        className="fg-btn fg-btn-hero-primary"
                        data-testid="home-role-caregiver"
                        onClick={() => void startRole("caregiver")}
                        disabled={busy}
                      >
                        {t("home.role.caregiver")}
                      </button>
                      <button
                        type="button"
                        className="fg-btn fg-btn-hero-primary"
                        data-testid="home-role-monitored"
                        onClick={() => void startRole("monitored")}
                        disabled={busy}
                      >
                        {t("home.role.monitored")}
                      </button>
                    </div>
                    <p className="fg-hero-sub" style={{ fontSize: 13, marginTop: 4 }}>
                      {t("home.role.caregiver.hint")} · {t("home.role.monitored.hint")}
                    </p>
                    {choice && existing && (
                      <div className="fg-section-card" data-testid="home-session-choice" role="dialog" aria-label={t("home.role.choose.title")}>
                        <p><strong>{t("home.role.choose.title")}</strong></p>
                        <div className="fg-demo-actions">
                          <button type="button" className="fg-btn fg-btn-secondary" data-testid="home-continue-session" onClick={continueExisting}>
                            {t("home.role.choose.continue")}
                          </button>
                          <button type="button" className="fg-btn fg-btn-primary" data-testid="home-new-session" onClick={() => void createAndGo(choice)} disabled={busy}>
                            {t("home.role.choose.new")}
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="fg-hero-actions">
                    <a className="fg-btn fg-btn-hero-primary" href="/demo">{t("home.cta.demo")}</a>
                    <a className="fg-btn fg-btn-ghost" href="/benchmark">{t("home.cta.benchmark")}</a>
                  </div>
                )}
              </div>
              <div className="fg-hero-art" aria-hidden="true">
                <PoseSkeleton />
              </div>
            </div>
          </header>

          <div role="note" aria-label={t("warning.important")} className="fg-warning-card">
            <span aria-hidden="true">⚠</span> {t("warning.home")}
          </div>

          <section aria-labelledby="steps-title" className="fg-section" id="como-funciona">
            <h2 id="steps-title">{t("home.how.title")}</h2>
            <ol className="fg-steps">
              <li className="fg-glass-card">
                <span className="fg-chip">1</span> <strong>{t("home.how.1.title")}</strong>
                <p>{t("home.how.1.text")}</p>
              </li>
              <li className="fg-glass-card">
                <span className="fg-chip">2</span> <strong>{t("home.how.2.title")}</strong>
                <p>{t("home.how.2.text")}</p>
              </li>
              <li className="fg-glass-card">
                <span className="fg-chip">3</span> <strong>{t("home.how.3.title")}</strong>
                <p>{t("home.how.3.text")}</p>
              </li>
            </ol>
            <p className="fg-muted" style={{ fontSize: 13 }}>
              <InputModeBadge mode="LIVE" /> <InputModeBadge mode="REPLAY" /> <InputModeBadge mode="SYNTHETIC" />{" "}
              {t("mode.explain")}
            </p>
          </section>

          <section aria-labelledby="minute-title" className="fg-section" id="teste-1-minuto">
            <h2 id="minute-title">{t("home.minute.title")}</h2>
            <p className="fg-muted">{t("home.minute.note")}</p>
            <ol className="fg-minute-steps">
              <li className="fg-glass-card">
                <span className="fg-chip">1</span>
                <p>{t("home.minute.1")}</p>
                <a className="fg-link" href="/demo">{t("home.minute.link1")}</a>
              </li>
              <li className="fg-glass-card">
                <span className="fg-chip">2</span>
                <p>{t("home.minute.2")}</p>
                <a className="fg-link" href="/demo">{t("home.minute.link2")}</a>
              </li>
              <li className="fg-glass-card">
                <span className="fg-chip">3</span>
                <p>{t("home.minute.3")}</p>
                <a className="fg-link" href="/spike.html">{t("home.minute.link3")}</a>
              </li>
            </ol>
            <p className="fg-home-links">
              <a className="fg-link" href="/demo" style={{ fontWeight: 700 }}>{t("home.links.demo")}</a>
              {" · "}
              <a className="fg-link" href="/benchmark">{t("home.links.benchmark")}</a>
              {" · "}
              <a className="fg-link" href="/spike.html">{t("home.links.spike")}</a>
            </p>
          </section>

          <section aria-labelledby="safety-title" className="fg-section" id="seguranca">
            <h2 id="safety-title">{t("home.safety.title")}</h2>
            <ul className="fg-principles">
              <li className="fg-glass-card fg-principle">
                <div><h3 className="fg-principle-title">{t("home.safety.1.title")}</h3><p>{t("home.safety.1.text")}</p></div>
              </li>
              <li className="fg-glass-card fg-principle">
                <div><h3 className="fg-principle-title">{t("home.safety.2.title")}</h3><p>{t("home.safety.2.text")}</p></div>
              </li>
              <li className="fg-glass-card fg-principle">
                <div><h3 className="fg-principle-title">{t("home.safety.3.title")}</h3><p>{t("home.safety.3.text")}</p></div>
              </li>
            </ul>
            <section aria-labelledby="privacidade" className="fg-glass-card fg-privacy">
              <h3 id="privacidade">{t("home.privacy.title")}</h3>
              <ul>
                <li><strong>{t("home.privacy.1.strong")}</strong> {t("home.privacy.1.text")}</li>
                <li><strong>{t("home.privacy.2.strong")}</strong> {t("home.privacy.2.text")}</li>
                <li><strong>{t("home.privacy.3.strong")}</strong> {t("home.privacy.3.text")}</li>
                <li>{t("home.privacy.4")}</li>
              </ul>
            </section>
          </section>

          <p className="fg-muted" style={{ fontSize: 12 }}>{t("home.footer.images")}</p>
          <SiteFooter />
        </div>
      </main>
    </>
  );
}

export function HomePage() {
  return V12_UX ? <LandingPage /> : <HomeLegacy />;
}
