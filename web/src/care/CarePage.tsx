/**
 * /care — painel mínimo do cuidador (G1). Modo TESTE: nenhum contato real.
 *
 * - Mostra incidentes da sessão de demo deste navegador (polling de 2 s).
 * - "Nenhum incidente identificado" NÃO significa "pessoa segura" (PRD §10).
 * - Backend fora do ar → "comunicação indisponível", nunca lista vazia (RF22).
 * - Recebimento/reconhecimento/resolução chegam nos próximos passos.
 */
import { useCallback, useEffect, useState } from "react";
import {
  ApiError,
  getTimeline,
  listIncidents,
  loadSession,
  restartDemo,
  type DemoSession,
  type Incident,
  type TimelineEntry,
} from "../api";

const POLL_MS = 2000;

const fmt = (iso: string) => new Date(iso).toLocaleString("pt-BR", { hour12: false });

const STATUS_LABEL: Record<string, string> = {
  CANDIDATE: "CANDIDATO: possível incidente, ainda não confirmado",
};

export function CarePage() {
  const [session, setSession] = useState<DemoSession | null>(() => loadSession());
  const [restarting, setRestarting] = useState(false);

  const restart = async () => {
    if (!confirm("Reiniciar a demo apaga todos os dados desta sessão de teste. Continuar?")) return;
    setRestarting(true);
    try {
      const s = await restartDemo(session);
      setSession(s);
      setIncidents(null);
      setSelected(null);
      setTimeline(null);
    } catch (e) {
      setCommError(`não foi possível reiniciar: ${String((e as Error).message)}`);
    } finally {
      setRestarting(false);
    }
  };
  const [incidents, setIncidents] = useState<Incident[] | null>(null);
  const [commError, setCommError] = useState<string | null>(null);
  const [lastOk, setLastOk] = useState<Date | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [timeline, setTimeline] = useState<TimelineEntry[] | null>(null);

  const refresh = useCallback(async () => {
    if (!session) return;
    try {
      setIncidents(await listIncidents(session));
      setCommError(null);
      setLastOk(new Date());
    } catch (e) {
      setCommError(e instanceof ApiError && e.status === 401 ? "sessão expirada ou inválida" : String((e as Error).message));
    }
  }, [session]);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, POLL_MS);
    return () => clearInterval(id);
  }, [refresh]);

  useEffect(() => {
    if (!session || !selected) return;
    getTimeline(session, selected)
      .then((r) => setTimeline(r.timeline))
      .catch((e) => setCommError(String((e as Error).message)));
  }, [session, selected, incidents]);

  return (
    <main style={{ fontFamily: "system-ui", maxWidth: 900, margin: "0 auto", padding: 16, textAlign: "left" }}>
      <div role="status" style={{ background: "#fff3cd", color: "#5c4400", padding: "8px 12px", borderRadius: 6, fontWeight: 600 }}>
        MODO TESTE · protótipo experimental · nenhum contato real é acionado · sem validação clínica
      </div>
      <h1>Painel do cuidador</h1>

      {!session ? (
        <p data-testid="no-session">
          Nenhuma sessão de demonstração neste navegador. Abra <a href="/spike.html">o spike de captura</a> para iniciar
          uma.
        </p>
      ) : (
        <>
          <p style={{ fontSize: 13, opacity: 0.8 }}>
            Sessão <code data-testid="session-id">{session.session_id}</code> · sujeito fictício{" "}
            <code>{session.subject_ref}</code> ·{" "}
            <button onClick={restart} disabled={restarting}>
              Reiniciar demo
            </button>
          </p>

          {commError ? (
            <p data-testid="comm-error" role="alert" style={{ color: "#a00000", fontWeight: 600 }}>
              ⚠ Comunicação indisponível: {commError}. Os dados abaixo podem estar desatualizados
              {lastOk ? ` (última atualização ${fmt(lastOk.toISOString())})` : ""}.
            </p>
          ) : (
            lastOk && <p style={{ fontSize: 12, opacity: 0.7 }}>Atualizado {fmt(lastOk.toISOString())}</p>
          )}

          {incidents === null ? (
            <p>Carregando…</p>
          ) : incidents.length === 0 ? (
            <p data-testid="no-incidents">
              Nenhum incidente identificado nesta sessão. <strong>Isso não significa que a pessoa está segura</strong>: a
              cobertura dos sensores pode estar ausente.
            </p>
          ) : (
            <ul style={{ listStyle: "none", padding: 0 }}>
              {incidents.map((inc) => (
                <li
                  key={inc.incident_id}
                  data-testid="incident"
                  style={{ border: "2px solid #c0392b", borderRadius: 8, padding: 12, marginBottom: 12 }}
                >
                  <div style={{ fontSize: 18, fontWeight: 700 }}>
                    <span data-testid="incident-status">{inc.status}</span>: {STATUS_LABEL[inc.status] ?? inc.status}
                  </div>
                  <div style={{ fontSize: 14 }}>
                    Criado {fmt(inc.created_at)} · motivo: <code>{inc.reasons.join(", ")}</code> · regra{" "}
                    <code>{inc.rule_version}</code>
                  </div>
                  <div style={{ fontSize: 14 }}>
                    Cobertura no momento:{" "}
                    {Object.entries(inc.coverage_snapshot).map(([k, v]) => (
                      <span key={k} style={{ marginRight: 8 }}>
                        {k}: <strong>{v === "UNKNOWN" ? "DESCONHECIDA" : v}</strong>
                      </span>
                    ))}
                  </div>
                  <div style={{ fontSize: 14 }}>
                    Entrega de alerta: <strong>{inc.delivery_status === "NOT_APPLICABLE" ? "nenhum alerta enviado (candidato)" : inc.delivery_status}</strong>
                  </div>
                  <button
                    style={{ marginTop: 8 }}
                    onClick={() => setSelected(selected === inc.incident_id ? null : inc.incident_id)}
                    aria-expanded={selected === inc.incident_id}
                  >
                    {selected === inc.incident_id ? "Ocultar timeline" : "Ver timeline e evidências"}
                  </button>
                  {selected === inc.incident_id && timeline && (
                    <ol data-testid="timeline" style={{ fontSize: 13 }}>
                      {timeline.map((e, i) => (
                        <li key={i} style={{ marginTop: 6 }}>
                          <strong>{fmt(e.at)}</strong> · {e.actor_type} ·{" "}
                          {e.type === "EVIDENCE" && e.evidence ? (
                            <>
                              evidência <code>{String(e.evidence.kind)}</code> ({String(e.evidence.source)},{" "}
                              {String(e.evidence.input_mode)}, fonte <code>{String(e.evidence.source_id)}</code>,
                              detector <code>{String(e.evidence.detector_version)}</code>)
                              <pre style={{ fontSize: 11, background: "#f4f4f4", padding: 6, overflowX: "auto" }}>
                                {JSON.stringify(e.evidence.features, null, 2)}
                              </pre>
                            </>
                          ) : (
                            <>
                              transição {e.from_status ?? "∅"} → <strong>{e.to_status}</strong> (regra{" "}
                              <code>{e.rule_version}</code>; {e.reasons.join(", ")})
                            </>
                          )}
                        </li>
                      ))}
                    </ol>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </main>
  );
}
