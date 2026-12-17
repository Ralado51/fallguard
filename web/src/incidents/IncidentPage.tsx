/**
 * /incidents/{id} — timeline e evidências de um incidente da própria sessão (PRD §10, RF23).
 * Modo TESTE. Incidente de outra sessão é indistinguível de inexistente (404, RF25).
 */
import { useEffect, useState } from "react";
import {
  getIncidentSummary,
  getTimeline,
  loadSession,
  type DemoSession,
  type Incident,
  type IncidentSummary,
  type TimelineEntry,
} from "../api";
import { IncidentSummaryCard } from "../ui/IncidentSummaryCard";
import { InputModeBadge } from "../ui/InputModeBadge";
import { SiteFooter } from "../ui/SiteFooter";
import { SiteHeader } from "../ui/SiteHeader";

const fmt = (iso: string) => new Date(iso).toLocaleString("pt-BR", { hour12: false });

export function IncidentPage({ incidentId }: { incidentId: string }) {
  const [session] = useState<DemoSession | null>(() => loadSession());
  const [incident, setIncident] = useState<Incident | null>(null);
  const [timeline, setTimeline] = useState<TimelineEntry[] | null>(null);
  const [summary, setSummary] = useState<IncidentSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    getTimeline(session, incidentId)
      .then((r) => {
        if (cancelled) return;
        setIncident(r.incident);
        setTimeline(r.timeline);
        setError(null);
        // Resumo é acessório: falha vira "sem resumo", nunca derruba a timeline.
        getIncidentSummary(session, incidentId)
          .then((s) => {
            if (!cancelled) setSummary(s);
          })
          .catch(() => {
            if (!cancelled) setSummary(null);
          });
      })
      .catch((e) => {
        if (!cancelled) setError(String((e as Error).message || e));
      });
    return () => {
      cancelled = true;
    };
  }, [session, incidentId]);

  return (
    <>
      <a className="skip-link" href="#conteudo">Pular para o conteúdo</a>
      <SiteHeader />
      <main id="conteudo" tabIndex={-1} className="fg-page">
        <div role="status" aria-live="polite" className="fg-banner">
          MODO TESTE · protótipo experimental · sem validação clínica
        </div>
        <h1>
          Incidente <code data-testid="incident-page-id">{incidentId}</code>
        </h1>
        <p>
          <a className="fg-back-link" href="/care">
            ← Voltar ao painel do cuidador
          </a>{" "}
          ·{" "}
          <a className="fg-back-link" href="/demo">
            Demonstração
          </a>
        </p>

        {!session ? (
          <p data-testid="incident-no-session" className="fg-section-card">
            Nenhuma sessão de demonstração neste navegador.
          </p>
        ) : error ? (
          <p data-testid="incident-error" role="alert" aria-live="assertive" className="fg-alert">
            <span aria-hidden="true">⚠</span> Incidente não encontrado nesta sessão: {error}
          </p>
        ) : !incident || !timeline ? (
          <p>Carregando…</p>
        ) : (
          <>
            <section
              data-testid="incident-page-summary"
              className="fg-section-card"
              style={{ borderColor: "var(--fg-alert-border)" }}
            >
              <h2 className="fg-card-title">
                <span aria-hidden="true">⚠</span> Estado:{" "}
                <span data-testid="incident-page-status">{incident.status}</span>
              </h2>
              <div className="fg-summary-grid">
                <span>
                  Criado {fmt(incident.created_at)} · atualizado {fmt(incident.updated_at)} · ator{" "}
                  <code>{incident.actor_type}</code>
                </span>
                <span>
                  Regra <code>{incident.rule_version}</code> · política <code>{incident.policy_version}</code> · auditoria
                  v{incident.audit_version}
                </span>
                <span>
                  Motivos: <code>{incident.reasons.join(", ")}</code>
                </span>
                <span>
                  Cobertura no momento:{" "}
                  {Object.keys(incident.coverage_snapshot).length === 0
                    ? "sem sensores (pedido manual)"
                    : Object.entries(incident.coverage_snapshot)
                        .map(([k, v]) => `${k}: ${v === "UNKNOWN" ? "DESCONHECIDA" : v}`)
                        .join(" · ")}
                </span>
                <span>
                  Entrega do alerta: <strong>{incident.delivery_status}</strong>
                  {incident.resolution_reason && (
                    <>
                      {" "}· motivo da resolução: <strong>{incident.resolution_reason}</strong>
                    </>
                  )}
                </span>
              </div>
            </section>

            {summary && <IncidentSummaryCard summary={summary} />}

            <section className="fg-section" aria-labelledby="timeline-title">
              <h2 id="timeline-title">Timeline (append-only)</h2>
              <ol data-testid="incident-page-timeline" className="fg-timeline">
                {timeline.map((e, i) => (
                  <li
                    key={i}
                    className={
                      e.type === "FUSION"
                        ? "fg-timeline-fusion"
                        : e.type === "TRANSITION" && e.to_status === "RESOLVED"
                          ? ""
                          : "fg-timeline-alert"
                    }
                  >
                    <span aria-hidden="true">
                      {e.type === "EVIDENCE" ? "▣ " : e.type === "FUSION" ? "◈ " : "➜ "}
                    </span>
                    <strong>{fmt(e.at)}</strong> · {e.actor_type} ·{" "}
                    {e.type === "EVIDENCE" && e.evidence ? (
                      <>
                        evidência <code>{String(e.evidence.kind)}</code> ({String(e.evidence.source)},{" "}
                        <InputModeBadge
                          mode={String(e.evidence.input_mode) as "LIVE" | "REPLAY" | "SYNTHETIC"}
                        />, fonte <code>{String(e.evidence.source_id)}</code>, detector{" "}
                        <code>{String(e.evidence.detector_version)}</code>, qualidade{" "}
                        <code>{String((e.evidence as { quality?: { state?: string } }).quality?.state ?? "")}</code>)
                        {e.evidence.ordering === "out_of_order" && (
                          <>
                            {" "}· <strong data-testid="evidence-out-of-order">fora de ordem</strong> · atraso{" "}
                            {String(e.evidence.delay_s ?? "?")} s
                          </>
                        )}
                        <pre>{JSON.stringify(e.evidence.features, null, 2)}</pre>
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
            </section>
          </>
        )}
        <SiteFooter />
      </main>
    </>
  );
}
