/** v1.2: "gerado por IA" só quando o backend devolve kind AI_GENERATED; fallback é destacado. */
import type { IncidentSummary } from "../api";

export type SummaryLabelKind = "AI" | "DETERMINISTIC" | "OMITTED";

export function summaryLabelKind(summary: IncidentSummary): SummaryLabelKind {
  if (summary.kind === "OMITTED") return "OMITTED";
  if (summary.ai?.kind === "AI_GENERATED") return "AI";
  return "DETERMINISTIC";
}

export function isDeterministicFallback(summary: IncidentSummary): boolean {
  return Boolean(summary.ai && summary.ai.kind !== "AI_GENERATED");
}
