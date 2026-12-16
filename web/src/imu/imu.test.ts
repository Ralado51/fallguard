import { describe, expect, it } from "vitest";
import { analyzeImuWindow, buildImuEvidence, IMU_RULES_VERSION, parseImuCsv, toMs2, toRadS } from "./imu";

function csv(opts: { accelUnit?: string; gyroUnit?: string; mode?: string; rows: [number, number, number, number, number, number, number][] }) {
  const lines = [
    "# FallGuard fixture SINTETICA de teste",
    `# input_mode: ${opts.mode ?? "SYNTHETIC"}`,
    `# accel_unit: ${opts.accelUnit ?? "m/s2"}`,
    `# gyro_unit: ${opts.gyroUnit ?? "rad/s"}`,
    "t_s,ax,ay,az,gx,gy,gz",
    ...opts.rows.map((r) => r.join(",")),
  ];
  return lines.join("\n");
}

function impactRows(rateHz = 50, durS = 2.0): [number, number, number, number, number, number, number][] {
  const rows: [number, number, number, number, number, number, number][] = [];
  for (let i = 0; i < rateHz * durS; i++) {
    const t = i / rateHz;
    let ax = 0;
    let ay = 0;
    let az = 9.80665;
    let gx = 0;
    if (t >= 0.8 && t < 0.92) {
      ax = 24;
      ay = 18;
      az = 9.80665 + 26;
      gx = 6.5;
    }
    rows.push([t, ax, ay, az, gx, 0, 0]);
  }
  return rows;
}

describe("normalização de unidades (RF06/RF07)", () => {
  it("converte g → m/s² e dps → rad/s; unidade desconhecida → null", () => {
    expect(toMs2(1, "g")).toBeCloseTo(9.80665, 4);
    expect(toMs2(2, "m/s2")).toBe(2);
    expect(toMs2(2, "furlongs")).toBeNull();
    expect(toRadS(180, "dps")).toBeCloseTo(Math.PI, 6);
    expect(toRadS(1, "rad/s")).toBe(1);
    expect(toRadS(1, "rpm")).toBeNull();
  });

  it("aceita g/dps e normaliza para SI", () => {
    const rows = impactRows().map((r) => [r[0], r[1] / 9.80665, r[2] / 9.80665, r[3] / 9.80665, r[4] / (Math.PI / 180), 0, 0] as typeof r);
    const a = analyzeImuWindow(parseImuCsv(csv({ accelUnit: "g", gyroUnit: "dps", rows })));
    expect(a.state).toBe("VALID");
    expect(a.impact_detected).toBe(true);
    expect(a.magnitude_peak_ms2!).toBeGreaterThan(30);
  });
});

describe("janela IMU (RF06)", () => {
  it("série válida com impacto → POSSIBLE_IMPACT_TRANSITION com features versionadas", () => {
    const parsed = parseImuCsv(csv({ rows: impactRows() }));
    expect(parsed.errors).toEqual([]);
    const a = analyzeImuWindow(parsed);
    expect(a.state).toBe("VALID");
    expect(a.impact_detected).toBe(true);
    expect(a.sampling_rate_hz).toBeCloseTo(50, 0);
    expect(a.angular_velocity_peak_rad_s).toBeGreaterThanOrEqual(3);
    expect(a.magnitude_peak_ms2).toBeGreaterThanOrEqual(25);
    expect(a.recovery_s).not.toBeNull();
    const ev = buildImuEvidence(a, {
      eventId: "evt-imu-1",
      sessionId: "session-1",
      subjectRef: "subject-1",
      inputMode: "SYNTHETIC",
      sourceId: "synthetic-imu-impact-v1",
      provenanceRef: "manifest:synthetic-imu-impact-v1@sha256:abcd",
      sequence: 1,
      observedAt: "2026-12-16T12:00:00Z",
    });
    expect(ev.kind).toBe("POSSIBLE_IMPACT_TRANSITION");
    expect(ev.detector_version).toBe(IMU_RULES_VERSION);
    expect(ev.quality).toEqual({ state: "VALID", reasons: [] });
    expect(ev.features.media_offset_s).toBe(0);
  });

  it("atividade sem impacto → NO_IMPACT_OBSERVED (não vira candidato)", () => {
    const rows = Array.from({ length: 100 }, (_, i) => [i / 50, 0.1, 0, 9.80665, 0.02, 0, 0] as [number, number, number, number, number, number, number]);
    const a = analyzeImuWindow(parseImuCsv(csv({ rows })));
    expect(a.state).toBe("VALID");
    expect(a.impact_detected).toBe(false);
    const ev = buildImuEvidence(a, {
      eventId: "evt-imu-2", sessionId: "s", subjectRef: "u", inputMode: "SYNTHETIC",
      sourceId: "synthetic-imu-impact-v1", provenanceRef: "manifest:x", sequence: 2, observedAt: "2026-12-16T12:00:00Z",
    });
    expect(ev.kind).toBe("NO_IMPACT_OBSERVED");
  });

  it("RF07: gap → janela INVALID com motivo, nunca normal", () => {
    const rows = impactRows().filter((r) => !(r[0] > 1.0 && r[0] < 1.6));
    const a = analyzeImuWindow(parseImuCsv(csv({ rows })));
    expect(a.state).toBe("INVALID");
    expect(a.reasons.some((r) => r.startsWith("gap_exceeds_max"))).toBe(true);
    const ev = buildImuEvidence(a, {
      eventId: "evt-imu-3", sessionId: "s", subjectRef: "u", inputMode: "SYNTHETIC",
      sourceId: "x", provenanceRef: "manifest:x", sequence: 3, observedAt: "2026-12-16T12:00:00Z",
    });
    expect(ev.quality.state).toBe("INVALID");
    expect(ev.kind).toBe("NO_IMPACT_OBSERVED");
  });

  it("RF07: unidade desconhecida → janela INVALID com motivo", () => {
    const a = analyzeImuWindow(parseImuCsv(csv({ accelUnit: "unknown-unit", rows: impactRows() })));
    expect(a.state).toBe("INVALID");
    expect(a.reasons).toContain("unknown_accel_unit");
  });
});
