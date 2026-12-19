import type { Incident } from "../api";

export type DiaryFilter = "all" | "alerts" | "nocov" | "help";

export function isHelpIncident(inc: Incident): boolean {
  return inc.reasons.some((r) => r.includes("manual_help") || r.startsWith("user:"));
}
export function isNoCoverageIncident(inc: Incident): boolean {
  return Object.values(inc.coverage_snapshot).some((v) => v !== "AVAILABLE");
}
export function dayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function lastSevenDays(now: Date = new Date()): string[] {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now);
    d.setDate(d.getDate() - (6 - i));
    return dayKey(d.toISOString());
  });
}
/** Todo incidente (aberto ou resolvido, incluindo pedido de ajuda) conta como alerta. */
export function daySummary(incidents: Incident[], day: string): { alerts: number; nocov: number } {
  const incs = incidents.filter((i) => dayKey(i.created_at) === day);
  return { alerts: incs.length, nocov: incs.filter(isNoCoverageIncident).length };
}
export function weekSummary(incidents: Incident[], days: string[]): { alerts: number; nocov: number } {
  const incs = incidents.filter((i) => days.includes(dayKey(i.created_at)));
  return { alerts: incs.length, nocov: incs.filter(isNoCoverageIncident).length };
}
export function filterCounts(incidents: Incident[], days: string[]): Record<DiaryFilter, number> {
  const incs = incidents.filter((i) => days.includes(dayKey(i.created_at)));
  return {
    all: incs.length,
    alerts: incs.filter((i) => !isHelpIncident(i)).length,
    nocov: incs.filter(isNoCoverageIncident).length,
    help: incs.filter(isHelpIncident).length,
  };
}
export function dayEntries(incidents: Incident[], day: string, filter: DiaryFilter): Incident[] {
  return incidents
    .filter((i) => dayKey(i.created_at) === day)
    .filter((i) =>
      filter === "nocov" ? isNoCoverageIncident(i) : filter === "help" ? isHelpIncident(i) : filter === "alerts" ? !isHelpIncident(i) : true,
    );
}
export function alertTitleKey(inc: Incident): string {
  if (inc.status === "ACKNOWLEDGED") return "platform.alert.acknowledged";
  return isHelpIncident(inc) ? "platform.alert.help_pending" : "platform.alert.fall_pending";
}
