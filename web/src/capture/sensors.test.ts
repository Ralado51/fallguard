import { describe, expect, it } from "vitest";
import { GRAVITY } from "./envelope";
import { detectLiveSensorKind, deviceMotionToSample, genericSensorToSample, syntheticSample } from "./sensors";

describe("sensores do navegador", () => {
  it("converte DeviceMotion (m/s²) para g e ignora leituras nulas", () => {
    const s = deviceMotionToSample(1000, { x: 0, y: 0, z: GRAVITY });
    expect(s).not.toBeNull();
    expect(s!.az).toBeCloseTo(1, 6);
    expect(deviceMotionToSample(1000, null)).toBeNull();
    expect(deviceMotionToSample(1000, { x: null, y: 0, z: 0 })).toBeNull();
  });

  it("converte Generic Sensor Accelerometer para g", () => {
    const s = genericSensorToSample(500, { x: GRAVITY, y: 0, z: 0 });
    expect(s?.ax).toBeCloseTo(1, 6);
    expect(genericSensorToSample(500, { x: null, y: 0, z: 0 })).toBeNull();
  });

  it("detecta fonte LIVE disponível", () => {
    expect(detectLiveSensorKind({ Accelerometer: function Acc() {} } as unknown as typeof globalThis)).toBe("GENERIC_SENSOR");
    expect(detectLiveSensorKind({ DeviceMotionEvent: function DME() {} } as unknown as typeof globalThis)).toBe("DEVICE_MOTION");
    expect(detectLiveSensorKind({} as unknown as typeof globalThis)).toBe("NONE");
  });

  it("simulador SYNTHETIC tem queda livre, impacto e repouso por ciclo", () => {
    const fall = syntheticSample(100);
    const impact = syntheticSample(250);
    const rest = syntheticSample(1000);
    expect(Math.hypot(fall.ax, fall.ay, fall.az)).toBeLessThan(0.2);
    expect(Math.hypot(impact.ax, impact.ay, impact.az)).toBeGreaterThan(2.5);
    expect(Math.hypot(rest.ax, rest.ay, rest.az)).toBeCloseTo(1, 1);
    // Determinístico: mesma entrada, mesma saída.
    expect(syntheticSample(1000)).toEqual(rest);
  });
});
