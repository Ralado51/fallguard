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
    <main id="conteudo" tabIndex={-1} style={{ fontFamily: "system-ui", maxWidth: 900, margin: "0 auto", padding: 16, textAlign: "left" }}>
      <a className="skip-link" href="#conteudo">Pular para o conteúdo</a>
      <div role="status" aria-live="polite" style={{ background: "#fff3cd", color: "#5c4400", padding: "8px 12px", borderRadius: 6, fontWeight: 600 }}>
        MODO TESTE · protótipo experimental · nenhum contato real é acionado · sem validação clínica
      </div>
      <h1>FallGuard — demonstração</h1>
      <p>
        Detecta possíveis quedas com evidências visuais e inerciais, mostra a cobertura de cada sensor e acompanha o
        ciclo do incidente. Não previne quedas e não substitui serviços de emergência.
      </p>

      {error && (
        <p data-testid="demo-error" role="alert" aria-live="assertive" style={{ color: "#a00000" }}>
          {error}
        </p>
      )}

      {!session ? (
        <p>Iniciando sessão de teste isolada (sem nome, telefone ou conta)…</p>
      ) : (
        <section aria-label="Sessão de teste" data-testid="demo-session">
          <p>
            Sessão isolada <code data-testid="demo-session-id">{session.session_id}</code> · sujeito fictício{" "}
            <code>{session.subject_ref}</code> · sem dados pessoais · expira em {new Date(session.expires_at).toLocaleString("pt-BR", { hour12: false })}
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" onClick={restart} disabled={busy}>
              Reiniciar demo
            </button>
            <button type="button" data-testid="demo-manual-help" onClick={askHelp} disabled={busy}>
              Pedir ajuda (teste, sem sensores)
            </button>
          </div>
          {manual && (
            <p data-testid="demo-manual-result" role="status" aria-live="polite">
              Pedido manual registrado: incidente <code>{manual.incident_id}</code> · estado{" "}
              <strong>{manual.status}</strong> · alerta de TESTE (nenhum contato real).
            </p>
          )}
        </section>
      )}

      <h2 style={{ fontSize: 18 }}>Cenários</h2>
      <ul>
        <li>
          <strong>Atividade normal / possível queda (visão):</strong> abra a captura local de pose em{" "}
          <a href="/spike.html">/spike.html</a> e escolha um vídeo autorizado (rotulado pelo manifesto) ou habilite a
          webcam.
        </li>
        <li>
          <strong>Replay IMU (série sintética) e cobertura dos sensores:</strong>{" "}
          <a href="/monitor">/monitor</a>.
        </li>
        <li>
          <strong>Painel do cuidador (alertas e timeline em tempo real):</strong> <a href="/care">/care</a>.
        </li>
        <li>
          <strong>Benchmark reproduzível (cenários sintéticos):</strong> <a href="/benchmark">/benchmark</a>.
        </li>
      </ul>
      <p style={{ fontSize: 12, opacity: 0.75 }}>
        A demonstração pública usa apenas dados fictícios/sintéticos. Nenhum dataset ou gravação humana é redistribuído
        aqui.
      </p>
    </main>
  );
}
