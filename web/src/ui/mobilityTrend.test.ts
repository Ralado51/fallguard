import { describe, expect, it } from "vitest";
import type { V2MobilityTrend } from "../api";
import { formatSeconds, formatSpm, formatTrendDelta, trendClass, trendDirection } from "./mobilityTrend";

const trend: V2MobilityTrend = {
  subject_ref: "subj-1",
  metric: "cadence_spm",
  baseline_value: 100,
  current_value: 112.5,
  delta: 12.5,
  direction: "UP",
  basis: "same_subject_only",
  observation: "candidate observation from same-subject sessions; experimental",
  candidate: true,
  rule_version: "mobility-rules-v1",
};

describe("mobilityTrend helpers (RF36 candidato/experimental)", () => {
  it("formata valores ausentes como — sem inventar número", () => {
    expect(formatSpm(undefined)).toBe("—");
    expect(formatSpm(null)).toBe("—");
    expect(formatSpm(Number.NaN)).toBe("—");
    expect(formatSpm(110)).toBe("110.0 spm");
    expect(formatSeconds(undefined)).toBe("—");
    expect(formatSeconds(10)).toBe("10.0 s");
  });

  it("formata o delta com sinal e trata ausência de tendência", () => {
    expect(formatTrendDelta(null)).toBe("—");
    expect(formatTrendDelta(trend)).toBe("+12.5 spm");
    expect(formatTrendDelta({ ...trend, delta: -3.2, direction: "DOWN" })).toBe("-3.2 spm");
    expect(formatTrendDelta({ ...trend, delta: 0, direction: "STABLE" })).toBe("0.0 spm");
  });

  it("mapeia direção e classe sem depender só de cor", () => {
    expect(trendDirection(null)).toBeNull();
    expect(trendDirection(trend)).toBe("UP");
    expect(trendClass("UP")).toBe("fg-trend-up");
    expect(trendClass("DOWN")).toBe("fg-trend-down");
    expect(trendClass("STABLE")).toBe("fg-trend-stable");
    expect(trendClass(null)).toBe("fg-trend-stable");
  });
});
