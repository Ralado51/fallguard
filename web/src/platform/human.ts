import type { Translate } from "../i18n/translate";
type T = (key: string, vars?: Record<string, string | number>) => string;
export function humanDevice(kind: string, t: T): string {
  const key = kind === "ESP32_C3_MPU6050" ? "esp32" : kind === "PHONE_ANDROID" ? "phone" : kind === "WEAR_OS" ? "wear" : kind === "WEBCAM" ? "webcam" : "other";
  return t(`human.device.${key}`);
}
/** Nome humano do dispositivo; para a câmera ambiente inclui o cômodo ("Câmera — Sala"). */
export function humanDeviceName(kind: string, deviceId: string, t: T): string {
  const base = humanDevice(kind, t);
  if (kind === "WEBCAM" && deviceId.startsWith("camera:")) {
    const room = deviceId.slice("camera:".length).trim();
    if (room) return `${base} — ${room}`;
  }
  return base;
}
export function humanSensor(sensor: string, t: T): string {
  const known = ["ACCEL", "GYRO", "BARO", "VISION", "IMU", "POSE", "CAMERA"];
  return t(`human.sensor.${known.includes(sensor) ? sensor : "other"}`);
}
export function stateLabel(state: string, t: T): string {
  return t(`care.v2.state.${state}`);
}
export function aggregateDot(aggregate: string): string {
  if (aggregate === "AVAILABLE") return "#1b6b4a";
  if (aggregate === "DEGRADED") return "#8a5200";
  if (aggregate === "NO_COVERAGE" || aggregate === "UNAVAILABLE") return "#b42318";
  return "#45595e";
}
export function relativeSeconds(ageS: number | null | undefined, t: T): string {
  if (ageS === null || ageS === undefined || !Number.isFinite(ageS)) return t("platform.sensors.no_signal");
  if (ageS < 60) return t("platform.sensors.last_signal", { s: Math.max(0, Math.round(ageS)) });
  return t("care.v2.coverage.last_heartbeat", { time: `${Math.round(ageS / 60)} min` });
}
export type { Translate };
