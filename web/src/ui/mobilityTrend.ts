/** v1.2 (RF36): formatação pura da tendência candidata de mobilidade (sem alegação clínica). */
import type { V2MobilityTrend } from "../api";

export type TrendDirection = "UP" | "DOWN" | "STABLE";

export function trendDirection(trend: V2MobilityTrend | null): TrendDirection | null {
  return trend ? trend.direction : null;
}

/** Número em spm com 1 casa; "—" quando ausente (nunca inventa valor). */
export function formatSpm(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value) ? `${value.toFixed(1)} spm` : "—";
}

/** Duração da janela em segundos; "—" quando ausente. */
export function formatSeconds(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value) ? `${value.toFixed(1)} s` : "—";
}

/** Delta com sinal explícito; "—" sem tendência. */
export function formatTrendDelta(trend: V2MobilityTrend | null): string {
  if (!trend || !Number.isFinite(trend.delta)) return "—";
  const sign = trend.delta > 0 ? "+" : "";
  return `${sign}${trend.delta.toFixed(1)} spm`;
}

/** Classe de cor acessível (sempre acompanhada de texto direcional). */
export function trendClass(direction: TrendDirection | null): string {
  if (direction === "UP") return "fg-trend-up";
  if (direction === "DOWN") return "fg-trend-down";
  return "fg-trend-stable";
}
