import { describe, expect, it } from "vitest";
import { visionHeartbeatQuality } from "./heartbeat";
import type { QualityResult } from "./quality";

const q = (state: QualityResult["state"], reasons: string[] = []): QualityResult => ({
  state,
  reasons,
  metrics: {} as QualityResult["metrics"],
});

describe("visionHeartbeatQuality", () => {
  it("só ADEQUATE vira VALID", () => {
    expect(visionHeartbeatQuality(q("ADEQUATE"))).toEqual({ state: "VALID", reasons: [] });
  });
  it("sem pessoa é DEGRADED (nunca 'ok')", () => {
    expect(visionHeartbeatQuality(q("NO_PERSON", ["no_landmarks"]))).toEqual({ state: "DEGRADED", reasons: ["no_person"] });
  });
  it("degradado leva os motivos do RF05", () => {
    expect(visionHeartbeatQuality(q("DEGRADED", ["core_out_of_frame:23"]))).toEqual({
      state: "DEGRADED",
      reasons: ["core_out_of_frame:23"],
    });
  });
  it("antes do primeiro frame é DEGRADED", () => {
    expect(visionHeartbeatQuality(null)).toEqual({ state: "DEGRADED", reasons: ["no_frames_yet"] });
  });
});
