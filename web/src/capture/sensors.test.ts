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

describe("rc22: status detalhado do sensor", () => {
  it("distingue permissão negada, sensor ausente e início com sucesso", async () => {
    const { startLiveSensorDetailed } = await import("./sensors");
    const g = globalThis as unknown as Record<string, unknown>;
    const saved = {
      dme: Object.getOwnPropertyDescriptor(g, "DeviceMotionEvent"),
      acc: Object.getOwnPropertyDescriptor(g, "Accelerometer"),
      add: g.addEventListener,
      remove: g.removeEventListener,
    };
    try {
      Object.defineProperty(g, "Accelerometer", { value: undefined, configurable: true });
      Object.defineProperty(g, "DeviceMotionEvent", { value: undefined, configurable: true });
      expect(await startLiveSensorDetailed(() => {})).toEqual({ status: "unavailable" });

      class DeniedDME {
        static async requestPermission() {
          return "denied";
        }
      }
      Object.defineProperty(g, "DeviceMotionEvent", { value: DeniedDME, configurable: true });
      expect(await startLiveSensorDetailed(() => {})).toEqual({ status: "denied" });

      class ThrowingDME {
        static async requestPermission(): Promise<string> {
          throw new Error("user gesture required");
        }
      }
      Object.defineProperty(g, "DeviceMotionEvent", { value: ThrowingDME, configurable: true });
      expect(await startLiveSensorDetailed(() => {})).toEqual({ status: "denied" });

      let handler: ((ev: Event) => void) | null = null;
      class GrantedDME {
        static async requestPermission() {
          return "granted";
        }
      }
      Object.defineProperty(g, "DeviceMotionEvent", { value: GrantedDME, configurable: true });
      g.addEventListener = (type: string, fn: (ev: Event) => void) => {
        if (type === "devicemotion") handler = fn;
      };
      g.removeEventListener = () => {};
      const seen: unknown[] = [];
      const ok = await startLiveSensorDetailed((s) => seen.push(s));
      expect(ok.status).toBe("ok");
      expect(typeof handler).toBe("function");
      const ev = new Event("devicemotion");
      Object.defineProperty(ev, "accelerationIncludingGravity", { value: { x: 0, y: 0, z: 9.81 } });
      handler!(ev);
      expect(seen.length).toBe(1);
      if (ok.status === "ok") ok.handle.stop();
    } finally {
      if (saved.dme) Object.defineProperty(g, "DeviceMotionEvent", saved.dme);
      else delete g.DeviceMotionEvent;
      if (saved.acc) Object.defineProperty(g, "Accelerometer", saved.acc);
      else delete g.Accelerometer;
      g.addEventListener = saved.add;
      g.removeEventListener = saved.remove;
    }
  });
});
