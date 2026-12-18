import { describe, expect, it } from "vitest";
import { ApiError, type EvidenceAck } from "./api";
import { OUTBOX_KEY, Outbox, type OutboxItem, type StorageLike } from "./outbox";

class MemStorage implements StorageLike {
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

const ack = (status: "accepted" | "duplicate" = "accepted"): EvidenceAck => ({
  status,
  event_id: "evt-1",
  received_at: "2026-12-16T00:00:00Z",
  incident_id: "inc-1",
  note: null,
});

const ev = (id = "evt-1") => ({ event_id: id, kind: "POSSIBLE_POSTURE_TRANSITION", features: { a: 1 } });

describe("Outbox (RF28 experimental)", () => {
  it("persiste localmente e não duplica por (session_id, event_id)", () => {
    const storage = new MemStorage();
    const ob = new Outbox({ storage, send: async () => ack(), now: () => 1000 });
    const a = ob.enqueue("s1", ev("evt-1"));
    const b = ob.enqueue("s1", ev("evt-1"));
    expect(a.state).toBe("pending");
    expect(b).toEqual(a);
    expect(ob.list()).toHaveLength(1);
    // Mesmo event_id em outra sessão é outro item (chave inclui session_id).
    ob.enqueue("s2", ev("evt-1"));
    expect(ob.list()).toHaveLength(2);
    expect(JSON.parse(storage.getItem(OUTBOX_KEY)!)).toHaveLength(2);
  });

  it("só confirma 'entregue' depois da resposta do servidor", async () => {
    const storage = new MemStorage();
    let resolveSend!: (a: EvidenceAck) => void;
    const send = () => new Promise<EvidenceAck>((r) => (resolveSend = r));
    const ob = new Outbox({ storage, send, now: () => 1000 });
    ob.enqueue("s1", ev());
    const p = ob.flush();
    // Antes da resposta: continua pendente, sem confirmação.
    expect(ob.list()[0].state).toBe("pending");
    expect(ob.list()[0].ack).toBeUndefined();
    resolveSend(ack());
    await p;
    const done = ob.list()[0];
    expect(done.state).toBe("delivered");
    expect(done.ack?.incident_id).toBe("inc-1");
    expect(JSON.parse(storage.getItem(OUTBOX_KEY)!)[0].state).toBe("delivered");
  });

  it("falha de rede reagenda com backoff e entrega depois, sem criar outro item", async () => {
    let now = 10_000;
    let calls = 0;
    const sentIds: string[] = [];
    const ob = new Outbox({
      storage: new MemStorage(),
      now: () => now,
      backoffBaseMs: 1000,
      backoffMaxMs: 4000,
      send: async (item: OutboxItem) => {
        calls += 1;
        sentIds.push(item.event_id);
        if (calls === 1) throw new ApiError(0, "comunicação indisponível");
        if (calls === 2) throw new ApiError(503, "indisponível");
        return ack("duplicate");
      },
    });
    ob.enqueue("s1", ev("evt-1"));
    await ob.flush();
    let it = ob.list()[0];
    expect(it.state).toBe("pending");
    expect(it.attempts).toBe(1);
    expect(it.next_attempt_at).toBe(11_000);

    // Antes do backoff: não tenta de novo.
    await ob.flush();
    expect(calls).toBe(1);

    now = 11_000;
    await ob.flush();
    it = ob.list()[0];
    expect(calls).toBe(2);
    expect(it.state).toBe("pending");
    expect(it.next_attempt_at).toBe(13_000); // backoff dobrou

    now = 13_000;
    await ob.flush();
    it = ob.list()[0];
    expect(calls).toBe(3);
    expect(it.state).toBe("delivered");
    expect(it.ack?.status).toBe("duplicate");
    expect(ob.list()).toHaveLength(1); // nenhuma duplicata
    expect(sentIds).toEqual(["evt-1", "evt-1", "evt-1"]); // mesmo event_id em todas as tentativas
  });

  it("rejeição permanente do servidor (4xx) vira 'falhou' sem retentar", async () => {
    let calls = 0;
    const ob = new Outbox({
      storage: new MemStorage(),
      now: () => 0,
      send: async () => {
        calls += 1;
        throw new ApiError(409, "event_id já usado com conteúdo diferente");
      },
    });
    ob.enqueue("s1", ev());
    await ob.flush();
    expect(calls).toBe(1);
    expect(ob.list()[0].state).toBe("failed");
    expect(ob.list()[0].reason).toBe("rejeitado_pelo_servidor");
    await ob.flush();
    expect(calls).toBe(1);
  });

  it("respeita limite de tamanho e de número de itens", async () => {
    const ob = new Outbox({
      storage: new MemStorage(),
      now: () => 0,
      maxBytes: 50,
      maxItems: 2,
      send: async () => ack(),
    });
    const big = ob.enqueue("s1", { event_id: "evt-big", payload: "x".repeat(200) });
    expect(big.state).toBe("failed");
    expect(big.reason).toMatch(/^tamanho_maximo_excedido/);

    const ob2 = new Outbox({ storage: new MemStorage(), now: () => 0, maxItems: 2, send: async () => ack() });
    ob2.enqueue("s1", ev("a"));
    ob2.enqueue("s1", ev("b"));
    const third = ob2.enqueue("s1", ev("c"));
    expect(third.state).toBe("failed");
    expect(third.reason).toBe("fila_cheia:2");
    expect(ob2.list()).toHaveLength(3);
    expect(ob2.list().filter((i) => i.state === "pending")).toHaveLength(2);
  });

  it("limite de idade marca 'falhou' sem enviar", async () => {
    let now = 0;
    let calls = 0;
    const ob = new Outbox({
      storage: new MemStorage(),
      now: () => now,
      maxAgeMs: 5000,
      send: async () => {
        calls += 1;
        return ack();
      },
    });
    ob.enqueue("s1", ev());
    now = 6000;
    await ob.flush();
    expect(calls).toBe(0);
    expect(ob.list()[0].state).toBe("failed");
    expect(ob.list()[0].reason).toBe("idade_maxima_excedida");
  });

  it("recupera itens pendentes após recarregar (nova instância lê o armazenamento)", async () => {
    const storage = new MemStorage();
    let fail = true;
    const first = new Outbox({
      storage,
      now: () => 0,
      send: async () => {
        throw new ApiError(0, "fora do ar");
      },
    });
    first.enqueue("s1", ev("evt-persist"));
    await first.flush();
    expect(first.list()[0].state).toBe("pending");

    const sent: string[] = [];
    const second = new Outbox({
      storage,
      now: () => 5000,
      send: async (item) => {
        sent.push(item.event_id);
        fail = false;
        return ack();
      },
    });
    expect(second.list()[0].state).toBe("pending");
    await second.flush();
    expect(fail).toBe(false);
    expect(sent).toEqual(["evt-persist"]);
    expect(second.list()[0].state).toBe("delivered");
  });

  it("M15: recarrega estado gravado por outra aba e entrega sem duplicar", async () => {
    const storage = new MemStorage();
    let now = 1000;
    const a = new Outbox({ storage, send: async () => ack(), now: () => now });
    const b = new Outbox({ storage, send: async () => ack("duplicate"), now: () => now });
    a.enqueue("s1", ev("evt-tab"));
    b.reload();
    expect(b.list()).toHaveLength(1);
    expect(b.list()[0].event_id).toBe("evt-tab");
    await b.flush();
    a.reload();
    expect(a.list()[0].state).toBe("delivered");
    // Mesma chave em outra aba continua idempotente.
    a.enqueue("s1", ev("evt-tab"));
    expect(a.list()).toHaveLength(1);
  });

  it("M15: simulação de 24 h offline com backoff limitado e entrega ao voltar a rede", async () => {
    const storage = new MemStorage();
    let now = 0;
    let online = false;
    let sends = 0;
    const attemptTimes: number[] = [];
    const ob = new Outbox({
      storage,
      now: () => now,
      maxAgeMs: 25 * 3600_000,
      backoffBaseMs: 1000,
      backoffMaxMs: 8000,
      send: async () => {
        sends += 1;
        attemptTimes.push(now);
        if (!online) throw new ApiError(503, "indisponível");
        return ack();
      },
    });
    ob.enqueue("s1", ev("evt-24h"));
    // 24 h de quedas: flush a cada 8 s simulados.
    for (let t = 0; t <= 24 * 3600_000; t += 8000) {
      now = t;
      await ob.flush();
    }
    expect(ob.list()[0].state).toBe("pending");
    expect(sends).toBeGreaterThan(1000);
    // Intervalo entre tentativas nunca passa do teto de backoff (8 s + passo de 8 s).
    for (let i = 1; i < attemptTimes.length; i++) {
      expect(attemptTimes[i] - attemptTimes[i - 1]).toBeLessThanOrEqual(16_000);
    }
    online = true;
    now += 8000;
    await ob.flush();
    expect(ob.list()[0].state).toBe("delivered");
    expect(ob.list()[0].ack?.incident_id).toBe("inc-1");
  });

  it("M15: idade máxima expira item pendente mesmo com falhas contínuas", async () => {
    let now = 0;
    const ob = new Outbox({
      storage: new MemStorage(),
      now: () => now,
      maxAgeMs: 3600_000,
      send: async () => {
        throw new ApiError(503, "indisponível");
      },
    });
    ob.enqueue("s1", ev("evt-exp"));
    now = 3600_001;
    await ob.flush();
    expect(ob.list()[0].state).toBe("failed");
    expect(ob.list()[0].reason).toBe("idade_maxima_excedida");
  });
});
