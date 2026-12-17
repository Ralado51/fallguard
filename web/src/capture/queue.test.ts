import { describe, expect, it } from "vitest";
import { CaptureApiError, type EvidenceV2Ack } from "./captureApi";
import {
  CAPTURE_OUTBOX_KEY,
  CaptureQueue,
  type CaptureQueueItem,
  type CaptureStorage,
} from "./queue";

class MemStorage implements CaptureStorage {
  data = new Map<string, string>();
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

const ack = (status: "accepted" | "duplicate" = "accepted"): EvidenceV2Ack => ({
  status,
  event_id: "evt-1",
  received_at: "2026-12-17T00:00:00Z",
  incident_id: "inc-1",
  duplicate: status === "duplicate",
});

const env = (id = "evt-1") => ({ event_id: id, kind: "POSSIBLE_IMPACT", features: { a: 1 } });

describe("CaptureQueue", () => {
  it("usa chave própria e não duplica por (session_id, event_id)", () => {
    const storage = new MemStorage();
    const q = new CaptureQueue({ storage, send: async () => ack(), now: () => 1000 });
    const a = q.enqueue("s1", env("evt-1"));
    const b = q.enqueue("s1", env("evt-1"));
    expect(a.state).toBe("pending");
    expect(b).toEqual(a);
    expect(q.list()).toHaveLength(1);
    q.enqueue("s2", env("evt-1"));
    expect(q.list()).toHaveLength(2);
    expect(storage.getItem(CAPTURE_OUTBOX_KEY)).not.toBeNull();
    expect(JSON.parse(storage.getItem(CAPTURE_OUTBOX_KEY)!)).toHaveLength(2);
  });

  it("confirma entregue só depois da resposta do servidor", async () => {
    let resolveSend!: (a: EvidenceV2Ack) => void;
    const q = new CaptureQueue({
      storage: new MemStorage(),
      send: () => new Promise<EvidenceV2Ack>((r) => (resolveSend = r)),
      now: () => 1000,
    });
    q.enqueue("s1", env());
    const p = q.flush();
    expect(q.list()[0].state).toBe("pending");
    expect(q.list()[0].ack).toBeUndefined();
    resolveSend(ack());
    await p;
    const done = q.list()[0];
    expect(done.state).toBe("delivered");
    expect(done.ack?.incident_id).toBe("inc-1");
    expect(q.counts()).toEqual({ pending: 0, delivered: 1, failed: 0 });
  });

  it("falha de rede/5xx reagenda com backoff e reenvia o mesmo event_id", async () => {
    let now = 10_000;
    let calls = 0;
    const sentIds: string[] = [];
    const q = new CaptureQueue({
      storage: new MemStorage(),
      now: () => now,
      backoffBaseMs: 1000,
      backoffMaxMs: 4000,
      send: async (item: CaptureQueueItem) => {
        calls += 1;
        sentIds.push(item.event_id);
        if (calls === 1) throw new CaptureApiError(0, "comunicação indisponível");
        if (calls === 2) throw new CaptureApiError(503, "indisponível");
        return ack("duplicate");
      },
    });
    q.enqueue("s1", env("evt-1"));
    await q.flush();
    let it = q.list()[0];
    expect(it.state).toBe("pending");
    expect(it.attempts).toBe(1);
    expect(it.next_attempt_at).toBe(11_000);

    await q.flush();
    expect(calls).toBe(1);

    now = 11_000;
    await q.flush();
    it = q.list()[0];
    expect(calls).toBe(2);
    expect(it.next_attempt_at).toBe(13_000);

    now = 13_000;
    await q.flush();
    it = q.list()[0];
    expect(calls).toBe(3);
    expect(it.state).toBe("delivered");
    expect(it.ack?.status).toBe("duplicate");
    expect(sentIds).toEqual(["evt-1", "evt-1", "evt-1"]);
  });

  it("4xx permanente vira falhou sem retentar", async () => {
    let calls = 0;
    const q = new CaptureQueue({
      storage: new MemStorage(),
      now: () => 0,
      send: async () => {
        calls += 1;
        throw new CaptureApiError(422, "envelope inválido");
      },
    });
    q.enqueue("s1", env());
    await q.flush();
    expect(calls).toBe(1);
    expect(q.list()[0].state).toBe("failed");
    expect(q.list()[0].reason).toBe("rejeitado_pelo_servidor");
    await q.flush();
    expect(calls).toBe(1);
  });

  it("recupera pendentes após recarregar e respeita limite de tamanho", async () => {
    const storage = new MemStorage();
    const first = new CaptureQueue({
      storage,
      now: () => 0,
      send: async () => {
        throw new CaptureApiError(0, "fora do ar");
      },
    });
    first.enqueue("s1", env("evt-persist"));
    await first.flush();
    expect(first.list()[0].state).toBe("pending");

    const second = new CaptureQueue({
      storage,
      now: () => 5000,
      send: async () => ack(),
    });
    expect(second.list()[0].state).toBe("pending");
    await second.flush();
    expect(second.list()[0].state).toBe("delivered");

    const big = second.enqueue("s1", { event_id: "evt-big", payload: "x".repeat(20000) });
    expect(big.state).toBe("failed");
    expect(big.reason).toMatch(/^tamanho_maximo_excedido/);
  });
});
