/**
 * rc30: bloco "Como o FallGuard decidiu" — mostra as etapas determinísticas do incidente
 * (cobertura, evidência, fusão, alerta e avisos) a partir da timeline, dos traces persistidos
 * dos agentes v2 e das notificações. Nada é inventado: etapa sem dado diz "Não houve sinal desta fonte."
 */
import { useEffect, useId, useState } from "react";
import {
  getIncidentAgents,
  getIncidentNotifications,
  loadSession,
  type AgentTrace,
  type Incident,
  type NotificationDelivery,
  type TimelineEntry,
} from "../api";
import { useI18n } from "../i18n/useI18n";
import { InputModeBadge } from "../ui/InputModeBadge";
import { fusionSources } from "../ui/incidentTimeline";

type SourceKey = "phone" | "board" | "camera" | "button" | "wear";

const KIND_KEYS: Record<string, string> = {
  POSSIBLE_POSTURE_TRANSITION: "agents.evidence.kind.POSSIBLE_POSTURE_TRANSITION",
  POSSIBLE_IMPACT: "agents.evidence.kind.POSSIBLE_IMPACT",
  MANUAL_HELP: "agents.evidence.kind.MANUAL_HELP",
  GAIT_WINDOW_SUMMARY: "agents.evidence.kind.GAIT_WINDOW_SUMMARY",
  ACTIVITY_SEGMENT: "agents.evidence.kind.ACTIVITY_SEGMENT",
};
const FUSION_REASONS = new Set([
  "fusion-v2:divergent_signal",
  "fusion-v2:retains_incident",
  "fusion-v2:no_auto_cancel",
  "fusion-v2:both_valid_quality",
  "fusion-v2:temporal_window<=2s",
  "fusion-v2:same_session",
  "fusion-v2:subject_match",
  "fusion-v2:distinct_device_or_position",
  "fusion-v2:wrist_trunk_pair",
  "fusion-v2:vision_imu_pair",
  "fusion-v2:multi_device_pair",
  "fusion-v2:candidate_pair",
  "fusion-v2:evaluated",
  "fusion-v2:outside_temporal_window",
  "fusion-v2:same_device_ignored",
  "fusion-v2:quality_invalid",
]);
const ALERT_KEYS: Record<string, string> = {
  CANDIDATE: "agents.alert.candidate",
  CHECK_IN: "agents.alert.check_in",
  ALERT_PENDING: "agents.alert.alert_pending",
  ALERT_SENT: "agents.alert.alert_sent",
  RECEIVED: "agents.alert.received",
  ACKNOWLEDGED: "agents.alert.acknowledged",
  RESOLVED: "agents.alert.resolved",
};

function sourceOfKind(kind: string, sourceId = ""): SourceKey {
  if (kind === "WEAR_OS") return "wear";
  if (kind === "ESP32_C3_MPU6050" || /esp32|board/i.test(sourceId)) return "board";
  if (kind === "WEBCAM") return "camera";
  return "phone";
}
function sourceOfV1(src: string, sourceId = ""): SourceKey {
  if (src === "VISION") return "camera";
  if (/esp32|board/i.test(sourceId)) return "board";
  return "phone";
}

export function IncidentAgentsCard({ incident, timeline }: { incident: Incident; timeline: TimelineEntry[] }) {
  const { t, lang } = useI18n();
  const [open, setOpen] = useState(false);
  const id = useId();
  const [traces, setTraces] = useState<AgentTrace[] | null>(null);
  const [notices, setNotices] = useState<NotificationDelivery[] | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const session = loadSession();
    if (!session) return;
    let cancelled = false;
    Promise.all([
      getIncidentAgents(session, incident.incident_id),
      getIncidentNotifications(session, incident.incident_id),
    ])
      .then(([a, n]) => {
        if (cancelled) return;
        setTraces(a.traces);
        setNotices(n.notifications);
        setUnavailable(false);
      })
      .catch(() => {
        if (!cancelled) {
          setTraces([]);
          setNotices([]);
          setUnavailable(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [incident.incident_id]);

  const fmtTime = (iso: string) =>
    new Date(iso).toLocaleTimeString(lang === "en" ? "en-US" : "pt-BR", { hour: "2-digit", minute: "2-digit", hour12: false });
  const traceList = traces ?? [];
  const byAgent = (name: string) => traceList.filter((x) => x.agent === name);
  const rulesFor = (names: string[]) => [...new Set(traceList.filter((x) => names.includes(x.agent)).map((x) => x.rule_version))];
  const kindLabel = (kind: string) => t(KIND_KEYS[kind] ?? "agents.evidence.kind.OTHER");

  // 1) Cobertura
  const covTraces = byAgent("coverage");
  const covKeys = Object.entries(incident.coverage_snapshot);
  const covRule = covTraces[0]?.rule_version ?? (covKeys.length ? "coverage-rules-v2" : null);
  const covAt = covTraces[0]?.at ?? (covKeys.length ? incident.created_at : null);
  let covText: string | null = null;
  if (covTraces.length) {
    const agg = covTraces[covTraces.length - 1]!.decision;
    const label = t(`agents.coverage.aggregate.${agg}`);
    covText = t(agg === "AVAILABLE" ? "agents.coverage.available" : agg === "DEGRADED" ? "agents.coverage.degraded" : "agents.coverage.none", { list: label });
  } else if (covKeys.length) {
    const list = covKeys.map(([k, v]) => `${t(`care.modality.${k}` as "care.modality.VISION")}: ${t(`care.coverage.${v}`)}`).join(" · ");
    const allAvail = covKeys.every(([, v]) => v === "AVAILABLE");
    covText = t(allAvail ? "agents.coverage.available" : "agents.coverage.degraded", { list });
  }

  // 2) Evidência
  type EvRow = { source: SourceKey; at: string; kind: string; mode: string; rule: string };
  const evRows: EvRow[] = [];
  timeline.forEach((e) => {
    if (e.type === "V2_EVIDENCE" && e.v2_evidence) {
      const v = e.v2_evidence;
      evRows.push({ source: sourceOfKind(v.device_kind, v.source_id), at: e.at, kind: v.kind, mode: v.input_mode, rule: rulesFor(["device", "clock", "quality"]).join(" · ") || "agent-device-v1" });
    } else if (e.type === "EVIDENCE" && e.evidence) {
      const src = String(e.evidence.source);
      evRows.push({
        source: sourceOfV1(src, String(e.evidence.source_id ?? "")),
        at: e.at,
        kind: String(e.evidence.kind),
        mode: String(e.evidence.input_mode),
        rule: String(e.evidence.detector_version ?? "") || rulesFor(["device", "clock", "quality"]).join(" · "),
      });
    }
  });
  const manual = incident.reasons.some((r) => r.includes("manual_help") || r.startsWith("user:"));
  if (manual && !evRows.some((r) => r.source === "button")) {
    evRows.push({ source: "button", at: incident.created_at, kind: "MANUAL_HELP", mode: "LIVE", rule: incident.rule_version });
  }
  const fixedSources: SourceKey[] = ["phone", "board", "camera", "button"];
  const extraSources = (["wear"] as SourceKey[]).filter((s) => evRows.some((r) => r.source === s));
  const allSources = [...fixedSources, ...extraSources];
  const hasEvidence = evRows.length > 0;

  // 3) Fusão
  const fusionTraces = byAgent("fusion");
  const fusionEntries = timeline.map((e, i) => ({ e, i })).filter((x) => x.e.type === "FUSION");
  const fusionRule = fusionTraces[0]?.rule_version ?? fusionEntries[0]?.e.rule_version ?? (fusionTraces.length || fusionEntries.length ? "fusion-rules-v2" : null);
  const fusionAt = fusionTraces[0]?.at ?? fusionEntries[0]?.e.at ?? null;
  const fusionHuman = (reasons: string[]) =>
    [...new Set(reasons.filter((r) => FUSION_REASONS.has(r)).map((r) => t(`agents.fusion.reason.${r}` as "agents.fusion.reason.fusion-v2:evaluated")))].join(" · ");
  const fusionRows: { at: string; text: string; why: string; rule: string }[] = [];
  fusionTraces.forEach((tr) => {
    const why = fusionHuman(tr.reasons);
    const txt = tr.decision === "fuse" ? t("agents.fusion.fuse", { sources: why }) : tr.decision === "diverge" ? t("agents.fusion.diverge", { sources: why }) : t("agents.fusion.none");
    fusionRows.push({ at: tr.at, text: txt, why, rule: tr.rule_version });
  });
  if (fusionRows.length === 0) {
    fusionEntries.forEach(({ e, i }) => {
      fusionRows.push({
        at: e.at,
        text: t("incident.human.fusion", { sources: fusionSources(timeline, i, t) }),
        why: "",
        rule: e.rule_version ?? "fusion-rules-v1",
      });
    });
  }

  // 4) Regra de alerta
  const transitions = timeline.filter((e) => e.type === "TRANSITION" && e.to_status);
  const alertRows = transitions.map((e) => {
    const to = e.to_status ?? "";
    const whyKey = e.reasons.some((r) => /timeout/.test(r))
      ? "agents.alert.why_timeout"
      : e.reasons.some((r) => /user_requested_help|user_reported/.test(r))
        ? "agents.alert.why_user_help"
        : e.reasons.some((r) => /manual_help/.test(r))
          ? "agents.alert.why_manual"
          : null;
    return { at: e.at, text: t(ALERT_KEYS[to] ?? "incident.human.other", { status: t(`care.status.${to}` as "care.status.ALERT_SENT") }), why: whyKey && to === "ALERT_SENT" ? t(whyKey) : "", rule: e.rule_version ?? "—" };
  });
  const alertRule = transitions[0]?.rule_version ?? null;

  // 5) Avisos
  const noticeList = notices ?? [];
  const noticeHuman = (n: NotificationDelivery) =>
    `${t(`notify.summary.${n.channel}`)}: ${t(`agents.notice.status.${n.status}`)}`;

  const stepsWithData = [Boolean(covText), hasEvidence, fusionRows.length > 0, alertRows.length > 0, noticeList.length > 0].filter(Boolean).length;
  const summary = unavailable
    ? t("agents.unavailable")
    : stepsWithData === 0
      ? t("agents.summary_none")
      : t("agents.summary", { n: stepsWithData, notices: noticeList.length });

  const Step = ({ testId, name, at, rule, children }: { testId: string; name: string; at: string | null; rule: string | null; children: React.ReactNode }) => (
    <li className="flex flex-col gap-1 rounded-xl bg-paper px-4 py-3" data-testid={testId}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <strong className="text-[15px] leading-[22px] text-ink">{name}</strong>
        {at && <span className="text-[13px] text-ink-muted">{t("agents.at")} {fmtTime(at)}</span>}
        {rule && <span className="text-[13px] text-ink-muted">{t("agents.rule")} <code>{rule}</code></span>}
      </div>
      <div className="text-[14px] leading-5 text-ink">{children}</div>
    </li>
  );

  return (
    <section className="rounded-2xl border border-rule bg-white p-4" data-testid="incident-agents" aria-label={t("agents.title")}>
      <p className="text-[15px] leading-[22px] text-ink" data-testid="incident-agents-summary">{summary}</p>
      <button
        type="button"
        className="fg-tech-toggle"
        aria-expanded={open}
        aria-controls={id}
        data-testid="incident-agents-toggle"
        onClick={() => setOpen((v) => !v)}
      >
        {open ? `▾ ${t("agents.title")}` : `▸ ${t("agents.title")}`}
      </button>
      <div id={id} hidden={!open} data-testid="incident-agents-body" className="mt-2 flex flex-col gap-2" style={!open ? { display: "none" } : undefined}>
        {unavailable ? null : (
          <ol className="flex flex-col gap-2">
            <Step testId="agent-step-coverage" name={t("agents.step.coverage")} at={covAt} rule={covRule}>
              {covText ?? t("agents.no_signal")}
            </Step>
            <Step testId="agent-step-evidence" name={t("agents.step.evidence")} at={evRows[0]?.at ?? null} rule={rulesFor(["device", "clock", "quality", "dedup"]).join(" · ") || evRows[0]?.rule || null}>
              {hasEvidence ? (
                <ul className="flex flex-col gap-1">
                  {allSources.map((src) => {
                    const rows = evRows.filter((r) => r.source === src);
                    return (
                      <li key={src} data-testid={`agent-evidence-${src}`}>
                        <strong>{t(`agents.evidence.source.${src}`)}:</strong>{" "}
                        {rows.length === 0
                          ? t("agents.no_signal")
                          : rows.map((r, i) => (
                              <span key={i}>
                                {i > 0 && " · "}
                                {fmtTime(r.at)} {kindLabel(r.kind)}{" "}
                                <InputModeBadge mode={r.mode as "LIVE" | "REPLAY" | "SYNTHETIC"} />
                                {r.rule ? <> ({t("agents.rule")} <code>{r.rule}</code>)</> : null}
                              </span>
                            ))}
                      </li>
                    );
                  })}
                </ul>
              ) : t("agents.no_signal")}
            </Step>
            <Step testId="agent-step-fusion" name={t("agents.step.fusion")} at={fusionAt} rule={fusionRule}>
              {fusionRows.length === 0 ? t("agents.no_signal") : (
                <ul className="flex flex-col gap-1">
                  {fusionRows.map((r, i) => (
                    <li key={i} data-testid="agent-fusion-row">
                      {fmtTime(r.at)} {r.text} {r.why && <span className="text-ink-muted">({r.why})</span>}
                    </li>
                  ))}
                </ul>
              )}
            </Step>
            <Step testId="agent-step-alert" name={t("agents.step.alert")} at={alertRows[0]?.at ?? null} rule={alertRule}>
              {alertRows.length === 0 ? t("agents.no_signal") : (
                <ul className="flex flex-col gap-1">
                  {alertRows.map((r, i) => (
                    <li key={i} data-testid="agent-alert-row">
                      {fmtTime(r.at)} {r.text} {r.why && <span className="text-ink-muted">({r.why})</span>}
                    </li>
                  ))}
                </ul>
              )}
            </Step>
            <Step testId="agent-step-notices" name={t("agents.step.notices")} at={noticeList[0]?.updated_at ?? null} rule={noticeList.length ? "notify" : null}>
              {noticeList.length === 0 ? t("agents.no_signal") : (
                <ul className="flex flex-col gap-1">
                  {noticeList.map((n, i) => (
                    <li key={i} data-testid="agent-notice-row">
                      {noticeHuman(n)} · {fmtTime(n.updated_at)}
                    </li>
                  ))}
                </ul>
              )}
            </Step>
          </ol>
        )}
      </div>
    </section>
  );
}
