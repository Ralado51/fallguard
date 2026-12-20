/**
 * rc23: agregações puras do Diário e dos Insights (determinísticas, sem LLM).
 * Fonte: incidentes da sessão + janelas de mobilidade + cobertura v2 + eventos v2.
 */
import type { Incident, V2Coverage, V2MobilityTrends, V2MobilityWindow } from "../api";

export type DiaryFilter = "all" | "alerts" | "help" | "nocov" | "mobility";
export const FILTERS: DiaryFilter[] = ["all", "alerts", "help", "nocov", "mobility"];
export type Mode = "LIVE" | "REPLAY" | "SYNTHETIC";

export function isHelpIncident(inc: Incident): boolean {
  return inc.reasons.some((r) => r.includes("manual_help") || r.startsWith("user:"));
}
export function isNoCoverageIncident(inc: Incident): boolean {
  return Object.values(inc.coverage_snapshot).some((v) => v !== "AVAILABLE");
}
export function inputModeOfIncident(inc: Incident): Mode {
  for (const r of inc.reasons) {
    const m = /^input:(LIVE|REPLAY|SYNTHETIC)$/.exec(r);
    if (m) return m[1] as Mode;
  }
  return "LIVE";
}
export function incidentSourceKey(inc: Incident): "camera" | "motion" | "manual" | "sensor" {
  if (isHelpIncident(inc)) return "manual";
  for (const r of inc.reasons) {
    if (r.startsWith("vision:")) return "camera";
    if (r.startsWith("imu:")) return "motion";
  }
  if (inc.coverage_snapshot.VISION) return "camera";
  if (inc.coverage_snapshot.IMU) return "motion";
  return "sensor";
}

export function dayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function todayKey(now: Date = new Date()): string {
  return dayKey(now.toISOString());
}
export function shiftDate(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function weekDays(end: string): string[] {
  return Array.from({ length: 7 }, (_, i) => shiftDate(end, i - 6));
}
export function lastSevenDays(now: Date = new Date()): string[] {
  return weekDays(todayKey(now));
}

const MONTHS_PT = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MONTHS_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAY_PT = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const WEEKDAY_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const WEEKDAY_SHORT_PT = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"];
const WEEKDAY_SHORT_EN = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

function parseDate(date: string): Date {
  return new Date(`${date}T12:00:00`);
}
export function dayNumber(date: string): number {
  return parseDate(date).getDate();
}
export function weekdayShort(date: string, lang: "pt-BR" | "en"): string {
  return (lang === "en" ? WEEKDAY_SHORT_EN : WEEKDAY_SHORT_PT)[parseDate(date).getDay()]!;
}
export function weekdayFull(date: string, lang: "pt-BR" | "en"): string {
  return (lang === "en" ? WEEKDAY_EN : WEEKDAY_PT)[parseDate(date).getDay()]!;
}
export function monthName(date: string, lang: "pt-BR" | "en"): string {
  return (lang === "en" ? MONTHS_EN : MONTHS_PT)[parseDate(date).getMonth()]!;
}
export function weekRangeLabel(end: string, lang: "pt-BR" | "en"): string {
  const start = shiftDate(end, -6);
  const ds = parseDate(start);
  const de = parseDate(end);
  if (lang === "en") {
    if (ds.getMonth() === de.getMonth()) return `${monthName(start, "en")} ${ds.getDate()}–${de.getDate()}`;
    return `${monthName(start, "en")} ${ds.getDate()} – ${monthName(end, "en")} ${de.getDate()}`;
  }
  if (ds.getMonth() === de.getMonth()) return `${ds.getDate()} a ${de.getDate()} de ${monthName(end, "pt-BR")}`;
  return `${ds.getDate()} de ${monthName(start, "pt-BR")} a ${de.getDate()} de ${monthName(end, "pt-BR")}`;
}
export function dayTitleFull(date: string, today: string, lang: "pt-BR" | "en"): string {
  const wd = weekdayFull(date, lang);
  const dn = dayNumber(date);
  const mn = monthName(date, lang);
  if (lang === "en") {
    const base = `${wd}, ${mn} ${dn}`;
    return date === today ? `Today, ${base}` : base;
  }
  const base = `${wd} ${dn} de ${mn}`;
  return date === today ? `Hoje, ${base}` : base;
}

export interface MobilityRow {
  id: string;
  at: string;
  date: string;
  device_id: string;
  device_kind: string;
  body_position: string;
  input_mode: Mode;
  steps: number | null;
  cadence: number | null;
  regularity: string | null;
  window_s: number | null;
}
export function mobilityRows(trends: V2MobilityTrends | null): MobilityRow[] {
  if (!trends) return [];
  return trends.windows.map((w: V2MobilityWindow) => ({
    id: w.event_id,
    at: w.observed_at ?? w.received_at,
    date: dayKey(w.observed_at ?? w.received_at),
    device_id: w.device_id,
    device_kind: w.device_kind,
    body_position: w.body_position,
    input_mode: w.input_mode,
    steps: typeof w.features.steps_candidate === "number" ? w.features.steps_candidate : null,
    cadence: typeof w.features.cadence_spm === "number" ? w.features.cadence_spm : null,
    regularity: typeof w.features.regularity_band === "string" ? w.features.regularity_band : null,
    window_s: typeof w.features.window_s === "number" ? w.features.window_s : null,
  }));
}

export function filterCounts(
  incidents: Incident[],
  mobility: MobilityRow[],
  days: string[],
): Record<DiaryFilter, number> {
  const incs = incidents.filter((i) => days.includes(dayKey(i.created_at)));
  const mob = mobility.filter((m) => days.includes(m.date));
  return {
    all: incs.length + mob.length,
    alerts: incs.filter((i) => !isHelpIncident(i)).length,
    help: incs.filter(isHelpIncident).length,
    nocov: incs.filter(isNoCoverageIncident).length,
    mobility: mob.length,
  };
}
export function dayIncidents(incidents: Incident[], day: string, filter: DiaryFilter): Incident[] {
  if (filter === "mobility") return [];
  return incidents
    .filter((i) => dayKey(i.created_at) === day)
    .filter((i) =>
      filter === "nocov" ? isNoCoverageIncident(i) : filter === "help" ? isHelpIncident(i) : filter === "alerts" ? !isHelpIncident(i) : true,
    );
}
export function dayMobility(mobility: MobilityRow[], day: string, filter: DiaryFilter): MobilityRow[] {
  if (filter !== "all" && filter !== "mobility") return [];
  return mobility.filter((m) => m.date === day);
}
/** Categorias do dia para a barra colorida do cartão da semana. */
export function dayCategories(incidents: Incident[], mobility: MobilityRow[], day: string): {
  alerts: number;
  help: number;
  nocov: number;
  mobility: number;
} {
  const incs = incidents.filter((i) => dayKey(i.created_at) === day);
  return {
    alerts: incs.filter((i) => !isHelpIncident(i)).length,
    help: incs.filter(isHelpIncident).length,
    nocov: incs.filter(isNoCoverageIncident).length,
    mobility: mobility.filter((m) => m.date === day).length,
  };
}

/* ---------------------------------------------------------------- Insights */

export type InsightCategory = "mobility" | "alerts" | "help" | "coverage" | "devices";
export const INSIGHT_CATEGORIES: InsightCategory[] = ["mobility", "alerts", "help", "coverage", "devices"];

export interface InsightItem {
  id: string;
  at: string;
  date: string;
  mode: Mode;
  kind: string; // incident kind/source or mobility kind
  sourceKey: "camera" | "motion" | "manual" | "sensor" | "phone" | "wear" | "esp32" | "webcam" | "other";
  device_id?: string;
  incident_id?: string;
  noCoverage?: boolean;
  experimental: boolean;
}

function deviceSourceKey(kind: string): InsightItem["sourceKey"] {
  if (kind === "PHONE_ANDROID") return "phone";
  if (kind === "WEAR_OS") return "wear";
  if (kind === "ESP32_C3_MPU6050") return "esp32";
  if (kind === "WEBCAM") return "webcam";
  return "other";
}

export function insightItems(incidents: Incident[], mobility: MobilityRow[]): InsightItem[] {
  const incItems: InsightItem[] = incidents.map((inc) => ({
    id: inc.incident_id,
    at: inc.created_at,
    date: dayKey(inc.created_at),
    mode: inputModeOfIncident(inc),
    kind: isHelpIncident(inc) ? "help" : "fall",
    sourceKey: incidentSourceKey(inc),
    incident_id: inc.incident_id,
    noCoverage: isNoCoverageIncident(inc),
    experimental: isHelpIncident(inc) ? false : inputModeOfIncident(inc) !== "LIVE",
  }));
  const mobItems: InsightItem[] = mobility.map((m) => ({
    id: m.id,
    at: m.at,
    date: m.date,
    mode: m.input_mode,
    kind: "mobility",
    sourceKey: deviceSourceKey(m.device_kind),
    device_id: m.device_id,
    experimental: true,
  }));
  return [...incItems, ...mobItems].sort((a, b) => b.at.localeCompare(a.at));
}

/** Fonte única para totais, origem (LIVE/SYNTHETIC/REPLAY) e gráfico: a lista da categoria na janela. */
export function categoryItems(cat: InsightCategory, items: InsightItem[], days: string[]): InsightItem[] {
  const week = items.filter((i) => days.includes(i.date));
  if (cat === "mobility") return week.filter((i) => i.kind === "mobility");
  if (cat === "alerts") return week.filter((i) => i.kind === "fall");
  if (cat === "help") return week.filter((i) => i.kind === "help");
  if (cat === "coverage") return week.filter((i) => i.kind !== "mobility" && i.noCoverage === true);
  // Aparelhos: um item por aparelho visto na semana (mesma janela dos demais).
  const seen = new Set<string>();
  const devices: InsightItem[] = [];
  for (const it of week) {
    if (!it.device_id || seen.has(it.device_id)) continue;
    seen.add(it.device_id);
    devices.push(it);
  }
  return devices;
}

export function categoryCounts(incidents: Incident[], mobility: MobilityRow[], _coverage: V2Coverage | null, days: string[]): Record<InsightCategory, number> {
  const items = insightItems(incidents, mobility);
  const out = {} as Record<InsightCategory, number>;
  for (const cat of INSIGHT_CATEGORIES) out[cat] = categoryItems(cat, items, days).length;
  return out;
}

export function dailySeries(items: InsightItem[], days: string[]): Array<{ date: string; LIVE: number; SYNTHETIC: number; REPLAY: number; total: number }> {
  return days.map((date) => {
    const dayItems = items.filter((i) => i.date === date);
    const LIVE = dayItems.filter((i) => i.mode === "LIVE").length;
    const SYNTHETIC = dayItems.filter((i) => i.mode === "SYNTHETIC").length;
    const REPLAY = dayItems.filter((i) => i.mode === "REPLAY").length;
    return { date, LIVE, SYNTHETIC, REPLAY, total: LIVE + SYNTHETIC + REPLAY };
  });
}

/** "O que se repete": só com dados suficientes (≥2 ocorrências do mesmo rótulo e ≥2 itens). */
export function repeats(items: InsightItem[], cat: InsightCategory): Array<{ key: string; count: number }> {
  if (items.length < 2) return [];
  const counts = new Map<string, number>();
  for (const it of items) {
    const key = cat === "devices" ? (it.device_id ?? it.sourceKey) : cat === "mobility" ? `${it.sourceKey}:${it.mode}` : `${it.kind}:${it.sourceKey}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .filter(([, n]) => n >= 2)
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

export type AttentionKind = "device_unavailable" | "coverage_degraded" | "pending_incident" | "experimental_evidence";
export interface AttentionItem {
  id: string;
  kind: AttentionKind;
  device_id?: string;
  device_kind?: string;
  sensor?: string;
  incident_id?: string;
  at?: string;
  help?: boolean;
  acknowledged?: boolean;
}
export function attentionItems(incidents: Incident[], items: InsightItem[], coverage: V2Coverage | null): AttentionItem[] {
  const out: AttentionItem[] = [];
  for (const c of coverage?.coverage ?? []) {
    if (c.state === "UNAVAILABLE" || c.state === "NO_COVERAGE") {
      out.push({ id: `dev-${c.device_id}-${c.sensor}-${c.state}`, kind: "device_unavailable", device_id: c.device_id, device_kind: c.device_kind, sensor: c.sensor });
    } else if (c.state === "DEGRADED") {
      out.push({ id: `deg-${c.device_id}-${c.sensor}`, kind: "coverage_degraded", device_id: c.device_id, device_kind: c.device_kind, sensor: c.sensor });
    }
  }
  for (const inc of incidents) {
    if (inc.status !== "RESOLVED") {
      out.push({
        id: `pending-${inc.incident_id}`,
        kind: "pending_incident",
        incident_id: inc.incident_id,
        at: inc.created_at,
        help: isHelpIncident(inc),
        acknowledged: inc.status === "ACKNOWLEDGED",
      });
    }
  }
  const exp = items.find((i) => i.experimental);
  if (exp) out.push({ id: `exp-${exp.id}`, kind: "experimental_evidence" });
  return out;
}

export function insightRecords(items: InsightItem[], days: string[]): InsightItem[] {
  return items.filter((i) => days.includes(i.date)).sort((a, b) => b.at.localeCompare(a.at));
}
