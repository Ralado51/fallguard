/**
 * Janela rolante de mobilidade (~10 s) da captura web v1.2.
 *
 * Separada da janela de impacto de 1,5 s: acumula as mesmas amostras de acelerômetro já
 * lidas (t_ms, ax, ay, az) e monta o pedido de POST /v1/v2/mobility/analyze com refs dos
 * event_ids de evidência já enviados naquela janela. Funções puras para teste unitário.
 */
import type { BodyPosition, MotionSample } from "./envelope";
import type { MobilityCapability, MobilityRequest, MobilitySample } from "./captureApi";

export const MOBILITY_WINDOW_MS = 10_000;
export const MOBILITY_MIN_SAMPLES = 10;
export const MOBILITY_MAX_SAMPLES = 1200;
export const MOBILITY_MAX_REFS = 16;
export const MOBILITY_PROVENANCE_REF = "web-capture-browser-sensors-v1";

export interface MobilityRef {
  event_id: string;
  at: number;
}

const round = (v: number, digits: number) => {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
};

/** Mantém apenas as amostras dos últimos ~10 s (e no máximo 1200). */
export function trimMobilitySamples(samples: MotionSample[], nowMs: number): MotionSample[] {
  const cutoff = nowMs - MOBILITY_WINDOW_MS;
  const kept = samples.filter((s) => s.t_ms >= cutoff);
  return kept.length > MOBILITY_MAX_SAMPLES ? kept.slice(-MOBILITY_MAX_SAMPLES) : kept;
}

/** Converte amostras da captura em {t_s relativo, ax, ay, az} (10..1200). */
export function buildMobilitySamples(samples: MotionSample[]): MobilitySample[] {
  const ordered = [...samples].sort((a, b) => a.t_ms - b.t_ms).filter(
    (s) => [s.t_ms, s.ax, s.ay, s.az].every((v) => Number.isFinite(v)),
  );
  if (ordered.length < 2) return [];
  const base = ordered[0].t_ms;
  const sliced = ordered.length > MOBILITY_MAX_SAMPLES ? ordered.slice(-MOBILITY_MAX_SAMPLES) : ordered;
  return sliced.map((s) => ({
    t_s: round((s.t_ms - base) / 1000, 3),
    ax: round(s.ax, 4),
    ay: round(s.ay, 4),
    az: round(s.az, 4),
  }));
}

/** refs = event_ids dos envelopes já enviados na janela atual (máximo 16, sem repetir). */
export function pickMobilityRefs(refs: MobilityRef[], nowMs: number): string[] {
  const cutoff = nowMs - MOBILITY_WINDOW_MS;
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const r of refs) {
    if (r.at < cutoff || seen.has(r.event_id)) continue;
    seen.add(r.event_id);
    ids.push(r.event_id);
  }
  return ids.slice(-MOBILITY_MAX_REFS);
}

export function buildMobilityRequest(p: {
  sessionId: string;
  deviceId: string;
  bodyPosition: BodyPosition;
  inputMode: "LIVE" | "SYNTHETIC";
  capabilities: MobilityCapability[];
  samples: MobilitySample[];
  refs: string[];
  observedAt: string;
}): MobilityRequest | null {
  if (p.samples.length < MOBILITY_MIN_SAMPLES || p.samples.length > MOBILITY_MAX_SAMPLES) return null;
  if (p.refs.length === 0 || p.refs.length > MOBILITY_MAX_REFS) return null;
  return {
    session_id: p.sessionId,
    device_id: p.deviceId,
    device_kind: "PHONE_ANDROID",
    body_position: p.bodyPosition,
    input_mode: p.inputMode,
    source_id: MOBILITY_PROVENANCE_REF,
    provenance: { mode: p.inputMode, ref: MOBILITY_PROVENANCE_REF, hardware_verified: false },
    capabilities: p.capabilities,
    clock_state: "UNSYNCED",
    samples: p.samples,
    refs: p.refs,
    observed_at: p.observedAt,
  };
}
