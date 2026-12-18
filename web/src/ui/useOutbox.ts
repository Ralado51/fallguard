import { useCallback, useEffect, useState } from "react";
import type { EvidenceAck } from "../api";
import { OUTBOX_KEY, Outbox, type OutboxItem } from "../outbox";

/** Hook da fila experimental (RF28): persiste, retenta com backoff e expõe o estado. */
export function useOutbox(send: (item: OutboxItem) => Promise<EvidenceAck>) {
  const [outbox] = useState(
    () =>
      new Outbox({
        send: async () => {
          throw new Error("remetente ainda não configurado");
        },
      }),
  );
  useEffect(() => {
    outbox.setSender(send);
  }, [outbox, send]);
  const [items, setItems] = useState<OutboxItem[]>(() => outbox.list());
  const refresh = useCallback(() => setItems(outbox.list()), [outbox]);
  const enqueue = useCallback(
    (sessionId: string, evidence: Record<string, unknown>) => {
      const item = outbox.enqueue(sessionId, evidence);
      refresh();
      return item;
    },
    [outbox, refresh],
  );
  useEffect(() => {
    const tick = () => {
      if (!outbox.hasPending()) return;
      outbox
        .flush()
        .then(refresh)
        .catch(() => refresh());
    };
    const syncAndTick = () => {
      outbox.reload();
      tick();
    };
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === null || ev.key === OUTBOX_KEY) syncAndTick();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") syncAndTick();
    };
    const timer = setInterval(tick, 1000);
    window.addEventListener("online", tick);
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", tick);
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [outbox, refresh]);
  return { items, enqueue, refresh, outbox };
}
