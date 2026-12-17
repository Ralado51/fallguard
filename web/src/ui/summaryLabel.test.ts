import { describe, expect, it } from "vitest";
import type { IncidentSummary } from "../api";
import { isDeterministicFallback, summaryLabelKind } from "./summaryLabel";

const base: IncidentSummary = {
  summary_version: "1.0",
  rules_version: "incident-summary-deterministic-v1",
  kind: "DETERMINISTIC",
  label: "Resumo determinístico (não é IA)",
  incident_id: "inc-1",
  provider: "deterministic",
  facts: [],
  limits: [],
};

describe("summaryLabelKind", () => {
  it("nunca mostra rótulo de IA sem ai.kind AI_GENERATED", () => {
    expect(summaryLabelKind(base)).toBe("DETERMINISTIC");
    expect(
      summaryLabelKind({ ...base, ai: { contract_version: "v1", label: "gerado por IA", kind: "DETERMINISTIC_FALLBACK", statements: [], limits: [] } }),
    ).toBe("DETERMINISTIC");
    expect(isDeterministicFallback({ ...base, ai: { contract_version: "v1", label: "x", kind: "DETERMINISTIC_FALLBACK", statements: [], limits: [] } })).toBe(true);
  });

  it("usa AI apenas quando kind é AI_GENERATED", () => {
    const s: IncidentSummary = {
      ...base,
      ai: { contract_version: "v1", label: "gerado por IA", kind: "AI_GENERATED", statements: [], limits: [] },
    };
    expect(summaryLabelKind(s)).toBe("AI");
    expect(isDeterministicFallback(s)).toBe(false);
  });

  it("respeita OMITTED", () => {
    expect(summaryLabelKind({ ...base, kind: "OMITTED" })).toBe("OMITTED");
  });
});
