import { describe, expect, it } from "vitest";
import type { TimelineEntry } from "../api";
import { fusionSources, incidentSensors } from "./incidentTimeline";

const t = (key: string, vars?: Record<string, string | number>) => {
  const map: Record<string, string> = {
    "human.device.webcam": "Câmera",
    "human.device.phone": "Celular",
    "human.sensor.VISION": "Câmera",
    "human.sensor.IMU": "Sensor de movimento",
    "human.sensor.other": "Sensor",
    "incident.source_user": "Pedido manual",
    "incident.fusion_default_sources": "Câmera + Sensor de movimento",
  };
  let out = map[key] ?? key;
  for (const [k, v] of Object.entries(vars ?? {})) out = out.replace(`{${k}}`, String(v));
  return out;
};

const base = { at: "2026-12-19T10:00:00Z", actor_type: "SYSTEM", evidence: null, from_status: null, to_status: null, rule_version: null, reasons: [] };

const timeline: TimelineEntry[] = [
  { ...base, type: "V2_EVIDENCE", v2_evidence: { event_id: "e1", device_id: "camera:Sala", device_kind: "WEBCAM", body_position: "FULL_BODY", kind: "POSSIBLE_POSTURE_TRANSITION", input_mode: "LIVE", source: "VISION", source_id: "webcam", provenance_mode: "LIVE", provenance_ref: "live-webcam", quality_state: "VALID" } },
  { ...base, type: "EVIDENCE", evidence: { event_id: "e2", received_at: "2026-12-19T10:00:01Z", features: {}, source: "IMU", kind: "POSSIBLE_IMPACT", input_mode: "SYNTHETIC" } },
  { ...base, type: "V2_EVIDENCE", v2_evidence: { event_id: "e2", device_id: "galaxy-1", device_kind: "PHONE_ANDROID", body_position: "POCKET", kind: "POSSIBLE_IMPACT", input_mode: "SYNTHETIC", source: "IMU", source_id: "phone", provenance_mode: "SYNTHETIC", provenance_ref: "fixture", quality_state: "VALID" } },
  { ...base, type: "FUSION", rule_version: "fusion-rules-v2", reasons: ["fusion:candidate_pair"] },
];

describe("timeline do incidente (rc17)", () => {
  it("lista sensores humanos sem duplicar", () => {
    expect(incidentSensors(timeline, t)).toEqual([
      "Câmera — Sala (WEBCAM, FULL_BODY)",
      "Celular (PHONE_ANDROID, POCKET)",
    ]);
  });

  it("FUSION vira 'Sinais combinados' com as fontes anteriores", () => {
    expect(fusionSources(timeline, 3, t)).toBe("Câmera — Sala + Celular");
  });

  it("sem evidências anteriores usa o texto padrão", () => {
    expect(fusionSources(timeline, 0, t)).toBe("Câmera + Sensor de movimento");
  });
});
