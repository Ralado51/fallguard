import { describe, expect, it } from "vitest";
import type { Incident } from "../api";
import { alertTitleKey, dayEntries, daySummary, filterCounts, isHelpIncident, weekSummary } from "./diary";

const base = (id: string, at: string, over: Partial<Incident> = {}): Incident => ({
  incident_id: id, session_id: "s1", subject_ref: "sub", status: "CHECK_IN", source_event_ids: [], rule_version: "r", policy_version: "p",
  coverage_snapshot: { VISION: "AVAILABLE", IMU: "AVAILABLE" }, reasons: ["vision:possible_posture_transition"], created_at: at, updated_at: at,
  delivery_status: "NOT_APPLICABLE", actor_type: "SYSTEM", resolution_reason: null, audit_version: 1, mode: "TEST", ...over,
});

describe("diário — contagem coerente", () => {
  const incidents = [
    base("help-open", "2026-12-18T10:00:00Z", { status: "ALERT_SENT", reasons: ["user:manual_help_request"] }),
    base("fall-open", "2026-12-18T11:00:00Z", { status: "CHECK_IN", coverage_snapshot: { VISION: "UNAVAILABLE", IMU: "UNKNOWN" } }),
    base("fall-resolved", "2026-12-18T12:00:00Z", { status: "RESOLVED" }),
    base("older", "2026-12-10T09:00:00Z", { status: "RESOLVED" }),
  ];
  const days = ["2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"];

  it("pedido de ajuda e incidentes abertos/resolvidos contam como alerta no dia e na semana", () => {
    expect(isHelpIncident(incidents[0]!)).toBe(true);
    expect(daySummary(incidents, "2026-12-18")).toEqual({ alerts: 3, nocov: 1 });
    expect(weekSummary(incidents, days)).toEqual({ alerts: 3, nocov: 1 });
    expect(daySummary(incidents, "2026-12-17")).toEqual({ alerts: 0, nocov: 0 });
  });

  it("filtros usam a mesma fonte: Quedas exclui pedido de ajuda; Todos inclui", () => {
    expect(filterCounts(incidents, days)).toEqual({ all: 3, alerts: 2, nocov: 1, help: 1 });
    expect(dayEntries(incidents, "2026-12-18", "all")).toHaveLength(3);
    expect(dayEntries(incidents, "2026-12-18", "alerts").map((i) => i.incident_id)).toEqual(["fall-open", "fall-resolved"]);
    expect(dayEntries(incidents, "2026-12-18", "help").map((i) => i.incident_id)).toEqual(["help-open"]);
    expect(dayEntries(incidents, "2026-12-18", "nocov").map((i) => i.incident_id)).toEqual(["fall-open"]);
  });

  it("título do alerta em andamento depende da origem e do reconhecimento", () => {
    expect(alertTitleKey(incidents[0]!)).toBe("platform.alert.help_pending");
    expect(alertTitleKey(incidents[1]!)).toBe("platform.alert.fall_pending");
    expect(alertTitleKey(base("a", "2026-12-18T10:00:00Z", { status: "ACKNOWLEDGED" }))).toBe("platform.alert.acknowledged");
  });
});
