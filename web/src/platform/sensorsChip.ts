import type { V2CoverageEntry } from "../api";

/** rc35: estado curto de cada aparelho no botão Sensores do cabeçalho. */
export interface SensorChipDevice {
  key: string;
  device_id: string;
  device_kind: string;
  labelKey: string;
  iconKind: "phone" | "watch" | "board" | "camera" | "other";
  active: boolean;
}

const ACTIVE_STATES = new Set(["AVAILABLE", "DEGRADED"]);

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

/**
 * Agrupa a cobertura v2 por aparelho da sessão. Entradas só existem depois que o aparelho
 * enviou sinal (heartbeat/evidência); sensor NOT_SUPPORTED não torna o aparelho ativo.
 * Ativo = algum sensor suportado AVAILABLE/DEGRADED; qualquer outro estado é sem sinal.
 */
export function coverageDevices(entries: V2CoverageEntry[] | null | undefined): SensorChipDevice[] {
  const byDevice = new Map<string, SensorChipDevice>();
  for (const entry of entries ?? []) {
    const key = `${entry.device_id}|${entry.device_kind}|${entry.body_position}`;
    const active = entry.state !== "NOT_SUPPORTED" && ACTIVE_STATES.has(entry.state);
    const current = byDevice.get(key);
    if (current) {
      current.active = current.active || active;
    } else {
      byDevice.set(key, {
        key,
        device_id: entry.device_id,
        device_kind: entry.device_kind,
        labelKey: deviceLabelKey(entry.device_kind),
        iconKind: deviceIconKind(entry.device_kind),
        active,
      });
    }
  }
  return [...byDevice.values()];
}
