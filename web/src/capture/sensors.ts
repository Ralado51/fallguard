/**
 * Leitura de sensores do navegador (DeviceMotion / Generic Sensor) e simulador
 * SYNTHETIC determinístico. Nada aqui é gravado; apenas amostras escalares em memória.
 * Captura só funciona com a página aberta em primeiro plano (sem garantia de segundo plano).
 */
import { GRAVITY, type MotionSample } from "./envelope";

export type LiveSensorKind = "GENERIC_SENSOR" | "DEVICE_MOTION" | "NONE";

type MaybeAccel = { x: number | null; y: number | null; z: number | null };

export interface LiveSensorHandle {
  kind: LiveSensorKind;
  stop: () => void;
}

export function detectLiveSensorKind(g: typeof globalThis = globalThis): LiveSensorKind {
  const anyG = g as unknown as Record<string, unknown>;
  if (typeof anyG.Accelerometer === "function") return "GENERIC_SENSOR";
  if (typeof anyG.DeviceMotionEvent !== "undefined" && anyG.DeviceMotionEvent !== null) return "DEVICE_MOTION";
  return "NONE";
}

export function deviceMotionToSample(
  t_ms: number,
  accelIncludingGravity: MaybeAccel | null | undefined,
): MotionSample | null {
  if (!accelIncludingGravity) return null;
  const { x, y, z } = accelIncludingGravity;
  if (x == null || y == null || z == null) return null;
  return { t_ms, ax: x / GRAVITY, ay: y / GRAVITY, az: z / GRAVITY };
}

export function genericSensorToSample(t_ms: number, accel: MaybeAccel): MotionSample | null {
  if (accel.x == null || accel.y == null || accel.z == null) return null;
  return { t_ms, ax: accel.x / GRAVITY, ay: accel.y / GRAVITY, az: accel.z / GRAVITY };
}

export type LiveSensorStart =
  | { status: "ok"; handle: LiveSensorHandle }
  | { status: "denied" }
  | { status: "unavailable" };

function isPermissionError(e: unknown): boolean {
  const err = e as { name?: string; message?: string } | null;
  const name = String(err?.name ?? "");
  const msg = String(err?.message ?? e ?? "");
  return /NotAllowedError|SecurityError|PermissionDenied/i.test(name) || /permission|not allowed|denied|permiss/i.test(msg);
}

/**
 * Inicia a fonte de sensores real do navegador com status detalhado:
 * - `denied`: o usuário/navegador negou a permissão de movimento (celular);
 * - `unavailable`: API ausente ou sem sensor (desktop);
 * - `ok`: sensor iniciado.
 * DeviceMotion no iOS exige pedido explícito de permissão dentro de um gesto do usuário.
 */
export async function startLiveSensorDetailed(
  onSample: (s: MotionSample) => void,
  onError?: (message: string) => void,
  frequencyHz = 50,
): Promise<LiveSensorStart> {
  const kind = detectLiveSensorKind();
  if (kind === "NONE") return { status: "unavailable" };

  if (kind === "GENERIC_SENSOR") {
    const Ctor = (globalThis as unknown as { Accelerometer: new (o: { frequency: number }) => any }).Accelerometer;
    try {
      const accel = new Ctor({ frequency: frequencyHz });
      accel.addEventListener("reading", () => {
        const s = genericSensorToSample(Date.now(), accel);
        if (s) onSample(s);
      });
      accel.addEventListener("error", (e: { error?: { name?: string; message?: string } }) => {
        if (isPermissionError(e?.error)) return;
        onError?.(e?.error?.message ?? "erro no sensor genérico");
      });
      accel.start();
      return {
        status: "ok",
        handle: {
          kind,
          stop: () => {
            try {
              accel.stop();
            } catch {
              /* já parado */
            }
          },
        },
      };
    } catch (e) {
      if (isPermissionError(e)) return { status: "denied" };
      onError?.(String((e as Error)?.message ?? e));
      return { status: "unavailable" };
    }
  }

  // DeviceMotionEvent
  const dme = (globalThis as unknown as { DeviceMotionEvent?: any }).DeviceMotionEvent;
  if (dme && typeof dme.requestPermission === "function") {
    try {
      const state = await dme.requestPermission();
      if (state !== "granted") return { status: "denied" };
    } catch {
      return { status: "denied" };
    }
  }
  if (typeof globalThis.addEventListener !== "function") return { status: "unavailable" };
  const handler = (ev: Event) => {
    const e = ev as DeviceMotionEvent;
    const s = deviceMotionToSample(Date.now(), e.accelerationIncludingGravity);
    if (s) onSample(s);
  };
  globalThis.addEventListener("devicemotion", handler);
  return {
    status: "ok",
    handle: {
      kind,
      stop: () => globalThis.removeEventListener("devicemotion", handler),
    },
  };
}

/** Compatibilidade: mesma função retornando só o handle (null se negado/indisponível). */
export async function startLiveSensor(
  onSample: (s: MotionSample) => void,
  onError?: (message: string) => void,
  frequencyHz = 50,
): Promise<LiveSensorHandle | null> {
  const r = await startLiveSensorDetailed(onSample, onError, frequencyHz);
  return r.status === "ok" ? r.handle : null;
}

/**
 * Simulador SYNTHETIC determinístico (autoral, sem pessoa real): a cada ciclo de 6 s
 * há 200 ms de queda livre (~0 g), um impacto (~4.6 g) e repouso com inclinação de ~58°.
 * No repouso há oscilação de caminhada (~2 Hz, 0,3 g) para exercitar a janela de
 * mobilidade sem inventar dado real; os ciclos seguintes ficam em repouso/impacto.
 */
export const SYNTHETIC_PERIOD_MS = 6000;
export const SYNTHETIC_FALL_MS = 200;
export const SYNTHETIC_IMPACT_MS = 100;
export const SYNTHETIC_WALK_HZ = 2;
export const SYNTHETIC_WALK_AMP_G = 0.3;

export function syntheticSample(elapsedMs: number): MotionSample {
  const phase = ((elapsedMs % SYNTHETIC_PERIOD_MS) + SYNTHETIC_PERIOD_MS) % SYNTHETIC_PERIOD_MS;
  const jitter = 0.01 * Math.sin(elapsedMs * 0.017);
  // Antes do impacto: eixo z alinhado à gravidade (az ~ 1 g).
  // Depois: vetor inclinado (~58°) para gerar mudança de orientação.
  if (phase < SYNTHETIC_FALL_MS) {
    return { t_ms: elapsedMs, ax: 0.02 * Math.sin(elapsedMs * 0.05), ay: jitter, az: 0.03 + jitter };
  }
  if (phase < SYNTHETIC_FALL_MS + SYNTHETIC_IMPACT_MS) {
    const decay = 1 - (phase - SYNTHETIC_FALL_MS) / SYNTHETIC_IMPACT_MS;
    const spike = 3.6 * decay;
    return { t_ms: elapsedMs, ax: 0.8 * decay + jitter, ay: 0.3 * decay, az: 1.0 + spike };
  }
  const walk = SYNTHETIC_WALK_AMP_G * Math.sin(2 * Math.PI * SYNTHETIC_WALK_HZ * (elapsedMs / 1000));
  return { t_ms: elapsedMs, ax: 0.85 + jitter, ay: 0.1 * Math.sin(elapsedMs * 0.013), az: 0.53 + walk + jitter };
}

/** Gerador de amostras em intervalo fixo (usado no modo simulado). */
export function createSyntheticSource(
  onSample: (s: MotionSample) => void,
  intervalMs = 20,
): { stop: () => void } {
  const start = Date.now();
  const timer = setInterval(() => {
    onSample(syntheticSample(Date.now() - start));
  }, intervalMs);
  return { stop: () => clearInterval(timer) };
}
