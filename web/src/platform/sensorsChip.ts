import type { V2CoverageEntry } from "../api";

/** rc36: um item por TIPO de aparelho no botão Sensores do cabeçalho. */
export interface SensorDeviceStatus {
  key: string;
  device_id: string;
  device_kind: string;
  body_position: string;
  active: boolean;
  state: string;
  age_s: number | null;
}

export interface SensorChipDevice {
  kind: string;
  labelKey: string;
  iconKind: "phone" | "watch" | "board" | "camera" | "other";
  active: boolean;
  count: number;
  devices: SensorDeviceStatus[];
  age_s: number | null;
}

const ACTIVE_STATES = new Set(["AVAILABLE", "DEGRADED"]);
const TYPE_ORDER = ["PHONE_ANDROID", "WEAR_OS", "ESP32_C3_MPU6050", "WEBCAM"];

export function deviceLabelKey(kind: string): string {
  if (kind === "PHONE_ANDROID") return "platform.sensors.chip.phone";
  if (kind === "WEAR_OS") return "platform.sensors.chip.wear";
  if (kind === "ESP32_C3_MPU6050") return "platform.sensors.chip.board";
  if (kind === "WEBCAM") return "platform.sensors.chip.camera";
  return "platform.sensors.chip.other";
}

export function deviceIconKind(kind: string): SensorChipDevice["iconKind"] {
  if (kind === "PHONE_ANDROID") return "phone";
  if (kind === "WEAR_OS") return "watch";
  if (kind === "ESP32_C3_MPU6050") return "board";
  if (kind === "WEBCAM") return "camera";
  return "other";
}

function minAge(ages: number[]): number | null {
  return ages.length ? Math.min(...ages) : null;
}

function deviceState(states: string[], active: boolean): string {
  if (active) return states.includes("AVAILABLE") ? "AVAILABLE" : "DEGRADED";
  if (states.includes("UNAVAILABLE")) return "UNAVAILABLE";
  if (states.includes("UNKNOWN")) return "UNKNOWN";
  if (states.includes("NO_COVERAGE")) return "NO_COVERAGE";
  return "NOT_SUPPORTED";
}

/**
 * Agrupa a cobertura v2 por TIPO de aparelho (no máximo Celular, Relógio, Placa, Câmera).
 * Entradas só existem depois que o aparelho enviou sinal (heartbeat/evidência); sensor
 * NOT_SUPPORTED não torna o aparelho ativo. O tipo fica ativo se qualquer aparelho do tipo
 * estiver ativo (AVAILABLE/DEGRADED). Cada aparelho do tipo é preservado em `devices`.
 */
export function coverageDevices(entries: V2CoverageEntry[] | null | undefined): SensorChipDevice[] {
  const byDevice = new Map<
    string,
    { key: string; device_id: string; device_kind: string; body_position: string; states: string[]; ages: number[]; active: boolean }
  >();
  for (const entry of entries ?? []) {
    const key = `${entry.device_id}|${entry.device_kind}|${entry.body_position}`;
    const active = entry.state !== "NOT_SUPPORTED" && ACTIVE_STATES.has(entry.state);
    let acc = byDevice.get(key);
    if (!acc) {
      acc = {
        key,
        device_id: entry.device_id,
        device_kind: entry.device_kind,
        body_position: entry.body_position,
        states: [],
        ages: [],
        active: false,
      };
      byDevice.set(key, acc);
    }
    acc.active = acc.active || active;
    acc.states.push(entry.state);
    if (entry.age_s !== null && entry.age_s !== undefined && Number.isFinite(entry.age_s)) acc.ages.push(entry.age_s);
  }

  const devices: SensorDeviceStatus[] = [...byDevice.values()].map((acc) => ({
    key: acc.key,
    device_id: acc.device_id,
    device_kind: acc.device_kind,
    body_position: acc.body_position,
    active: acc.active,
    state: deviceState(acc.states, acc.active),
    age_s: minAge(acc.ages),
  }));

  const byKind = new Map<string, SensorChipDevice>();
  for (const device of devices) {
    const current = byKind.get(device.device_kind);
    if (current) {
      current.devices.push(device);
      current.count += 1;
      current.active = current.active || device.active;
      const ages = [current.age_s, device.age_s].filter((a): a is number => a !== null);
      current.age_s = minAge(ages);
    } else {
      byKind.set(device.device_kind, {
        kind: device.device_kind,
        labelKey: deviceLabelKey(device.device_kind),
        iconKind: deviceIconKind(device.device_kind),
        active: device.active,
        count: 1,
        devices: [device],
        age_s: device.age_s,
      });
    }
  }

  return [...byKind.values()].sort((a, b) => {
    const ai = TYPE_ORDER.indexOf(a.kind);
    const bi = TYPE_ORDER.indexOf(b.kind);
    return (ai === -1 ? TYPE_ORDER.length : ai) - (bi === -1 ? TYPE_ORDER.length : bi);
  });
}
