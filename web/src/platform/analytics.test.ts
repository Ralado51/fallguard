import { describe, expect, it } from "vitest";
import type { Incident, V2Coverage, V2MobilityTrends } from "../api";
import {
  attentionItems,
  categoryCounts,
  dailySeries,
  dayCategories,
  filterCounts,
  insightItems,
  insightRecords,
  mobilityRows,
  repeats,
  weekDays,
  weekRangeLabel,
} from "./analytics";

const inc = (id: string, at: string, over: Partial<Incident> = {}): Incident => ({
  incident_id: id, session_id: "s", subject_ref: "sub", status: "CHECK_IN", source_event_ids: [], rule_version: "r", policy_version: "p",
  coverage_snapshot: { VISION: "AVAILABLE", IMU: "AVAILABLE" }, reasons: ["vision:possible_posture_transition", "input:SYNTHETIC"],
  created_at: at, updated_at: at, delivery_status: "NOT_APPLICABLE", actor_type: "SYSTEM", resolution_reason: null, audit_version: 1, mode: "TEST", ...over,
});

const trends: V2MobilityTrends = {
  session_id: "s", subject_ref: "sub", generated_at: "2026-12-19T12:00:00Z", rule_version: "mobility-rules-v1", note: "n", window_limit: 20,
  baseline: null, trend: null,
  windows: [
    { event_id: "mob-1", observed_at: "2026-12-19T12:00:00Z", received_at: "2026-12-19T12:00:01Z", device_id: "galaxy-1", device_kind: "PHONE_ANDROID", body_position: "POCKET", input_mode: "SYNTHETIC", features: { steps_candidate: 20, cadence_spm: 120, regularity_band: "HIGH", window_s: 10 } },
    { event_id: "mob-2", observed_at: "2026-12-18T12:00:00Z", received_at: "2026-12-18T12:00:01Z", device_id: "galaxy-1", device_kind: "PHONE_ANDROID", body_position: "POCKET", input_mode: "LIVE", features: { steps_candidate: 0 } },
  ],
};

describe("analytics do Diário/Insights (rc23)", () => {
  const incidents = [
    inc("fall-live", "2026-12-19T10:00:00Z", { reasons: ["vision:possible_posture_transition", "input:LIVE"] }),
    inc("help-1", "2026-12-19T11:00:00Z", { reasons: ["user:manual_help_request"], coverage_snapshot: {} }),
    inc("fall-replay", "2026-12-18T10:00:00Z", { reasons: ["imu:possible_impact", "input:REPLAY"], coverage_snapshot: { IMU: "UNAVAILABLE" } }),
  ];
  const days = weekDays("2026-12-19");
  const mobility = mobilityRows(trends);

  it("agrega contagens e categorias do dia", () => {
    expect(filterCounts(incidents, mobility, days)).toEqual({ all: 5, alerts: 2, help: 1, nocov: 1, mobility: 2 });
    expect(dayCategories(incidents, mobility, "2026-12-19")).toEqual({ alerts: 1, help: 1, nocov: 0, mobility: 1 });
    expect(categoryCounts(incidents, mobility, null, days)).toMatchObject({ mobility: 2, alerts: 2, help: 1, coverage: 1 });
  });

  it("separa séries por LIVE/SYNTHETIC/REPLAY por dia", () => {
    const items = insightItems(incidents, mobility);
    const series = dailySeries(items, days);
    const d19 = series.find((d) => d.date === "2026-12-19")!;
    expect(d19).toEqual({ date: "2026-12-19", LIVE: 2, SYNTHETIC: 1, REPLAY: 0, total: 3 });
    const d18 = series.find((d) => d.date === "2026-12-18")!;
    expect(d18).toEqual({ date: "2026-12-18", LIVE: 1, SYNTHETIC: 0, REPLAY: 1, total: 2 });
  });

  it("recorrência só aparece com dados suficientes", () => {
    const items = insightItems(incidents, mobility);
    const alerts = items.filter((i) => i.kind === "fall");
    expect(repeats(alerts, "alerts")).toEqual([]);
    expect(repeats(items.filter((i) => i.kind === "mobility"), "mobility")).toEqual([{ key: "phone:SYNTHETIC", count: 1 }].filter(() => false));
    expect(repeats(insightItems([...incidents, inc("fall-2", "2026-12-19T12:00:00Z", { reasons: ["vision:x", "input:LIVE"] })], mobility).filter((i) => i.kind === "fall"), "alerts")).toEqual([
      { key: "fall:camera", count: 2 },
    ]);
  });

  it("atenção lista dispositivo indisponível, cobertura degradada, incidente pendente e evidência experimental", () => {
    const coverage: V2Coverage = {
      evaluated_at: "2026-12-19T12:00:00Z", aggregate: "DEGRADED", rule_version: "coverage-rules-v2",
      coverage: [
        { device_id: "cam-1", device_kind: "WEBCAM", sensor: "POSE", body_position: "FULL_BODY", state: "UNAVAILABLE", age_s: 100, rule_version: "coverage-rules-v2" },
        { device_id: "galaxy-1", device_kind: "PHONE_ANDROID", sensor: "ACCEL", body_position: "POCKET", state: "DEGRADED", age_s: 5, rule_version: "coverage-rules-v2" },
      ],
    };
    const items = insightItems(incidents, mobility);
    const kinds = attentionItems(incidents, items, coverage).map((a) => a.kind);
    expect(kinds).toContain("device_unavailable");
    expect(kinds).toContain("coverage_degraded");
    expect(kinds).toContain("pending_incident");
    expect(kinds).toContain("experimental_evidence");
  });

  it("registros são cronológicos (mais recente primeiro) e a semana tem 7 dias", () => {
    const items = insightItems(incidents, mobility);
    const recs = insightRecords(items, days);
    expect(recs[0]!.at >= recs[recs.length - 1]!.at).toBe(true);
    expect(days).toHaveLength(7);
    expect(weekRangeLabel("2026-12-19", "pt-BR")).toBe("13 a 19 de dezembro");
    expect(weekRangeLabel("2026-12-19", "en")).toBe("December 13–19");
  });
});
