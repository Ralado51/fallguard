/**
 * Construtor puro do envelope v2 (contracts/v1.2/evidence-envelope.v2.json) para a
 * página de captura web. Separa claramente LIVE (sensores reais do navegador) de
 * SYNTHETIC (simulador rotulado); nunca declara hardware_verified.
 */

export type BodyPosition = "POCKET" | "HAND" | "WAIST" | "CHEST" | "TRUNK" | "UNKNOWN";
export type InputMode = "LIVE" | "SYNTHETIC";
export type ClockState = "SYNCED" | "UNSYNCED" | "UNKNOWN";

export const BODY_POSITIONS: BodyPosition[] = ["POCKET", "HAND", "WAIST", "CHEST", "TRUNK", "UNKNOWN"];

export const DETECTOR_VERSION = "web-device-motion-rules-v1";
export const GRAVITY = 9.80665;

export interface MotionSample {
  /** Instante da amostra em ms (mesma base do relógio do dispositivo). */
  t_ms: number;
  /** Aceleração em g (inclui gravidade no modo DeviceMotion). */
  ax: number;
  ay: number;
  az: number;
  gx?: number;
  gy?: number;
  gz?: number;
}

export interface ImpactFeatures {
  boot_id: string;
  clock_state: ClockState;
  window_s: number;
  sample_rate_hz: number;
  accel_unit: "g";
  peak_accel_g: number;
  free_fall_s: number;
  post_impact_still_s: number;
  orientation_change_deg: number;
  simulated: boolean;
}

export type EnvelopeKind = "POSSIBLE_IMPACT" | "NO_IMPACT_OBSERVED";

export interface EnvelopeV2 {
  schema_version: "2.0";
  event_id: string;
  session_id: string;
  subject_ref: string;
  device_id: string;
  device_kind: "PHONE_ANDROID";
  body_position: BodyPosition;
  source: "IMU";
  input_mode: InputMode;
  source_id: string;
  observed_at: string;
  sequence: number;
  clock_state: ClockState;
  clock_sync: { state: ClockState; source: "DEVICE" };
  capabilities: Array<{
    sensor: "ACCEL" | "GYRO" | "BARO";
    available: boolean;
    sampling_effective_hz?: number | null;
  }>;
  sampling_effective_hz: number | null;
  quality: { state: "VALID" | "DEGRADED" | "INVALID"; reasons: string[] };
  kind: EnvelopeKind;
  features: ImpactFeatures;
  detector_version: string;
  provenance: {
    mode: InputMode;
    ref: string;
    hardware_verified: false;
  };
}

const round = (v: number, digits: number) => {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
};

/** Taxa efetiva em Hz medida pelos carimbos de tempo das amostras (0 se insuficiente). */
export function effectiveHz(samples: Pick<MotionSample, "t_ms">[]): number {
  if (samples.length < 2) return 0;
  const spanMs = samples[samples.length - 1].t_ms - samples[0].t_ms;
  if (!(spanMs > 0)) return 0;
  const hz = ((samples.length - 1) * 1000) / spanMs;
  return round(Math.min(1000, Math.max(0, hz)), 1);
}

function mag(s: MotionSample): number {
  return Math.sqrt(s.ax * s.ax + s.ay * s.ay + s.az * s.az);
}

function meanVec(samples: MotionSample[]): [number, number, number] {
  if (samples.length === 0) return [0, 0, 0];
  let x = 0;
  let y = 0;
  let z = 0;
  for (const s of samples) {
    x += s.ax;
    y += s.ay;
    z += s.az;
  }
  const n = samples.length;
  return [x / n, y / n, z / n];
}

function angleBetween(a: [number, number, number], b: [number, number, number]): number {
  const na = Math.hypot(a[0], a[1], a[2]);
  const nb = Math.hypot(b[0], b[1], b[2]);
  if (na < 1e-6 || nb < 1e-6) return 0;
  const cos = Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (na * nb)));
  return (Math.acos(cos) * 180) / Math.PI;
}

/** Extrai features escalares (sem mídia bruta) de uma janela curta de amostras. */
export function computeWindowFeatures(
  samples: MotionSample[],
  opts: { boot_id: string; simulated: boolean; clock_state?: ClockState },
): ImpactFeatures {
  const clock_state = opts.clock_state ?? "UNSYNCED";
  if (samples.length < 2) {
    return {
      boot_id: opts.boot_id,
      clock_state,
      window_s: 0,
      sample_rate_hz: 0,
      accel_unit: "g",
      peak_accel_g: 0,
      free_fall_s: 0,
      post_impact_still_s: 0,
      orientation_change_deg: 0,
      simulated: opts.simulated,
    };
  }
  const first = samples[0];
  const last = samples[samples.length - 1];
  const window_s = Math.max(0, (last.t_ms - first.t_ms) / 1000);
  const hz = effectiveHz(samples);

  let peak = 0;
  let peakIdx = 0;
  let freeFall = 0;
  for (let i = 0; i < samples.length; i++) {
    const m = mag(samples[i]);
    if (m > peak) {
      peak = m;
      peakIdx = i;
    }
    if (i > 0) {
      const dt = (samples[i].t_ms - samples[i - 1].t_ms) / 1000;
      if (dt > 0 && dt < 1 && m < 0.35) freeFall += dt;
    }
  }

  // Tempo contíguo "parado" (perto de 1 g) logo após o impacto.
  let still = 0;
  for (let i = peakIdx + 1; i < samples.length; i++) {
    const dt = (samples[i].t_ms - samples[i - 1].t_ms) / 1000;
    if (Math.abs(mag(samples[i]) - 1) > 0.25) break;
    if (dt > 0 && dt < 1) still += dt;
  }

  const head = samples.slice(0, Math.max(1, Math.floor(samples.length * 0.1)));
  const tail = samples.slice(samples.length - Math.max(1, Math.floor(samples.length * 0.1)));
  const orientation = angleBetween(meanVec(head), meanVec(tail));

  return {
    boot_id: opts.boot_id,
    clock_state,
    window_s: round(window_s, 3),
    sample_rate_hz: hz,
    accel_unit: "g",
    peak_accel_g: round(peak, 3),
    free_fall_s: round(freeFall, 3),
    post_impact_still_s: round(still, 3),
    orientation_change_deg: round(orientation, 1),
    simulated: opts.simulated,
  };
}

/** Regra determinística simples (não é diagnóstico): pico + queda livre curta. */
export function classifyKind(f: Pick<ImpactFeatures, "peak_accel_g" | "free_fall_s">): EnvelopeKind {
  return f.peak_accel_g >= 2.5 && f.free_fall_s >= 0.05 ? "POSSIBLE_IMPACT" : "NO_IMPACT_OBSERVED";
}

export interface BuildEnvelopeParams {
  session_id: string;
  subject_ref: string;
  device_id: string;
  body_position: BodyPosition;
  input_mode: InputMode;
  simulated: boolean;
  sequence: number;
  samples: MotionSample[];
  boot_id: string;
  gyro_available?: boolean;
  clock_state?: ClockState;
  source_id?: string;
  event_id?: string;
  observed_at?: string;
}

export function makeEventId(bootId: string, sequence: number): string {
  const clean = bootId.replace(/[^A-Za-z0-9._:-]/g, "").slice(0, 40) || "web";
  return `evt-web-${clean}-${sequence}`;
}

export function buildEnvelopeV2(p: BuildEnvelopeParams): EnvelopeV2 {
  const clock_state = p.clock_state ?? "UNSYNCED";
  const features = computeWindowFeatures(p.samples, {
    boot_id: p.boot_id,
    simulated: p.simulated,
    clock_state,
  });
  const hz = features.sample_rate_hz > 0 ? features.sample_rate_hz : null;
  const kind = classifyKind(features);
  const quality: EnvelopeV2["quality"] =
    p.samples.length < 5 || (hz !== null && hz < 10)
      ? { state: "DEGRADED", reasons: [p.samples.length < 5 ? "amostras_insuficientes" : "taxa_amostragem_baixa"] }
      : { state: "VALID", reasons: [] };

  const capabilities: EnvelopeV2["capabilities"] = [
    { sensor: "ACCEL", available: true, sampling_effective_hz: hz },
    p.gyro_available
      ? { sensor: "GYRO", available: true, sampling_effective_hz: hz }
      : { sensor: "GYRO", available: false },
    { sensor: "BARO", available: false },
  ];

  const synthetic = p.simulated || p.input_mode === "SYNTHETIC";
  // O simulador SEMPRE entra como SYNTHETIC, mesmo se o chamador errar o input_mode.
  const input_mode: InputMode = synthetic ? "SYNTHETIC" : "LIVE";
  const source_id =
    p.source_id ?? (synthetic ? "web-capture-synthetic-imu-v1" : "web-capture-device-motion-v1");

  return {
    schema_version: "2.0",
    event_id: p.event_id ?? makeEventId(p.boot_id, p.sequence),
    session_id: p.session_id,
    subject_ref: p.subject_ref,
    device_id: p.device_id,
    device_kind: "PHONE_ANDROID",
    body_position: p.body_position,
    source: "IMU",
    input_mode,
    source_id,
    observed_at: p.observed_at ?? new Date().toISOString(),
    sequence: p.sequence,
    clock_state,
    clock_sync: { state: clock_state, source: "DEVICE" },
    capabilities,
    sampling_effective_hz: hz,
    quality,
    kind,
    features,
    detector_version: DETECTOR_VERSION,
    provenance: {
      mode: input_mode,
      ref: synthetic ? "web-capture-synthetic-simulator-v1" : "web-capture-browser-sensors-v1",
      hardware_verified: false,
    },
  };
}
