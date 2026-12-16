/**
 * /incidents/{id} — timeline e evidências de um incidente da própria sessão (PRD §10, RF23).
 * Modo TESTE. Incidente de outra sessão é indistinguível de inexistente (404, RF25).
 */
import { useEffect, useState } from "react";
import { getTimeline, loadSession, type DemoSession, type Incident, type TimelineEntry } from "../api";
import { Brand } from "../ui/Brand";
import { SiteFooter } from "../ui/SiteFooter";

const fmt = (iso: string) => new Date(iso).toLocaleString("pt-BR", { hour12: false });

export function IncidentPage({ incidentId }: { incidentId: string }) {
  const [session] = useState<DemoSession | null>(() => loadSession());
  const [incident, setIncident] = useState<Incident | null>(null);
  const [timeline, setTimeline] = useState<TimelineEntry[] | null>(null);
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
      })
      .catch((e) => {
        if (!cancelled) setError(String((e as Error).message || e));
      });
    return () => {
      cancelled = true;
    };
  }, [session, incidentId]);

  return (
    <main className="fg-page">
      <Brand />
      <div role="status" className="fg-banner">
        MODO TESTE · protótipo experimental · sem validação clínica
      </div>
      <h1>Incidente <code data-testid="incident-page-id">{incidentId}</code></h1>
      <p>
        <a href="/care">← Painel do cuidador</a> · <a href="/demo">Demonstração</a>
      </p>

      {!session ? (
        <p data-testid="incident-no-session">Nenhuma sessão de demonstração neste navegador.</p>
      ) : error ? (
        <p data-testid="incident-error" role="alert" className="fg-alert">
          Incidente não encontrado nesta sessão: {error}
        </p>
      ) : !incident || !timeline ? (
        <p>Carregando…</p>
      ) : (
        <>
          <section data-testid="incident-page-summary" className="fg-card" style={{ borderColor: "var(--fg-alert-border)" }}>
            <div style={{ fontSize: 18, fontWeight: 700 }}>
              Estado: <span data-testid="incident-page-status">{incident.status}</span>
            </div>
            <p style={{ fontSize: 14 }}>
              Criado {fmt(incident.created_at)} · atualizado {fmt(incident.updated_at)} · ator{" "}
              <code>{incident.actor_type}</code> · regra <code>{incident.rule_version}</code> · política{" "}
              <code>{incident.policy_version}</code> · auditoria v{incident.audit_version}
            </p>
            <p style={{ fontSize: 14 }}>
              Motivos: <code>{incident.reasons.join(", ")}</code>
            </p>
            <p style={{ fontSize: 14 }}>
              Cobertura no momento:{" "}
              {Object.keys(incident.coverage_snapshot).length === 0
                ? "sem sensores (pedido manual)"
                : Object.entries(incident.coverage_snapshot)
                    .map(([k, v]) => `${k}: ${v === "UNKNOWN" ? "DESCONHECIDA" : v}`)
                    .join(" · ")}
            </p>
            <p style={{ fontSize: 14 }}>
              Entrega do alerta: <strong>{incident.delivery_status}</strong>
              {incident.resolution_reason && (
                <>
                  {" "}· motivo da resolução: <strong>{incident.resolution_reason}</strong>
                </>
              )}
            </p>
          </section>

          <h2 style={{ fontSize: 16 }}>Timeline (append-only)</h2>
          <ol data-testid="incident-page-timeline" style={{ fontSize: 13 }}>
            {timeline.map((e, i) => (
              <li key={i} style={{ marginTop: 6 }}>
                <strong>{fmt(e.at)}</strong> · {e.actor_type} ·{" "}
                {e.type === "EVIDENCE" && e.evidence ? (
                  <>
                    evidência <code>{String(e.evidence.kind)}</code> ({String(e.evidence.source)},{" "}
                    {String(e.evidence.input_mode)}, fonte <code>{String(e.evidence.source_id)}</code>, detector{" "}
                    <code>{String(e.evidence.detector_version)}</code>, qualidade{" "}
                    <code>{String((e.evidence as { quality?: { state?: string } }).quality?.state ?? "")}</code>)
                    {e.evidence.ordering === "out_of_order" && (
                      <>
                        {" "}· <strong data-testid="evidence-out-of-order">fora de ordem</strong> · atraso{" "}
                        {String(e.evidence.delay_s ?? "?")} s
                      </>
                    )}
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
        </>
      )}
      <SiteFooter />
    </main>
  );
}
