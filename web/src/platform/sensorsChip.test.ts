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
    expect(chips[0]).toMatchObject({ kind: "PHONE_ANDROID", active: true, count: 1 });
    expect(chips[0]!.devices[0]).toMatchObject({ state: "AVAILABLE", active: true, age_s: 0.2 });
  });

  it("agrupa por TIPO: dois celulares viram um item com contagem e ativo se qualquer um estiver ativo", () => {
    const chips = coverageDevices([
      { ...base, device_id: "phone-on", state: "AVAILABLE", age_s: 1 },
      { ...base, device_id: "phone-off", state: "UNAVAILABLE", age_s: 180 },
      { ...base, device_id: "watch-off", device_kind: "WEAR_OS", body_position: "WRIST", state: "UNAVAILABLE", age_s: 300 },
    ]);
    expect(chips.map((c) => c.kind)).toEqual(["PHONE_ANDROID", "WEAR_OS"]);
    expect(chips[0]).toMatchObject({ kind: "PHONE_ANDROID", active: true, count: 2, age_s: 1 });
    expect(chips[0]!.devices.map((d) => [d.device_id, d.active, d.state])).toEqual([
      ["phone-on", true, "AVAILABLE"],
      ["phone-off", false, "UNAVAILABLE"],
    ]);
    expect(chips[1]).toMatchObject({ kind: "WEAR_OS", active: false, count: 1, age_s: 300 });
  });

  it("tipo sem nenhum aparelho ativo fica inativo; NOT_SUPPORTED não ativa", () => {
    const chips = coverageDevices([
      { ...base, device_id: "phone-1", state: "UNAVAILABLE" },
      { ...base, device_id: "watch-1", device_kind: "WEAR_OS", body_position: "WRIST", state: "UNKNOWN" },
      { ...base, device_id: "cam-1", device_kind: "WEBCAM", body_position: "FULL_BODY", sensor: "POSE", state: "NOT_SUPPORTED" },
    ]);
    expect(chips).toHaveLength(3);
    expect(chips.every((c) => !c.active)).toBe(true);
  });

  it("ordena por tipo e não inventa aparelhos sem entradas", () => {
    const chips = coverageDevices([
      { ...base, device_id: "cam-1", device_kind: "WEBCAM", body_position: "FULL_BODY", sensor: "POSE" },
      { ...base, device_id: "board-1", device_kind: "ESP32_C3_MPU6050", body_position: "TRUNK" },
      { ...base, device_id: "phone-1" },
    ]);
    expect(chips.map((c) => c.kind)).toEqual(["PHONE_ANDROID", "ESP32_C3_MPU6050", "WEBCAM"]);
    expect(coverageDevices(null)).toEqual([]);
    expect(coverageDevices([])).toEqual([]);
  });
});
