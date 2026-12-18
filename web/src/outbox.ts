/**
 * RF28 (P1, EXPERIMENTAL): fila de entrega pendente (outbox) no cliente.
 *
 * Quando a rede ou o backend cai, a evidência já gerada localmente fica guardada
 * (localStorage) e é reenviada com backoff exponencial, com o MESMO event_id
 * (idempotência por (session_id, event_id) no servidor: sem duplicata). A confirmação
 * ("entregue") só acontece depois da resposta do servidor — nunca antes.
 *
 * Limites de engenharia para demo: tamanho máximo por item e número de itens; idade
 * máxima antes de marcar como "falhou". NÃO é o transporte relógio–celular real (Wear OS
 * Data Layer / Android, M12 continua P1 não implementado); é uma fila local do navegador.
 */
import type { EvidenceAck } from "./api";

export const OUTBOX_KEY = "fallguard.outbox.v1";
export const OUTBOX_MAX_ITEMS = 50;
export const OUTBOX_MAX_BYTES = 16 * 1024; // mesmo limite do backend (MAX_BODY_BYTES)
export const OUTBOX_MAX_AGE_MS = 15 * 60_000;
export const OUTBOX_BACKOFF_BASE_MS = 1_000;
export const OUTBOX_BACKOFF_MAX_MS = 8_000;

export type OutboxState = "pending" | "delivered" | "failed";

export interface OutboxItem {
  session_id: string;
  event_id: string;
  evidence: Record<string, unknown>;
  created_at: number;
  state: OutboxState;
  attempts: number;
  next_attempt_at: number;
  last_error?: string;
  reason?: string;
  ack?: Pick<EvidenceAck, "status" | "incident_id" | "received_at">;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

class MemoryStorage implements StorageLike {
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

function defaultStorage(): StorageLike {
  try {
    if (typeof localStorage !== "undefined") return localStorage;
  } catch {
    /* acesso bloqueado */
  }
  return new MemoryStorage();
}

export class OutboxFullError extends Error {}
export class OutboxTooLargeError extends Error {}

export interface OutboxOptions {
  storage?: StorageLike;
  send: (item: OutboxItem) => Promise<EvidenceAck>;
  now?: () => number;
  maxItems?: number;
  maxAgeMs?: number;
  maxBytes?: number;
  backoffBaseMs?: number;
  backoffMaxMs?: number;
  onChange?: (items: OutboxItem[]) => void;
}

function keyOf(item: { session_id: string; event_id: string }): string {
  return `${item.session_id}|${item.event_id}`;
}

function isRetryable(e: unknown): boolean {
  // ApiError com status 0 = falha de rede; 5xx e 429 são temporários. 4xx restantes = permanentes.
  const status = (e as { status?: number } | null)?.status;
  if (typeof status !== "number") return true;
  return status === 0 || status === 429 || status >= 500;
}

export class Outbox {
  private readonly storage: StorageLike;
  private send: (item: OutboxItem) => Promise<EvidenceAck>;
  private readonly now: () => number;
  private readonly maxItems: number;
  private readonly maxAgeMs: number;
  private readonly maxBytes: number;
  private readonly backoffBaseMs: number;
  private readonly backoffMaxMs: number;
  private readonly onChange?: (items: OutboxItem[]) => void;
  private items: OutboxItem[];
  private flushing = false;

  constructor(opts: OutboxOptions) {
    this.storage = opts.storage ?? defaultStorage();
    this.send = opts.send;
    this.now = opts.now ?? (() => Date.now());
    this.maxItems = opts.maxItems ?? OUTBOX_MAX_ITEMS;
    this.maxAgeMs = opts.maxAgeMs ?? OUTBOX_MAX_AGE_MS;
    this.maxBytes = opts.maxBytes ?? OUTBOX_MAX_BYTES;
    this.backoffBaseMs = opts.backoffBaseMs ?? OUTBOX_BACKOFF_BASE_MS;
    this.backoffMaxMs = opts.backoffMaxMs ?? OUTBOX_BACKOFF_MAX_MS;
    this.onChange = opts.onChange;
    this.items = this.load();
  }

  private load(): OutboxItem[] {
    try {
      const raw = this.storage.getItem(OUTBOX_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (x): x is OutboxItem =>
          !!x &&
          typeof x === "object" &&
          typeof (x as OutboxItem).session_id === "string" &&
          typeof (x as OutboxItem).event_id === "string" &&
          ["pending", "delivered", "failed"].includes((x as OutboxItem).state),
      );
    } catch {
      return [];
    }
  }

  private persist() {
    try {
      this.storage.setItem(OUTBOX_KEY, JSON.stringify(this.items));
    } catch {
      /* armazenamento indisponível: mantém em memória */
    }
    this.onChange?.(this.list());
  }

  /** Atualiza a função de envio (ex.: quando a sessão do React é carregada). */
  setSender(send: (item: OutboxItem) => Promise<EvidenceAck>) {
    this.send = send;
  }

  /** Itens em ordem de criação (cópia). */
  list(): OutboxItem[] {
    return this.items.map((i) => ({ ...i }));
  }

  /** Enfileira a evidência. Idempotente por (session_id, event_id): não cria duplicata. */
  enqueue(sessionId: string, evidence: Record<string, unknown>): OutboxItem {
    const eventId = String(evidence.event_id ?? "");
    if (!eventId) throw new Error("evidência sem event_id não pode entrar na fila");
    const k = keyOf({ session_id: sessionId, event_id: eventId });
    const existing = this.items.find((i) => keyOf(i) === k);
    if (existing) return { ...existing };

    const bytes = new TextEncoder().encode(JSON.stringify(evidence)).length;
    if (bytes > this.maxBytes) {
      // Registra como falhou para ficar visível; nunca é enviado.
      const failed: OutboxItem = {
        session_id: sessionId,
        event_id: eventId,
        evidence: {},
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
      // Descarta os mais antigos já finalizados para abrir espaço; se não houver, rejeita.
      const finalized = this.items.findIndex((i) => i.state !== "pending");
      if (finalized >= 0) this.items.splice(finalized, 1);
      else {
        const failed: OutboxItem = {
          session_id: sessionId,
          event_id: eventId,
          evidence: {},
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
    const item: OutboxItem = {
      session_id: sessionId,
      event_id: eventId,
      evidence,
      created_at: this.now(),
      state: "pending",
      attempts: 0,
      next_attempt_at: this.now(),
    };
    this.items.push(item);
    this.persist();
    return { ...item };
  }

  hasPending(sessionId?: string): boolean {
    return this.items.some((i) => i.state === "pending" && (!sessionId || i.session_id === sessionId));
  }

  /**
   * Tenta entregar os itens pendentes vencidos. Confirmação só depois da resposta do
   * servidor; falha de rede/5xx reagenda com backoff; idade máxima ou 4xx → "falhou".
   */
  async flush(): Promise<OutboxItem[]> {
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
        // Confirmação só após a resposta: nada muda antes do await resolver.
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

  /**
   * Recarrega o estado persistido (ex.: outra aba gravou no mesmo `localStorage`).
   * Não altera nada se o armazenamento estiver vazio/indisponível.
   */
  reload(): OutboxItem[] {
    const loaded = this.load();
    if (loaded.length > 0 || this.items.length === 0) {
      this.items = loaded;
      this.onChange?.(this.list());
    }
    return this.list();
  }

  /** Remove itens já finalizados (entregues/falhados) — usado ao reiniciar a demo. */
  clearFinalized(sessionId?: string) {
    const before = this.items.length;
    this.items = this.items.filter((i) => i.state === "pending" || (sessionId && i.session_id !== sessionId));
    if (this.items.length !== before) this.persist();
  }
}
