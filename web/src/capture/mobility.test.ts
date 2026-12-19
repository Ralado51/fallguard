import { describe, expect, it } from "vitest";
import type { MotionSample } from "./envelope";
import {
  MOBILITY_MAX_REFS,
  MOBILITY_MAX_SAMPLES,
  MOBILITY_WINDOW_MS,
  buildMobilityRequest,
  buildMobilitySamples,
  pickMobilityRefs,
  trimMobilitySamples,
} from "./mobility";
import { syntheticSample } from "./sensors";

function samples(n: number, hz = 50, t0 = 1000): MotionSample[] {
  return Array.from({ length: n }, (_, i) => ({
    t_ms: t0 + (i * 1000) / hz,
    ax: 0.1,
    ay: 0.2,
    az: 1,
  }));
}

describe("buffer rolante de mobilidade", () => {
  it("mantém só os últimos ~10 s e no máximo 1200 amostras", () => {
    const many = samples(1500, 50, 0);
    const trimmed = trimMobilitySamples(many, 30_000);
    expect(trimmed.length).toBeLessThanOrEqual(MOBILITY_MAX_SAMPLES);
    expect(trimmed.every((s) => s.t_ms >= 30_000 - MOBILITY_WINDOW_MS)).toBe(true);
  });

  it("converte para t_s relativo e limita a 1200 amostras", () => {
    const out = buildMobilitySamples(samples(1300, 50, 5000));
    expect(out).toHaveLength(MOBILITY_MAX_SAMPLES);
    expect(out[0].t_s).toBeGreaterThanOrEqual(0);
    expect(out[1].t_s - out[0].t_s).toBeCloseTo(0.02, 3);
    expect(out[0]).toHaveProperty("ax");
    expect(out[0]).toHaveProperty("az");
  });

  it("refs usam event_ids da janela, sem repetir, no máximo 16", () => {
    const now = 20_000;
    const refs = Array.from({ length: 20 }, (_, i) => ({ event_id: `evt-${i}`, at: now - 1000 }));
    refs.push({ event_id: "evt-old", at: now - MOBILITY_WINDOW_MS - 1 });
    refs.push({ event_id: "evt-19", at: now - 500 });
    const picked = pickMobilityRefs(refs, now);
    expect(picked).toHaveLength(MOBILITY_MAX_REFS);
    expect(picked).toContain("evt-19");
    expect(picked).not.toContain("evt-old");
    expect(new Set(picked).size).toBe(picked.length);
  });

  it("monta pedido com campos exigidos e recusa menos de 10 amostras ou sem refs", () => {
    const capabilities = [
      { sensor: "ACCEL" as const, available: true, sampling_effective_hz: 50 },
      { sensor: "GYRO" as const, available: false },
      { sensor: "BARO" as const, available: false },
    ];
    const base = {
      sessionId: "session-abc",
      deviceId: "web-capture-phone",
      bodyPosition: "POCKET" as const,
      inputMode: "SYNTHETIC" as const,
      capabilities,
      samples: buildMobilitySamples(samples(20)),
      refs: ["evt-1"],
      observedAt: "2026-12-19T12:00:00.000Z",
    };
    const req = buildMobilityRequest(base);
    expect(req).not.toBeNull();
    expect(req!.device_kind).toBe("PHONE_ANDROID");
    expect(req!.body_position).toBe("POCKET");
    expect(req!.input_mode).toBe("SYNTHETIC");
    expect(req!.provenance).toEqual({
      mode: "SYNTHETIC",
      ref: "web-capture-browser-sensors-v1",
      hardware_verified: false,
    });
    expect(req!.capabilities).toEqual(capabilities);
    expect(req!.clock_state).toBe("UNSYNCED");
    expect(req!.samples).toHaveLength(20);
    expect(req!.refs).toEqual(["evt-1"]);
    expect(buildMobilityRequest({ ...base, samples: buildMobilitySamples(samples(9)) })).toBeNull();
    expect(buildMobilityRequest({ ...base, refs: [] })).toBeNull();
  });

  it("simulador SYNTHETIC caminha no repouso sem perder o impacto", () => {
    const a = syntheticSample(1000);
    const b = syntheticSample(1125);
    expect(Math.hypot(a.ax, a.ay, a.az)).toBeCloseTo(1, 1);
    expect(Math.abs(a.az - b.az)).toBeGreaterThan(0.1);
    const impact = syntheticSample(250);
    expect(Math.hypot(impact.ax, impact.ay, impact.az)).toBeGreaterThan(2.5);
  });
});
