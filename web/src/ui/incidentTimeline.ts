/**
 * v1.2 (rc17): leitura humana da timeline do incidente (evidência v2, fusão e sensores).
 * Funções puras compartilhadas por PlatformIncidentPage e IncidentPage.
 */
import type { TimelineEntry, V2TimelineEvidence } from "../api";
import { humanDeviceName } from "../platform/human";

type T = (key: string, vars?: Record<string, string | number>) => string;

export function v2DeviceLabel(v: V2TimelineEvidence, t: T): string {
  return humanDeviceName(v.device_kind, v.device_id, t);
}

export function v1SourceLabel(source: string, t: T): string {
  if (source === "VISION") return t("human.sensor.VISION");
  if (source === "IMU") return t("human.sensor.IMU");
  if (source === "USER") return t("incident.source_user");
  return t("human.sensor.other");
}

/** "Sensores deste incidente": dispositivos das evidências v2 e fontes das evidências v1. */
export function incidentSensors(timeline: TimelineEntry[], t: T): string[] {
  const out: string[] = [];
  const add = (s: string) => {
    if (!out.includes(s)) out.push(s);
  };
  // A mesma evidência pode estar nas duas trilhas (v1 e v2): a v2 tem o dispositivo humano.
  const v2EventIds = new Set(
    timeline.filter((e) => e.type === "V2_EVIDENCE" && e.v2_evidence).map((e) => e.v2_evidence!.event_id),
  );
  for (const e of timeline) {
    if (e.type === "V2_EVIDENCE" && e.v2_evidence) {
      const v = e.v2_evidence;
      add(`${v2DeviceLabel(v, t)} (${v.device_kind}, ${v.body_position})`);
    } else if (e.type === "EVIDENCE" && e.evidence) {
      const id = String(e.evidence.event_id ?? "");
      if (v2EventIds.has(id)) continue;
      const src = String(e.evidence.source ?? "");
      add(`${v1SourceLabel(src, t)} (${src})`);
    }
  }
  return out;
}

/** "Sinais combinados: <fontes>" a partir das evidências anteriores à entrada FUSION. */
export function fusionSources(timeline: TimelineEntry[], index: number, t: T): string {
  const names: string[] = [];
  const add = (s: string) => {
    if (!names.includes(s)) names.push(s);
  };
  const prior = timeline.slice(0, index);
  const v2EventIds = new Set(
    prior.filter((e) => e.type === "V2_EVIDENCE" && e.v2_evidence).map((e) => e.v2_evidence!.event_id),
  );
  for (const e of prior) {
    if (e.type === "V2_EVIDENCE" && e.v2_evidence) add(v2DeviceLabel(e.v2_evidence, t));
    else if (e.type === "EVIDENCE" && e.evidence) {
      if (v2EventIds.has(String(e.evidence.event_id ?? ""))) continue;
      add(v1SourceLabel(String(e.evidence.source ?? ""), t));
    }
  }
  return names.length ? names.join(" + ") : t("incident.fusion_default_sources");
}
