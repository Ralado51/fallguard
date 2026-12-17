/**
 * Painel da fila experimental de entrega (RF28): estado visível
 * pendente / entregue / falhou. Experimental — fila local do navegador, não é o
 * transporte relógio–celular real.
 */
import type { OutboxItem } from "../outbox";

const STATE_LABEL: Record<OutboxItem["state"], string> = {
  pending: "PENDENTE",
  delivered: "ENTREGUE",
  failed: "FALHOU",
};

export function OutboxPanel({ items, sessionId }: { items: OutboxItem[]; sessionId?: string }) {
  const shown = sessionId ? items.filter((i) => i.session_id === sessionId) : items;
  if (shown.length === 0) return null;
  return (
    <section data-testid="outbox" className="fg-section-card" aria-label="Fila experimental de entrega">
      <h2 className="fg-card-title">Fila experimental de entrega (outbox)</h2>
      <p className="fg-muted" style={{ fontSize: 12 }}>
        Experimental: fila local do navegador para evidências quando a rede ou o backend cai. Retenta com backoff e
        mantém o mesmo <code>event_id</code> (sem duplicata). A confirmação “ENTREGUE” só aparece depois da resposta do
        servidor. Não é o transporte relógio–celular real.
      </p>
      <ul style={{ margin: 0, paddingLeft: 20 }}>
        {shown.map((i) => (
          <li key={`${i.session_id}|${i.event_id}`} data-testid="outbox-item" style={{ marginBottom: 6 }}>
            <strong data-testid="outbox-state">{STATE_LABEL[i.state]}</strong> · evento{" "}
            <code data-testid="outbox-event">{i.event_id}</code> · tentativas {i.attempts}
            {i.ack && (
              <>
                {" "}· <code>{i.ack.status}</code>
                {i.ack.incident_id ? ` → incidente ${i.ack.incident_id}` : ""}
              </>
            )}
            {i.last_error && (
              <>
                {" "}· último erro: <span data-testid="outbox-error">{i.last_error}</span>
              </>
            )}
            {i.reason && (
              <>
                {" "}· motivo: <span data-testid="outbox-reason">{i.reason}</span>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
