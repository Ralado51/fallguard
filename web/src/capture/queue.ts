/**
 * Fila idempotente da página de captura v1.2 (chave própria, separada da outbox v1).
 * Idempotência local por (session_id, event_id); o servidor também é idempotente pelo
 * mesmo par. A confirmação "entregue" só ocorre após a resposta do servidor.
 */
import type { EvidenceV2Ack } from "./captureApi";

export const CAPTURE_OUTBOX_KEY = "fallguard.capture.outbox.v1";
export const CAPTURE_QUEUE_MAX_ITEMS = 50;
export const CAPTURE_QUEUE_MAX_BYTES = 16 * 1024;
export const CAPTURE_QUEUE_MAX_AGE_MS = 15 * 60_000;
export const CAPTURE_QUEUE_BACKOFF_BASE_MS = 1_000;
export const CAPTURE_QUEUE_BACKOFF_MAX_MS = 8_000;

export type CaptureQueueState = "pending" | "delivered" | "failed";

export interface CaptureQueueItem {
  session_id: string;
  event_id: string;
  envelope: Record<string, unknown>;
  created_at: number;
  state: CaptureQueueState;
  attempts: number;
  next_attempt_at: number;
  last_error?: string;
  reason?: string;
  ack?: Pick<EvidenceV2Ack, "status" | "incident_id" | "received_at">;
}

export interface CaptureStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

class MemoryStorage implements CaptureStorage {
  private data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
}

function defaultStorage(): CaptureStorage {
  try {
    if (typeof localStorage !== "undefined") return localStorage;
  } catch {
    /* acesso bloqueado */
  }
  return new MemoryStorage();
}

export interface CaptureQueueOptions {
  storage?: CaptureStorage;
  send: (item: CaptureQueueItem) => Promise<EvidenceV2Ack>;
  now?: () => number;
  maxItems?: number;
  maxAgeMs?: number;
  maxBytes?: number;
  backoffBaseMs?: number;
  backoffMaxMs?: number;
  onChange?: (items: CaptureQueueItem[]) => void;
}

const keyOf = (i: { session_id: string; event_id: string }) => `${i.session_id}|${i.event_id}`;

function isRetryable(e: unknown): boolean {
  const status = (e as { status?: number } | null)?.status;
  if (typeof status !== "number") return true;
  return status === 0 || status === 429 || status >= 500;
}

export class CaptureQueue {
  private readonly storage: CaptureStorage;
  private send: (item: CaptureQueueItem) => Promise<EvidenceV2Ack>;
  private readonly now: () => number;
  private readonly maxItems: number;
  private readonly maxAgeMs: number;
  private readonly maxBytes: number;
  private readonly backoffBaseMs: number;
  private readonly backoffMaxMs: number;
  private readonly onChange?: (items: CaptureQueueItem[]) => void;
  private items: CaptureQueueItem[];
  private flushing = false;

  constructor(opts: CaptureQueueOptions) {
    this.storage = opts.storage ?? defaultStorage();
    this.send = opts.send;
    this.now = opts.now ?? (() => Date.now());
    this.maxItems = opts.maxItems ?? CAPTURE_QUEUE_MAX_ITEMS;
    this.maxAgeMs = opts.maxAgeMs ?? CAPTURE_QUEUE_MAX_AGE_MS;
    this.maxBytes = opts.maxBytes ?? CAPTURE_QUEUE_MAX_BYTES;
    this.backoffBaseMs = opts.backoffBaseMs ?? CAPTURE_QUEUE_BACKOFF_BASE_MS;
    this.backoffMaxMs = opts.backoffMaxMs ?? CAPTURE_QUEUE_BACKOFF_MAX_MS;
    this.onChange = opts.onChange;
    this.items = this.load();
  }

  private load(): CaptureQueueItem[] {
    try {
      const raw = this.storage.getItem(CAPTURE_OUTBOX_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (x): x is CaptureQueueItem =>
          !!x &&
          typeof x === "object" &&
          typeof (x as CaptureQueueItem).session_id === "string" &&
          typeof (x as CaptureQueueItem).event_id === "string" &&
          ["pending", "delivered", "failed"].includes((x as CaptureQueueItem).state),
      );
    } catch {
      return [];
    }
  }

  private persist() {
    try {
      this.storage.setItem(CAPTURE_OUTBOX_KEY, JSON.stringify(this.items));
    } catch {
      /* armazenamento indisponível: mantém em memória */
    }
    this.onChange?.(this.list());
  }

  setSender(send: (item: CaptureQueueItem) => Promise<EvidenceV2Ack>) {
    this.send = send;
  }

  list(): CaptureQueueItem[] {
    return this.items.map((i) => ({ ...i }));
  }

  counts(): Record<CaptureQueueState, number> {
    const c: Record<CaptureQueueState, number> = { pending: 0, delivered: 0, failed: 0 };
    for (const i of this.items) c[i.state] += 1;
    return c;
  }

  enqueue(sessionId: string, envelope: Record<string, unknown>): CaptureQueueItem {
    const eventId = String(envelope.event_id ?? "");
    if (!eventId) throw new Error("envelope sem event_id não pode entrar na fila");
    const k = keyOf({ session_id: sessionId, event_id: eventId });
    const existing = this.items.find((i) => keyOf(i) === k);
    if (existing) return { ...existing };

    const bytes = new TextEncoder().encode(JSON.stringify(envelope)).length;
    if (bytes > this.maxBytes) {
      const failed: CaptureQueueItem = {
        session_id: sessionId,
        event_id: eventId,
        envelope: {},
        created_at: this.now(),
        state: "failed",
        attempts: 0,
        next_attempt_at: this.now(),
        reason: `tamanho_maximo_excedido:${bytes}>${this.maxBytes}`,
      };
      this.items.push(failed);
      this.persist();
      return { ...failed };
    }
    if (this.items.length >= this.maxItems) {
      const finalized = this.items.findIndex((i) => i.state !== "pending");
      if (finalized >= 0) this.items.splice(finalized, 1);
      else {
        const failed: CaptureQueueItem = {
          session_id: sessionId,
          event_id: eventId,
          envelope: {},
          created_at: this.now(),
          state: "failed",
          attempts: 0,
          next_attempt_at: this.now(),
          reason: `fila_cheia:${this.maxItems}`,
        };
        this.items.push(failed);
        this.persist();
        return { ...failed };
      }
    }
    const item: CaptureQueueItem = {
      session_id: sessionId,
      event_id: eventId,
      envelope,
      created_at: this.now(),
      state: "pending",
      attempts: 0,
      next_attempt_at: this.now(),
    };
    this.items.push(item);
    this.persist();
    return { ...item };
  }

  async flush(): Promise<CaptureQueueItem[]> {
    if (this.flushing) return this.list();
    this.flushing = true;
    try {
      const now = this.now();
      let changed = false;
      for (const item of this.items) {
        if (item.state !== "pending") continue;
        if (now - item.created_at > this.maxAgeMs) {
          item.state = "failed";
          item.reason = "idade_maxima_excedida";
          changed = true;
          continue;
        }
        if (item.next_attempt_at > now) continue;
        try {
          const ack = await this.send({ ...item });
          item.state = "delivered";
          item.attempts += 1;
          item.ack = { status: ack.status, incident_id: ack.incident_id, received_at: ack.received_at };
          delete item.last_error;
          changed = true;
        } catch (e) {
          item.attempts += 1;
          item.last_error = String((e as Error)?.message ?? e);
          if (!isRetryable(e)) {
            item.state = "failed";
            item.reason = "rejeitado_pelo_servidor";
          } else {
            const delay = Math.min(this.backoffMaxMs, this.backoffBaseMs * 2 ** (item.attempts - 1));
            item.next_attempt_at = this.now() + delay;
          }
          changed = true;
        }
      }
      if (changed) this.persist();
      return this.list();
    } finally {
      this.flushing = false;
    }
  }

  clearFinalized(sessionId?: string) {
    const before = this.items.length;
    this.items = this.items.filter((i) => i.state === "pending" || (sessionId && i.session_id !== sessionId));
    if (this.items.length !== before) this.persist();
  }
}
