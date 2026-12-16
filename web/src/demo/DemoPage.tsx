/**
 * /demo — entrada pública da demonstração (RF01, F01). MODO TESTE.
 * Cria/reaproveita sessão isolada sem pedir nome, telefone ou conta.
 */
import { useEffect, useState } from "react";
import {
  ensureSession,
  loadSession,
  requestManualHelp,
  restartDemo,
  type DemoSession,
  type Incident,
} from "../api";
import { SiteFooter } from "../ui/SiteFooter";
import { SiteHeader } from "../ui/SiteHeader";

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
    title: "Captura de pose",
    icon: <PoseIcon />,
    text: "Vídeo autorizado (REPLAY/SYNTHETIC) ou webcam (LIVE) com pose estimada localmente no navegador.",
  },
  {
    href: "/monitor",
    title: "Monitor IMU e cobertura",
    icon: <ImuIcon />,
    text: "Replay da série inercial sintética, análise da janela e heartbeat de cobertura por modalidade.",
  },
  {
    href: "/care",
    title: "Painel do cuidador",
    icon: <CareIcon />,
    text: "Cobertura, incidentes em tempo real, check-in de teste, reconhecimento e resolução na timeline.",
  },
  {
    href: "/benchmark",
    title: "Benchmark",
    icon: <BenchmarkIcon />,
    text: "Métricas reproduzíveis apenas sobre cenários SINTÉTICOS autorais, com denominadores e limitações.",
  },
];

export function DemoPage() {
  const [session, setSession] = useState<DemoSession | null>(() => loadSession());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState<Incident | null>(null);

  useEffect(() => {
    if (session) return;
    ensureSession()
      .then(setSession)
      .catch((e) => setError(`Não foi possível iniciar a sessão de teste: ${String((e as Error).message)}`));
  }, [session]);

  const restart = async () => {
    if (!confirm("Reiniciar a demo apaga todos os dados desta sessão de teste. Continuar?")) return;
    setBusy(true);
    try {
      setSession(await restartDemo(session));
      setManual(null);
      setError(null);
    } catch (e) {
      setError(`Não foi possível reiniciar: ${String((e as Error).message)}`);
    } finally {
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
      setError(`Falha no pedido manual: ${String((e as Error).message)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <a className="skip-link" href="#conteudo">Pular para o conteúdo</a>
      <SiteHeader />
      <main id="conteudo" tabIndex={-1} className="fg-page">
        <div role="status" aria-live="polite" className="fg-banner">
          MODO TESTE · protótipo experimental · nenhum contato real é acionado · sem validação clínica
        </div>
        <h1>Demonstração</h1>
        <p className="fg-muted">
          Protótipo experimental de identificação de possíveis quedas e coordenação de resposta. Nenhum contato real é
          acionado; dados fictícios e sintéticos.
        </p>

        {error && (
          <p data-testid="demo-error" role="alert" aria-live="assertive" className="fg-alert">
            {error}
          </p>
        )}

        {!session ? (
          <p className="fg-card">Iniciando sessão de teste isolada (sem nome, telefone ou conta)…</p>
        ) : (
          <section aria-label="Sessão de teste" data-testid="demo-session" className="fg-section-card">
            <h2 className="fg-card-title">Sessão de teste isolada</h2>
            <p>
              Sessão <code data-testid="demo-session-id">{session.session_id}</code> · sujeito fictício{" "}
              <code>{session.subject_ref}</code> · sem dados pessoais · expira em{" "}
              {new Date(session.expires_at).toLocaleString("pt-BR", { hour12: false })}
            </p>
            <div className="fg-demo-actions">
              <button type="button" className="fg-btn fg-btn-secondary" onClick={restart} disabled={busy}>
                Reiniciar demo
              </button>
              <button
                type="button"
                data-testid="demo-manual-help"
                className="fg-btn fg-btn-danger"
                onClick={askHelp}
                disabled={busy}
              >
                <span aria-hidden="true">⚠</span> Pedir ajuda (teste, sem sensores)
              </button>
            </div>
            {manual && (
              <p data-testid="demo-manual-result" role="status" aria-live="polite" className="fg-card" style={{ marginTop: 12 }}>
                Pedido manual registrado: incidente <code>{manual.incident_id}</code> · estado{" "}
                <strong>{manual.status}</strong> · alerta de TESTE (nenhum contato real).
              </p>
            )}
          </section>
        )}

        <section aria-labelledby="demo-steps" className="fg-section-card" style={{ marginTop: 16 }}>
          <h2 id="demo-steps" className="fg-card-title">Passo a passo da demonstração</h2>
          <ol className="fg-demo-steps">
            <li>
              <span className="fg-chip">1</span> <strong>Captura</strong> — abra <a href="/spike.html">a captura de pose</a>{" "}
              e escolha um vídeo autorizado ou habilite a webcam.
            </li>
            <li>
              <span className="fg-chip">2</span> <strong>Monitor</strong> — em <a href="/monitor">/monitor</a>, use a série
              IMU sintética e acompanhe a cobertura dos sensores.
            </li>
            <li>
              <span className="fg-chip">3</span> <strong>Cuidador</strong> — em <a href="/care">/care</a>, faça o check-in
              de teste, reconheça o alerta e registre a resolução.
            </li>
          </ol>
        </section>

        <section aria-labelledby="demo-scenarios" className="fg-section">
          <h2 id="demo-scenarios">Cenários</h2>
          <ul className="fg-scenario-grid">
            {SCENARIOS.map((s) => (
              <li key={s.href}>
                <a className="fg-scenario-card" href={s.href}>
                  <span className="fg-scenario-icon" aria-hidden="true">
                    {s.icon}
                  </span>
                  <span className="fg-scenario-body">
                    <strong className="fg-scenario-title">{s.title}</strong>
                    <span className="fg-scenario-text">{s.text}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>

        <p className="fg-muted" style={{ fontSize: 12 }}>
          A demonstração pública usa apenas dados fictícios/sintéticos. Nenhum dataset ou gravação humana é
          redistribuído aqui.
        </p>
        <SiteFooter />
      </main>
    </>
  );
}
