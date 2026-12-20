import { describe, expect, it } from "vitest";
import type { V2CoverageEntry } from "../api";
import { coverageDevices, deviceIconKind, deviceLabelKey } from "./sensorsChip";

const base: V2CoverageEntry = {
  device_id: "device-1",
  device_kind: "PHONE_ANDROID",
  sensor: "ACCEL",
  body_position: "POCKET",
  state: "AVAILABLE",
  age_s: 0.2,
  rule_version: "coverage-rules-v2",
};

describe("sensorsChip", () => {
  it("mapeia os quatro aparelhos para nome curto e ícone", () => {
    expect(deviceLabelKey("PHONE_ANDROID")).toBe("platform.sensors.chip.phone");
    expect(deviceLabelKey("WEAR_OS")).toBe("platform.sensors.chip.wear");
    expect(deviceLabelKey("ESP32_C3_MPU6050")).toBe("platform.sensors.chip.board");
    expect(deviceLabelKey("WEBCAM")).toBe("platform.sensors.chip.camera");
    expect(deviceIconKind("PHONE_ANDROID")).toBe("phone");
    expect(deviceIconKind("WEAR_OS")).toBe("watch");
    expect(deviceIconKind("ESP32_C3_MPU6050")).toBe("board");
    expect(deviceIconKind("WEBCAM")).toBe("camera");
  });

  it("agrupa sensores do mesmo aparelho e fica ativo com qualquer sensor disponível/degradado", () => {
    const chips = coverageDevices([
      { ...base, sensor: "ACCEL", state: "AVAILABLE" },
      { ...base, sensor: "GYRO", state: "UNAVAILABLE" },
      { ...base, sensor: "BARO", state: "NOT_SUPPORTED" },
    ]);
    expect(chips).toHaveLength(1);
    expect(chips[0]).toMatchObject({ device_kind: "PHONE_ANDROID", active: true });
  });

  it("aparelho parado ou desconhecido fica inativo e NOT_SUPPORTED não ativa", () => {
    const chips = coverageDevices([
      { ...base, device_id: "phone-1", state: "UNAVAILABLE" },
      { ...base, device_id: "watch-1", device_kind: "WEAR_OS", body_position: "WRIST", state: "UNKNOWN" },
      { ...base, device_id: "cam-1", device_kind: "WEBCAM", body_position: "FULL_BODY", sensor: "POSE", state: "NOT_SUPPORTED" },
    ]);
    expect(chips).toHaveLength(3);
    expect(chips.every((c) => !c.active)).toBe(true);
  });

  it("sem entradas não inventa aparelhos", () => {
    expect(coverageDevices(null)).toEqual([]);
    expect(coverageDevices([])).toEqual([]);
  });
});
