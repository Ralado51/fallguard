/**
 * /demo — entrada pública da demonstração (RF01, F01). MODO TESTE.
 * Cria/reaproveita sessão isolada sem pedir nome, telefone ou conta.
 */
import { useEffect, useState } from "react";
import {
  createIsolatedSession,
  ensureSession,
  loadSession,
  requestManualHelp,
  restartDemo,
  type DemoSession,
  type Incident,
} from "../api";
import { useI18n } from "../i18n/useI18n";
import { InputModeBadge } from "../ui/InputModeBadge";
import { SiteFooter } from "../ui/SiteFooter";
import { SiteHeader } from "../ui/SiteHeader";
import { TechnicalDetails } from "../ui/TechnicalDetails";
import { QuickTests } from "../ui/QuickTests";

const V12_UX = import.meta.env.VITE_V12_UX === "1";
import { runSyntheticDemoFlow } from "./syntheticFlow";

function PoseIcon() {
  return (
    <svg viewBox="0 0 48 48" width="32" height="32" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <rect x="6" y="10" width="36" height="26" rx="4" />
      <circle cx="24" cy="21" r="3" />
      <path d="M16 32l8-7 8 7M24 24v8M12 42h24" />
    </svg>
  );
}

function ImuIcon() {
  return (
    <svg viewBox="0 0 48 48" width="32" height="32" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 26h8l4-10 6 18 5-13 4 5h11" />
      <rect x="8" y="8" width="32" height="32" rx="6" />
    </svg>
  );
}

function CareIcon() {
  return (
    <svg viewBox="0 0 48 48" width="32" height="32" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 12h32v22H20l-8 6v-6H8z" />
      <path d="M16 22h16M16 28h10" />
    </svg>
  );
}

function BenchmarkIcon() {
  return (
    <svg viewBox="0 0 48 48" width="32" height="32" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 40h32M12 34V22M22 34V12M32 34V18M40 34V26" />
    </svg>
  );
}

const SCENARIOS = [
  {
    href: "/spike.html",
    title: "demo.scenario.pose.title",
    icon: <PoseIcon />,
    text: "demo.scenario.pose.text",
  },
  {
    href: "/monitor",
    title: "demo.scenario.imu.title",
    icon: <ImuIcon />,
    text: "demo.scenario.imu.text",
  },
  {
    href: "/care",
    title: "demo.scenario.care.title",
    icon: <CareIcon />,
    text: "demo.scenario.care.text",
  },
  {
    href: "/benchmark",
    title: "demo.scenario.benchmark.title",
    icon: <BenchmarkIcon />,
    text: "demo.scenario.benchmark.text",
  },
];

export function DemoPage() {
  const { t } = useI18n();
  const [session, setSession] = useState<DemoSession | null>(() => loadSession());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [askExisting, setAskExisting] = useState(false);
  const [manual, setManual] = useState<Incident | null>(null);
  const [flow, setFlow] = useState<{
    state: "idle" | "running" | "done" | "error";
    step?: "vision" | "fusion" | "care";
    incidentId?: string | null;
  }>({ state: "idle" });

  useEffect(() => {
    if (session) return;
    ensureSession()
      .then(setSession)
      .catch((e) => setError(t("demo.error.session", { error: String((e as Error).message) })));
  }, [session, t]);

  const restart = async () => {
    if (!confirm(t("demo.confirm.restart"))) return;
    setBusy(true);
    try {
      setSession(await restartDemo(session));
      setManual(null);
      setError(null);
      setFlow({ state: "idle" });
    } catch (e) {
      setError(t("demo.error.restart", { error: String((e as Error).message) }));
    } finally {
      setBusy(false);
    }
  };

  const runFlow = async () => {
    if (!session) return;
    setBusy(true);
    setError(null);
    setFlow({ state: "running", step: "vision" });
    try {
      const res = await runSyntheticDemoFlow(session, (step) => setFlow({ state: "running", step }));
      setFlow({ state: "done", incidentId: res.incidentId });
      // Fluxo guiado: segue para o painel do cuidador com o incidente já criado.
      window.setTimeout(() => window.location.assign("/care"), 400);
    } catch (e) {
      setFlow({ state: "error" });
      setError(t("demo.error.flow", { error: String((e as Error).message) }));
      setBusy(false);
    }
  };

  const enterAsCaregiver = async () => {
    const cur = loadSession();
    if (cur) {
      setAskExisting(true);
      return;
    }
    await createNewCaregiver();
  };
  const createNewCaregiver = async () => {
    setBusy(true);
    setError(null);
    try {
      await createIsolatedSession();
      window.location.assign("/care");
    } catch (e) {
      setError(t("demo.error.session", { error: String((e as Error).message) }));
      setBusy(false);
    }
  };
  const continueCurrent = () => {
    setAskExisting(false);
    window.location.assign("/care");
  };

  const pairPhone = async () => {
    setBusy(true);
    setError(null);
    try {
      await createIsolatedSession();
      window.location.assign("/care#parear");
    } catch (e) {
      setError(t("demo.error.session", { error: String((e as Error).message) }));
      setBusy(false);
    }
  };

  const askHelp = async () => {
    if (!session) return;
    setBusy(true);
    try {
      setManual(await requestManualHelp(session, "pedido manual de teste"));
      setError(null);
    } catch (e) {
      setError(t("demo.error.manual", { error: String((e as Error).message) }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <a className="skip-link" href="#conteudo">{t("skip")}</a>
      <SiteHeader />
      <main id="conteudo" tabIndex={-1} className="fg-page">
        <div role="status" aria-live="polite" className="fg-banner">
          {t("banner.test")}
        </div>
        <h1>{t("demo.title")}</h1>
        <p className="fg-muted">{t("demo.subtitle")}</p>
        {V12_UX && (
          <section className="fg-section-card" aria-label={t("eval.cta")} data-testid="eval-panel" style={{ marginBottom: 12 }}>
            <button type="button" className="fg-btn fg-btn-primary" data-testid="eval-enter-caregiver" onClick={enterAsCaregiver} disabled={busy}>
              {t("eval.cta")}
            </button>
            <p className="fg-muted" style={{ fontSize: 12, marginBottom: 0 }}>{t("eval.cta.hint")}</p>
            {askExisting && (
              <div className="fg-section-card" data-testid="demo-session-choice" role="dialog" aria-label={t("home.role.choose.title")}>
                <p><strong>{t("home.role.choose.title")}</strong></p>
                <div className="fg-demo-actions">
                  <button type="button" className="fg-btn fg-btn-secondary" data-testid="demo-continue-session" onClick={continueCurrent}>
                    {t("home.role.choose.continue")}
                  </button>
                  <button type="button" className="fg-btn fg-btn-primary" data-testid="demo-new-session" onClick={() => void createNewCaregiver()} disabled={busy}>
                    {t("home.role.choose.new")}
                  </button>
                </div>
              </div>
            )}
          </section>
        )}
        <section className="fg-section-card" aria-labelledby="demo-intro-title" data-testid="demo-intro">
          <h2 id="demo-intro-title" className="fg-card-title">{t("demo.intro.title")}</h2>
          <ol className="fg-plain-list">
            <li>{t("demo.intro.1")}</li>
            <li>{t("demo.intro.2")}</li>
            <li>{t("demo.intro.3")}</li>
          </ol>
          <p className="fg-muted" style={{ fontSize: 12 }}>{t("mode.explain")}</p>
        </section>

        {error && (
          <p data-testid="demo-error" role="alert" aria-live="assertive" className="fg-alert">
            {error}
          </p>
        )}

        {!session ? (
          <p className="fg-card">{t("demo.session.loading")}</p>
        ) : (
          <section aria-label={t("demo.session.aria")} data-testid="demo-session" className="fg-section-card">
            <h2 className="fg-card-title">{t("demo.session.title")}</h2>
            <div data-testid="demo-session-id">
              <p>
                {t("demo.session.plain", {
                  expires: new Date(session.expires_at).toLocaleString(t("lang.label") === "Language" ? "en-US" : "pt-BR", {
                    hour12: false,
                  }),
                })}
              </p>
              <TechnicalDetails testId="demo-session-tech">
                <p>
                  {t("demo.session.details", {
                    session: session.session_id,
                    subject: session.subject_ref,
                    expires: session.expires_at,
                  })}
                </p>
              </TechnicalDetails>
            </div>
            <div className="fg-demo-actions">
              <button type="button" className="fg-btn fg-btn-secondary" data-testid="demo-reset" onClick={restart} disabled={busy}>
                {t("demo.reset")}
              </button>
              <button
                type="button"
                data-testid="demo-manual-help"
                className="fg-btn fg-btn-danger"
                onClick={askHelp}
                disabled={busy}
              >
                <span aria-hidden="true">⚠</span> {t("demo.manual")}
              </button>
            </div>
            {manual && (
              <p data-testid="demo-manual-result" role="status" aria-live="polite" className="fg-card" style={{ marginTop: 12 }}>
                {t("demo.manual.result", { id: manual.incident_id, status: manual.status })}
              </p>
            )}
          </section>
        )}

        {V12_UX && <QuickTests onRunSynthetic={runFlow} onPairPhone={pairPhone} />}

        <section aria-labelledby="demo-flow" className="fg-section-card" style={{ marginTop: 16 }}>
          <h2 id="demo-flow" className="fg-card-title">{t("demo.flow.title")}</h2>
          <p className="fg-muted" style={{ fontSize: 13 }}>
            {t("demo.flow.desc", { mode: "SYNTHETIC" })}
          </p>
          <ol className="fg-demo-steps">
            <li>
              <span className="fg-chip">1</span> {t("demo.flow.step1")} <InputModeBadge mode="SYNTHETIC" />
            </li>
            <li>
              <span className="fg-chip">2</span> {t("demo.flow.step2.before")} <InputModeBadge mode="SYNTHETIC" />{" "}
              {t("demo.flow.step2.after")}
            </li>
            <li>
              <span className="fg-chip">3</span> {t("demo.flow.step3")}
            </li>
          </ol>
          <div className="fg-demo-actions">
            <button
              type="button"
              data-testid="demo-synthetic-flow"
              className="fg-btn fg-btn-primary"
              onClick={runFlow}
              disabled={busy || !session}
            >
              {t("demo.flow.button")}
            </button>
          </div>
          <p data-testid="demo-flow-status" role="status" aria-live="polite" style={{ marginTop: 10 }}>
            {flow.state === "idle" && t("demo.flow.idle")}
            {flow.state === "running" &&
              (flow.step === "vision"
                ? t("demo.flow.vision")
                : flow.step === "fusion"
                  ? t("demo.flow.fusion")
                  : t("demo.flow.care"))}
            {flow.state === "done" && t("demo.flow.done", { id: flow.incidentId ?? "—" })}
            {flow.state === "error" && t("demo.flow.error")}
          </p>
        </section>

        <section aria-labelledby="demo-steps" className="fg-section-card" style={{ marginTop: 16 }}>
          <h2 id="demo-steps" className="fg-card-title">{t("demo.steps.title")}</h2>
          <ol className="fg-demo-steps">
            <li>
              <span className="fg-chip">1</span> {t("demo.steps.1")} <a href="/spike.html">/spike.html</a>
            </li>
            <li>
              <span className="fg-chip">2</span> {t("demo.steps.2")} <a href="/monitor">/monitor</a>
            </li>
            <li>
              <span className="fg-chip">3</span> {t("demo.steps.3")} <a href="/care">/care</a>
            </li>
          </ol>
        </section>

        <section aria-labelledby="demo-scenarios" className="fg-section">
          <h2 id="demo-scenarios">{t("demo.scenarios.title")}</h2>
          <ul className="fg-scenario-grid">
            {SCENARIOS.map((s) => (
              <li key={s.href}>
                <a className="fg-scenario-card" href={s.href}>
                  <span className="fg-scenario-icon" aria-hidden="true">
                    {s.icon}
                  </span>
                  <span className="fg-scenario-body">
                    <strong className="fg-scenario-title">{t(s.title)}</strong>
                    <span className="fg-scenario-text">{t(s.text)}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>

        <p className="fg-muted" style={{ fontSize: 12 }}>
          {t("demo.note")}
        </p>
        <SiteFooter />
      </main>
    </>
  );
}
