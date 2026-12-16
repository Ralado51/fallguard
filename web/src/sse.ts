/**
 * Cliente SSE sobre fetch (PRD §8.5 /v1/events/stream).
 * Não usa EventSource: ele não envia cabeçalhos, e o token iria na URL (vaza em logs).
 */
import type { DemoSession } from "./api";

export interface SseEvent {
  event: string;
  data: unknown;
}

/** Parser incremental de text/event-stream. Devolve os eventos completos e o resto pendente. */
export function parseSseChunk(buffer: string): { events: SseEvent[]; rest: string } {
  const events: SseEvent[] = [];
  const normalized = buffer.replace(/\r\n/g, "\n");
  const blocks = normalized.split("\n\n");
  const rest = blocks.pop() ?? "";
  for (const block of blocks) {
    let event = "message";
    const data: string[] = [];
    for (const line of block.split("\n")) {
      if (line.startsWith(":")) continue; // comentário
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
    }
    if (data.length === 0) continue;
    const raw = data.join("\n");
    let parsed: unknown = raw;
    try {
      parsed = JSON.parse(raw);
    } catch {
      /* dado não-JSON é entregue como texto */
    }
    events.push({ event, data: parsed });
  }
  return { events, rest };
}

export class StreamError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Abre o stream da sessão e chama onEvent para cada evento até o fim/erro/abort. */
export async function streamSessionEvents(
  session: DemoSession,
  onEvent: (e: SseEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const res = await fetch("/v1/events/stream", {
    // Painel do cuidador usa a credencial CAREGIVER da própria sessão (RF25).
    headers: { Accept: "text/event-stream", Authorization: `Bearer ${session.caregiver_token}` },
    signal,
    cache: "no-store",
  });
  if (!res.ok || !res.body) throw new StreamError(res.status, `stream recusado (HTTP ${res.status})`);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    const { events, rest } = parseSseChunk(buf + value);
    buf = rest;
    for (const e of events) onEvent(e);
  }
}
