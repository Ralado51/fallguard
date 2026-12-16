/**
 * Qualidade do heartbeat de VISÃO a partir do estado RF05 (pura, testável).
 * Sem frame processado ainda = DEGRADED: ausência de dado nunca vira "VALID".
 */
import type { QualityResult } from "./quality";

export function visionHeartbeatQuality(q: QualityResult | null): { state: "VALID" | "DEGRADED"; reasons: string[] } {
  if (!q) return { state: "DEGRADED", reasons: ["no_frames_yet"] };
  if (q.state === "ADEQUATE") return { state: "VALID", reasons: [] };
  if (q.state === "NO_PERSON") return { state: "DEGRADED", reasons: ["no_person"] };
  return { state: "DEGRADED", reasons: q.reasons.length ? q.reasons.slice(0, 16) : ["degraded"] };
}
