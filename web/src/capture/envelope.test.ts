import { describe, expect, it } from "vitest";
import {
  buildEnvelopeV2,
  classifyKind,
  computeWindowFeatures,
  effectiveHz,
  type MotionSample,
} from "./envelope";
import { syntheticSample } from "./sensors";

function windowSamples(n = 75, hz = 50, t0 = 0): MotionSample[] {
  const out: MotionSample[] = [];
  for (let i = 0; i < n; i++) out.push({ t_ms: t0 + (i * 1000) / hz, ax: 0, ay: 0, az: 1 });
  return out;
}

describe("effectiveHz", () => {
  it("calcula a taxa efetiva pelos carimbos de tempo", () => {
    expect(effectiveHz(windowSamples(51, 50))).toBe(50);
    expect(effectiveHz(windowSamples(31, 20))).toBe(20);
  });

  it("retorna 0 com menos de 2 amostras ou tempo degenerado", () => {
    expect(effectiveHz([])).toBe(0);
    expect(effectiveHz([{ t_ms: 100 }])).toBe(0);
    expect(effectiveHz([{ t_ms: 100 }, { t_ms: 100 }])).toBe(0);
  });
});

describe("computeWindowFeatures e classifyKind", () => {
  it("detecta pico, queda livre, repouso pós-impacto e mudança de orientação", () => {
    const s: MotionSample[] = [
      { t_ms: 0, ax: 0, ay: 0, az: 1 },
      { t_ms: 100, ax: 0, ay: 0, az: 0.05 },
      { t_ms: 200, ax: 0, ay: 0, az: 0.05 },
      { t_ms: 300, ax: 1, ay: 0, az: 4.6 },
      { t_ms: 400, ax: 0.85, ay: 0, az: 0.53 },
      { t_ms: 500, ax: 0.85, ay: 0, az: 0.53 },
      { t_ms: 600, ax: 0.85, ay: 0, az: 0.53 },
      { t_ms: 700, ax: 0.85, ay: 0, az: 0.53 },
    ];
    const f = computeWindowFeatures(s, { boot_id: "b1", simulated: true });
    expect(f.peak_accel_g).toBeGreaterThan(4);
    expect(f.free_fall_s).toBeGreaterThanOrEqual(0.1);
    expect(f.post_impact_still_s).toBeGreaterThan(0);
    expect(f.orientation_change_deg).toBeGreaterThan(10);
    expect(f.sample_rate_hz).toBe(10);
    expect(f.simulated).toBe(true);
    expect(classifyKind(f)).toBe("POSSIBLE_IMPACT");
  });

  it("repouso sem pico classifica como NO_IMPACT_OBSERVED", () => {
    const f = computeWindowFeatures(windowSamples(), { boot_id: "b1", simulated: false });
    expect(f.peak_accel_g).toBeCloseTo(1, 3);
    expect(f.free_fall_s).toBe(0);
    expect(classifyKind(f)).toBe("NO_IMPACT_OBSERVED");
  });
});

describe("buildEnvelopeV2", () => {
  const base = {
    session_id: "session-abc",
    subject_ref: "subject-demo",
    device_id: "web-capture-phone",
    body_position: "POCKET" as const,
    sequence: 3,
    samples: windowSamples(),
    boot_id: "web-boot-1",
    observed_at: "2026-12-17T12:00:00.000Z",
  };

  it("modo simulado é sempre rotulado SYNTHETIC com hardware_verified=false", () => {
    const env = buildEnvelopeV2({ ...base, input_mode: "LIVE", simulated: true });
    expect(env.schema_version).toBe("2.0");
    expect(env.input_mode).toBe("SYNTHETIC");
    expect(env.provenance.mode).toBe("SYNTHETIC");
    expect(env.provenance.hardware_verified).toBe(false);
    expect(env.features.simulated).toBe(true);
    expect(env.device_kind).toBe("PHONE_ANDROID");
    expect(env.source).toBe("IMU");
    expect(env.body_position).toBe("POCKET");
    expect(env.event_id).toMatch(/^[A-Za-z0-9._:-]{1,80}$/);
    expect(env.detector_version).toBe("web-device-motion-rules-v1");
    expect(env.capabilities.map((c) => c.sensor)).toEqual(["ACCEL", "GYRO", "BARO"]);
    expect(env.capabilities.find((c) => c.sensor === "BARO")?.available).toBe(false);
    expect(env.clock_state).toBe("UNSYNCED");
    expect(env.clock_sync).toEqual({ state: "UNSYNCED", source: "DEVICE" });
  });

  it("modo real usa LIVE, provenance LIVE e não alega hardware verificado", () => {
    const env = buildEnvelopeV2({ ...base, input_mode: "LIVE", simulated: false });
    expect(env.input_mode).toBe("LIVE");
    expect(env.provenance.mode).toBe("LIVE");
    expect(env.provenance.hardware_verified).toBe(false);
    expect(env.features.simulated).toBe(false);
    expect(env.sampling_effective_hz).toBe(50);
    expect(env.quality.state).toBe("VALID");
  });

  it("janela sintética completa produz POSSIBLE_IMPACT com features v1", () => {
    const samples: MotionSample[] = [];
    for (let i = 0; i < 75; i++) samples.push(syntheticSample(i * 20));
    const env = buildEnvelopeV2({ ...base, input_mode: "SYNTHETIC", simulated: true, samples });
    expect(env.kind).toBe("POSSIBLE_IMPACT");
    expect(env.features.peak_accel_g).toBeGreaterThanOrEqual(2.5);
    expect(env.features.free_fall_s).toBeGreaterThanOrEqual(0.05);
    expect(env.features.accel_unit).toBe("g");
    expect(env.features.window_s).toBeGreaterThan(1);
    expect(env.features.sample_rate_hz).toBeGreaterThan(40);
    expect(env.sampling_effective_hz).toBe(env.features.sample_rate_hz);
    for (const k of [
      "boot_id",
      "clock_state",
      "window_s",
      "sample_rate_hz",
      "accel_unit",
      "peak_accel_g",
      "free_fall_s",
      "post_impact_still_s",
      "orientation_change_deg",
    ]) {
      expect(env.features).toHaveProperty(k);
    }
  });

  it("marca qualidade DEGRADED com poucas amostras", () => {
    const env = buildEnvelopeV2({ ...base, input_mode: "SYNTHETIC", simulated: true, samples: windowSamples(3) });
    expect(env.quality.state).toBe("DEGRADED");
    expect(env.quality.reasons).toContain("amostras_insuficientes");
  });
});
