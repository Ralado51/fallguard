/**
 * /care — painel do cuidador. Modo TESTE: nenhum contato real.
 *
 * - Incidentes da sessão de demo deste navegador em TEMPO REAL via SSE (PRD §8.5):
 *   snapshot ao conectar/reconectar, depois eventos. Sem polling.
 * - Conexão caiu ou sem heartbeat → "comunicação indisponível" e reconexão com backoff;
 *   a lista anterior fica marcada como possivelmente desatualizada (RF22), nunca vazia.
 * - "Nenhum incidente identificado" NÃO significa "pessoa segura" (PRD §10).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  acknowledgeIncident,
  ApiError,
  getTimeline,
  loadSession,
  requestManualHelp,
  resolveIncident,
  restartDemo,
  sendCheckIn,
  sendReceipt,
  type Coverage,
  type CoverageState,
  type DemoSession,
  type Incident,
  type TimelineEntry,
} from "../api";
import { StreamError, streamSessionEvents } from "../sse";
import { Brand } from "../ui/Brand";
import { SiteFooter } from "../ui/SiteFooter";

/** Sem nenhum evento (nem heartbeat de 15 s) por este tempo → conexão considerada morta. */
const STALE_MS = 35_000;
const BACKOFF_MAX_MS = 15_000;

const fmt = (iso: string) => new Date(iso).toLocaleString("pt-BR", { hour12: false });

const STATUS_LABEL: Record<string, string> = {
  CANDIDATE: "CANDIDATO: possível incidente, ainda não confirmado",
  CHECK_IN: "AGUARDANDO CONFIRMAÇÃO da pessoa (check-in de teste)",
  ALERT_PENDING: "ALERTA DE TESTE PENDENTE",
  ALERT_SENT: "ALERTA DE TESTE ENVIADO ao painel",
  RECEIVED: "RECEBIDO pelo painel (confirmação técnica)",
  ACKNOWLEDGED: "RECONHECIDO pelo cuidador (não significa atendimento)",
  RESOLVED: "RESOLVIDO",
};

type Conn = "connecting" | "live" | "down";

const MODALITY_LABEL = { VISION: "Visão (câmera)", IMU: "Movimento (IMU de pulso)" } as const;
const COVERAGE_LABEL: Record<CoverageState, string> = {
  AVAILABLE: "DISPONÍVEL",
  DEGRADED: "DEGRADADA",
  UNAVAILABLE: "INDISPONÍVEL",
  UNKNOWN: "DESCONHECIDA",
};
// Cor só reforça; o estado está sempre escrito (PRD §10: não depender só de cor).
const COVERAGE_STYLE: Record<CoverageState, { bg: string; fg: string; icon: string }> = {
  AVAILABLE: { bg: "var(--fg-ok-bg)", fg: "var(--fg-ok-text)", icon: "●" },
  DEGRADED: { bg: "var(--fg-warn-bg)", fg: "var(--fg-warn-text)", icon: "◐" },
  UNAVAILABLE: { bg: "var(--fg-alert-bg)", fg: "var(--fg-alert-text)", icon: "○" },
  UNKNOWN: { bg: "var(--fg-neutral-bg)", fg: "var(--fg-neutral-text)", icon: "?" },
};

export function CarePage() {
  const [session, setSession] = useState<DemoSession | null>(() => loadSession());
  const [restarting, setRestarting] = useState(false);
  const [incidents, setIncidents] = useState<Incident[] | null>(null);
  const [commError, setCommError] = useState<string | null>(null);
  const [conn, setConn] = useState<Conn>("connecting");
  const [lastOk, setLastOk] = useState<Date | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [timeline, setTimeline] = useState<TimelineEntry[] | null>(null);
  const [ended, setEnded] = useState(false);
  const [coverage, setCoverage] = useState<Coverage | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [resolveReasons, setResolveReasons] = useState<Record<string, string>>({});
  const receiptSent = useRef<Set<string>>(new Set());
  const lastEventAt = useRef(0);

  const upsertIncident = useCallback(
    (inc: Incident) =>
      setIncidents((prev) => {
        const rest = (prev ?? []).filter((i) => i.incident_id !== inc.incident_id);
        return [inc, ...rest].sort((a, b) => b.created_at.localeCompare(a.created_at));
      }),
    [],
  );

  // RF17: "recebido" só após confirmação técnica. O painel confirma ao receber o alerta pelo stream.
  const maybeConfirmReceipt = useCallback(
    (inc: Incident) => {
      if (inc.status !== "ALERT_SENT" || receiptSent.current.has(inc.incident_id) || !session) return;
      receiptSent.current.add(inc.incident_id);
      sendReceipt(session, inc.incident_id)
        .then((updated) => upsertIncident(updated))
        .catch((e) => {
          receiptSent.current.delete(inc.incident_id);
          setActionError(`falha ao confirmar recebimento: ${String((e as Error).message)}`);
        });
    },
    [session, upsertIncident],
  );

  const runAction = async (fn: () => Promise<Incident>) => {
    setActionError(null);
    try {
      const updated = await fn();
      upsertIncident(updated);
    } catch (e) {
      setActionError(String((e as Error).message || e));
    }
  };

  const restart = async () => {
    if (!confirm("Reiniciar a demo apaga todos os dados desta sessão de teste. Continuar?")) return;
    setRestarting(true);
    try {
      const s = await restartDemo(session);
      setIncidents(null);
      setSelected(null);
      setTimeline(null);
      setEnded(false);
      setSession(s);
    } catch (e) {
      setCommError(`não foi possível reiniciar: ${String((e as Error).message)}`);
    } finally {
      setRestarting(false);
    }
  };

  // Stream SSE com reconexão (backoff exponencial) e watchdog de heartbeat.
  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    let ctrl: AbortController | null = null;
    let attempt = 0;
    const watchdog = setInterval(() => {
      if (ctrl && lastEventAt.current && Date.now() - lastEventAt.current > STALE_MS) ctrl.abort(); // conexão morta
    }, 5_000);
    // O navegador avisa que ficou offline: derruba já, sem esperar o watchdog (RF22).
    const onOffline = () => ctrl?.abort();
    window.addEventListener("offline", onOffline);

    (async () => {
      while (!cancelled) {
        ctrl = new AbortController();
        setConn((c) => (c === "down" ? "down" : "connecting"));
        try {
          await streamSessionEvents(
            session,
            (e) => {
              lastEventAt.current = Date.now();
              attempt = 0;
              setConn("live");
              setCommError(null);
              setLastOk(new Date());
              if (e.event === "snapshot") {
                const d = e.data as { incidents: Incident[]; coverage?: Coverage };
                setIncidents(d.incidents);
                d.incidents.forEach(maybeConfirmReceipt);
                if (d.coverage) setCoverage(d.coverage);
              } else if (e.event === "coverage") {
                setCoverage(e.data as Coverage);
              } else if (e.event === "incident") {
                const inc = e.data as Incident;
                upsertIncident(inc);
                maybeConfirmReceipt(inc);
              } else if (e.event === "session_ended") {
                cancelled = true;
                setEnded(true);
              }
            },
            ctrl.signal,
          );
          if (cancelled) break;
          throw new Error(ctrl.signal.aborted ? "conexão perdida" : "stream encerrado pelo servidor");
        } catch (e) {
          if (cancelled) break;
          if ((e instanceof StreamError || e instanceof ApiError) && e.status === 401) {
            setEnded(true);
            break;
          }
          setConn("down");
          setCommError(ctrl?.signal.aborted ? "conexão perdida" : String((e as Error).message || e));
        }
        const delay = Math.min(BACKOFF_MAX_MS, 1000 * 2 ** attempt++);
        await new Promise((r) => setTimeout(r, delay));
      }
    })();

    return () => {
      cancelled = true;
      clearInterval(watchdog);
      window.removeEventListener("offline", onOffline);
      ctrl?.abort();
    };
  }, [session, maybeConfirmReceipt, upsertIncident]);

  useEffect(() => {
    if (!session || !selected) return;
    getTimeline(session, selected)
      .then((r) => setTimeline(r.timeline))
      .catch((e) => setCommError(String((e as Error).message)));
  }, [session, selected, incidents]);

  return (
    <main id="conteudo" tabIndex={-1} className="fg-page">
      <a className="skip-link" href="#conteudo">Pular para o conteúdo</a>
      <Brand />
      <div role="status" aria-live="polite" className="fg-banner">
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
            <button type="button" onClick={restart} disabled={restarting}>
              Reiniciar demo
            </button>{" "}
            <button
                          type="button"
              data-testid="manual-help"
              onClick={() => runAction(() => requestManualHelp(session, "pedido manual de teste"))}
            >
              Pedir ajuda (teste, sem sensores)
            </button>
          </p>
          {actionError && (
            <p data-testid="action-error" role="alert" aria-live="assertive" className="fg-alert">
              Falha na ação: {actionError}
            </p>
          )}

          {ended ? (
            <p data-testid="session-ended" role="alert" aria-live="assertive" className="fg-alert">
              Esta sessão de demonstração foi encerrada ou expirou. Use "Reiniciar demo" para começar outra.
            </p>
          ) : commError || conn === "down" ? (
            <p data-testid="comm-error" role="alert" aria-live="assertive" className="fg-alert">
              ⚠ Comunicação indisponível: {commError ?? "reconectando"}. Tentando reconectar. Os dados abaixo podem
              estar desatualizados{lastOk ? ` (última atualização ${fmt(lastOk.toISOString())})` : ""}.
            </p>
          ) : (
            <p data-testid="conn-state" style={{ fontSize: 12, opacity: 0.7 }}>
              {conn === "live" ? "● Conectado em tempo real" : "Conectando…"}
              {lastOk ? ` · último sinal ${fmt(lastOk.toISOString())}` : ""}
            </p>
          )}

          {coverage && (
            <section aria-label="Cobertura dos sensores" aria-live="polite" data-testid="coverage" style={{ margin: "12px 0" }}>
              <h2 style={{ fontSize: 16, margin: "4px 0" }}>Cobertura dos sensores</h2>
              {coverage.overall === "NO_COVERAGE" && (
                <p
                  data-testid="no-coverage"
                  role="alert" aria-live="assertive"
                  className="fg-alert-strong"
                >
                  SEM COBERTURA: nenhum sensor está observando agora. Possíveis incidentes NÃO seriam detectados.
                  Incidentes já abertos continuam abertos.
                </p>
              )}
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {(["VISION", "IMU"] as const).map((m) => {
                  const c = coverage.modalities[m];
                  const st = COVERAGE_STYLE[c.state];
                  return (
                    <div
                      key={m}
                      data-testid={`coverage-${m}`}
                      style={{ background: st.bg, color: st.fg, padding: "8px 12px", borderRadius: 6, minWidth: 260 }}
                    >
                      <div style={{ fontWeight: 700 }}>
                        {st.icon} {MODALITY_LABEL[m]}: <span data-testid={`coverage-${m}-state`}>{COVERAGE_LABEL[c.state]}</span>
                      </div>
                      <div style={{ fontSize: 12 }}>
                        {c.state === "UNKNOWN"
                          ? "Nenhum sinal recebido desta fonte nesta sessão."
                          : `Último sinal às ${new Date(
                              new Date(coverage.evaluated_at).getTime() - (c.age_s ?? 0) * 1000,
                            ).toLocaleTimeString("pt-BR", { hour12: false })} · ${c.input_mode ?? ""}`}
                        {c.reasons.length > 0 && c.state !== "UNKNOWN" && (
                          <>
                            {" "}
                            · motivo: <code>{c.reasons.join(", ")}</code>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <p style={{ fontSize: 11, opacity: 0.7, margin: "4px 0" }}>
                Regras {coverage.policy.rules_version}: degradada após {coverage.policy.stale_after_s} s sem sinal,
                indisponível após {coverage.policy.unavailable_after_s} s (valores de demonstração, não clínicos).
              </p>
            </section>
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
                  className="fg-card" style={{ borderColor: "var(--fg-alert-border)", marginBottom: 12 }}
                >
                  <div style={{ fontSize: 18, fontWeight: 700 }}>
                    <span data-testid="incident-status">{inc.status}</span>: {STATUS_LABEL[inc.status] ?? inc.status}
                  </div>
                  <a
                    data-testid="incident-page-link"
                    href={`/incidents/${encodeURIComponent(inc.incident_id)}`}
                    style={{ fontSize: 13 }}
                  >
                    Abrir página do incidente (timeline completa)
                  </a>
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
                  {inc.resolution_reason && (
                    <div style={{ fontSize: 14 }} data-testid="resolution-reason">
                      Motivo da resolução: <strong>{inc.resolution_reason}</strong>
                    </div>
                  )}
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
                    {inc.status === "CHECK_IN" && (
                      <>
                        <button
                          type="button"
                          data-testid="checkin-ok"
                          onClick={() => runAction(() => sendCheckIn(session, inc.incident_id, "ok"))}
                        >
                          Estou bem (teste)
                        </button>
                        <button
                          type="button"
                          data-testid="checkin-help"
                          onClick={() => runAction(() => sendCheckIn(session, inc.incident_id, "need_help"))}
                        >
                          Preciso de ajuda (teste)
                        </button>
                      </>
                    )}
                    {inc.status === "RECEIVED" && (
                      <button
                          type="button"
                        data-testid="ack-button"
                        onClick={() => runAction(() => acknowledgeIncident(session, inc.incident_id))}
                      >
                        Reconhecer alerta (não é atendimento)
                      </button>
                    )}
                    {inc.status !== "RESOLVED" && (
                      <>
                        <input
                          data-testid="resolve-reason"
                          aria-label={`Motivo da resolução do incidente ${inc.incident_id}`}
                          placeholder="Motivo da resolução (teste)"
                          value={resolveReasons[inc.incident_id] ?? ""}
                          onChange={(e) => setResolveReasons((r) => ({ ...r, [inc.incident_id]: e.target.value }))}
                        />
                        <button
                          type="button"
                          data-testid="resolve-button"
                          disabled={!(resolveReasons[inc.incident_id] ?? "").trim()}
                          onClick={() =>
                            runAction(() =>
                              resolveIncident(session, inc.incident_id, (resolveReasons[inc.incident_id] ?? "").trim()),
                            )
                          }
                        >
                          Registrar resolução
                        </button>
                      </>
                    )}
                    <button
                          type="button"
                      onClick={() => setSelected(selected === inc.incident_id ? null : inc.incident_id)}
                      aria-expanded={selected === inc.incident_id}
                    >
                      {selected === inc.incident_id ? "Ocultar timeline" : "Ver timeline e evidências"}
                    </button>
                  </div>
                  {selected === inc.incident_id && timeline && (
                    <ol data-testid="timeline" style={{ fontSize: 13 }}>
                      {timeline.map((e, i) => (
                        <li key={i} style={{ marginTop: 6 }}>
                          <strong>{fmt(e.at)}</strong> · {e.actor_type} ·{" "}
                          {e.type === "EVIDENCE" && e.evidence ? (
                            <>
                              evidência <code>{String(e.evidence.kind)}</code> ({String(e.evidence.source)},{" "}
                              {String(e.evidence.input_mode)}, fonte <code>{String(e.evidence.source_id)}</code>,
                              detector <code>{String(e.evidence.detector_version)}</code>
                              {e.evidence.ordering === "out_of_order" && (
                                <>
                                  {" "}· <strong data-testid="evidence-out-of-order">fora de ordem</strong> (atraso{" "}
                                  {String(e.evidence.delay_s ?? "?")} s)
                                </>
                              )}
                              )
                              <pre style={{ fontSize: 11, padding: 6, overflowX: "auto" }}>
                                {JSON.stringify(e.evidence.features, null, 2)}
                              </pre>
                            </>
                          ) : e.type === "FUSION" ? (
                            <>
                              fusão (regra <code>{e.rule_version}</code>): {e.reasons.join(", ")}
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
      <SiteFooter />
    </main>
  );
}
