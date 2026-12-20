/**
 * Cliente da API (mesma origem via proxy /v1 → backend; CSP connect-src 'self').
 * A sessão de demo (credencial efêmera) fica no localStorage deste navegador,
 * compartilhada entre o spike e /care. Nada de dados pessoais.
 */

export interface DemoSession {
  session_id: string;
  subject_ref: string;
  /** Credencial efêmera da pessoa monitorada (papel SUBJECT, RF25). */
  token: string;
  /** Credencial efêmera do painel do cuidador (papel CAREGIVER, RF25). */
  caregiver_token: string;
  expires_at: string;
  mode: "TEST";
}

export interface Incident {
  incident_id: string;
  session_id: string;
  subject_ref: string;
  status: string;
  source_event_ids: string[];
  rule_version: string;
  policy_version: string;
  coverage_snapshot: Record<string, string>;
  reasons: string[];
  created_at: string;
  updated_at: string;
  delivery_status: string;
  actor_type: string;
  resolution_reason: string | null;
  audit_version: number;
  mode: "TEST";
}

export interface V2TimelineEvidence {
  event_id: string;
  device_id: string;
  device_kind: string;
  body_position: string;
  kind: string;
  input_mode: "LIVE" | "REPLAY" | "SYNTHETIC";
  source: string;
  source_id: string;
  provenance_mode: string;
  provenance_ref: string;
  quality_state: string;
}

export interface TimelineEntry {
  at: string;
  type: "EVIDENCE" | "TRANSITION" | "FUSION" | "V2_EVIDENCE";
  actor_type: string;
  evidence: (Record<string, unknown> & {
    event_id: string;
    received_at: string;
    features: Record<string, unknown>;
    delay_s?: number;
    ordering?: string;
  }) | null;
  v2_evidence?: V2TimelineEvidence | null;
  from_status: string | null;
  to_status: string | null;
  rule_version: string | null;
  reasons: string[];
}

export interface SummaryFact {
  text: string;
  refs: string[];
}

/** RF38 (v1.2): resumo de contexto opcional via LLM (fora do caminho crítico). */
export interface LlmSummary {
  contract_version: string;
  label: string;
  kind: "AI_GENERATED" | "DETERMINISTIC_FALLBACK" | "OMITTED";
  statements: { text: string; refs: string[] }[];
  limits: string[];
  provider?: string;
  model?: string;
}

/** RF29/RF30: resumo determinístico (não é IA) montado só com fatos da timeline. */
export interface IncidentSummary {
  summary_version: string;
  rules_version: string;
  kind: "DETERMINISTIC" | "OMITTED";
  label: string;
  incident_id: string;
  provider: string;
  facts: SummaryFact[];
  limits: string[];
  /** Presente só com FG_LLM_ENABLED=1 no servidor (v1.2). */
  ai?: LlmSummary;
}

/** v1.2: cobertura adaptativa por dispositivo + sensor + posição (coverage-rules-v2). */
export interface V2CoverageEntry {
  device_id: string;
  device_kind: string;
  sensor: string;
  body_position: string;
  state: "UNKNOWN" | "AVAILABLE" | "DEGRADED" | "UNAVAILABLE" | "NO_COVERAGE" | "NOT_SUPPORTED";
  age_s: number | null;
  rule_version: string;
}

export interface V2Coverage {
  evaluated_at: string;
  aggregate: string;
  coverage: V2CoverageEntry[];
  rule_version: string;
}

/** v1.2 (RF36): janelas GAIT_WINDOW_SUMMARY e tendência candidata mínima (mobility-rules-v1). */
export interface V2MobilityFeatures {
  steps_candidate?: number;
  cadence_spm?: number;
  regularity_band?: string;
  oscillation_index?: number | null;
  window_s?: number;
  candidate?: boolean;
}

export interface V2MobilityWindow {
  event_id: string;
  observed_at: string | null;
  received_at: string;
  device_id: string;
  device_kind: string;
  body_position: string;
  input_mode: "LIVE" | "REPLAY" | "SYNTHETIC";
  features: V2MobilityFeatures;
}

export interface V2MobilityBaseline {
  subject_ref: string;
  session_id: string | null;
  basis: string;
  windows: number;
  sessions: number;
  metrics: Record<string, number | null>;
  candidate: boolean;
  rule_version: string;
}

export interface V2MobilityTrend {
  subject_ref: string;
  metric: string;
  baseline_value: number;
  current_value: number;
  delta: number;
  direction: "UP" | "DOWN" | "STABLE";
  basis: string;
  observation: string;
  candidate: boolean;
  rule_version: string;
}

export interface V2MobilityTrends {
  session_id: string;
  subject_ref: string;
  generated_at: string;
  rule_version: string;
  note: string;
  window_limit: number;
  windows: V2MobilityWindow[];
  baseline: V2MobilityBaseline | null;
  trend: V2MobilityTrend | null;
}

export interface V2EventInfo {
  event_id: string;
  kind: string;
  device_id: string;
  device_kind: string;
  body_position: string;
  input_mode: string;
  source?: string;
  source_id?: string;
  incident_id: string | null;
}

/** v1.2 (rc16): aviso ao cuidador fora da tela (status separado do ciclo do incidente). */
export interface NotificationDelivery {
  channel: "SIMULATED" | "EMAIL_SMTP" | "WHATSAPP_META" | "WHATSAPP_D360_SANDBOX";
  adapter: string;
  homologation: boolean;
  recipient_masked: string;
  status: "QUEUED" | "SENT" | "FAILED";
  reason: string | null;
  attempts: number;
  updated_at: string;
}

/** v1.2 (rc30): trace persistido de um agente determinístico v2 (somente leitura). */
export interface AgentTrace {
  event_id: string;
  at: string;
  agent: string;
  rule_version: string;
  decision: string;
  reasons: string[];
  data: Record<string, unknown>;
}

export interface EvidenceAck {
  status: "accepted" | "duplicate";
  event_id: string;
  received_at: string;
  incident_id: string | null;
  note: string | null;
}

const KEY = "fallguard.demoSession";

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function loadSession(): DemoSession | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as DemoSession;
    if (!s.caregiver_token || new Date(s.expires_at).getTime() <= Date.now()) {
      // Sessão antiga sem papel de cuidador ou expirada: força nova sessão.
      localStorage.removeItem(KEY);
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

export function clearSession() {
  localStorage.removeItem(KEY);
}

type Role = "subject" | "caregiver";

async function call<T>(
  path: string,
  init: RequestInit = {},
  session?: DemoSession,
  role: Role = "subject",
): Promise<{ status: number; body: T }> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (session) headers.Authorization = `Bearer ${role === "caregiver" ? session.caregiver_token : session.token}`;
  let res: Response;
  try {
    res = await fetch(path, { ...init, headers: { ...headers, ...(init.headers as Record<string, string>) } });
  } catch (e) {
    throw new ApiError(0, `comunicação indisponível: ${String(e)}`);
  }
  if (!res.ok) {
    let detail = res.statusText;
    try {
      detail = JSON.stringify((await res.json()).detail ?? detail);
    } catch {
      /* corpo não-JSON */
    }
    throw new ApiError(res.status, detail);
  }
  if (res.status === 204) return { status: res.status, body: undefined as T };
  return { status: res.status, body: (await res.json()) as T };
}

/** Modo avaliação: cria SEMPRE uma sessão isolada nova e guarda no navegador. */
export async function createIsolatedSession(): Promise<DemoSession> {
  const { body } = await call<DemoSession>("/v1/demo/sessions", { method: "POST" });
  localStorage.setItem(KEY, JSON.stringify(body));
  return body;
}

/** Reaproveita a sessão válida deste navegador ou cria uma nova. */
export async function ensureSession(): Promise<DemoSession> {
  const existing = loadSession();
  if (existing) return existing;
  const { body } = await call<DemoSession>("/v1/demo/sessions", { method: "POST" });
  localStorage.setItem(KEY, JSON.stringify(body));
  return body;
}

export async function postEvidence(session: DemoSession, evidence: object): Promise<EvidenceAck> {
  return (await call<EvidenceAck>("/v1/evidence", { method: "POST", body: JSON.stringify(evidence) }, session)).body;
}

export async function listIncidents(session: DemoSession): Promise<Incident[]> {
  return (await call<Incident[]>("/v1/incidents", {}, session)).body;
}

export async function getTimeline(
  session: DemoSession,
  incidentId: string,
): Promise<{ incident: Incident; timeline: TimelineEntry[] }> {
  return (await call<{ incident: Incident; timeline: TimelineEntry[] }>(
    `/v1/incidents/${encodeURIComponent(incidentId)}/timeline`,
    {},
    session,
  )).body;
}

/** v1.2 (rc30): traces dos agentes v2 ligados ao incidente (escopo de sessão, papel CAREGIVER). */
export async function getIncidentAgents(session: DemoSession, incidentId: string): Promise<{ incident_id: string; traces: AgentTrace[] }> {
  return (await call<{ incident_id: string; traces: AgentTrace[] }>(
    `/v1/incidents/${encodeURIComponent(incidentId)}/agents`,
    {},
    session,
    "caregiver",
  )).body;
}

/** v1.2 (rc30): traces dos agentes v2 da sessão para os Insights (papel CAREGIVER). */
export async function getSessionAgentTraces(session: DemoSession): Promise<{ session_id: string; traces: AgentTrace[] }> {
  return (await call<{ session_id: string; traces: AgentTrace[] }>("/v1/v2/agents/traces", {}, session, "caregiver")).body;
}

/** v1.2 (rc16): status dos avisos fora da tela de um incidente (destinatários mascarados). */
export async function getIncidentNotifications(
  session: DemoSession,
  incidentId: string,
): Promise<{ incident_id: string; notifications: NotificationDelivery[] }> {
  return (await call<{ incident_id: string; notifications: NotificationDelivery[] }>(
    `/v1/incidents/${encodeURIComponent(incidentId)}/notifications`,
    {},
    session,
  )).body;
}

/** RF29/RF30: resumo determinístico do incidente (não é IA; provedor externo desligado).
 * `lang` vai em Accept-Language: o backend localiza fatos/limites sem mudar o payload
 * (padrão pt-BR quando o cabeçalho não é enviado — v1.1 inalterada). */
export async function getIncidentSummary(
  session: DemoSession,
  incidentId: string,
  lang: "pt-BR" | "en" = "pt-BR",
): Promise<IncidentSummary> {
  return (await call<IncidentSummary>(
    `/v1/incidents/${encodeURIComponent(incidentId)}/summary`,
    { headers: { "Accept-Language": lang } },
    session,
  )).body;
}

/** v1.2: cobertura v2 por dispositivo/sensor/posição (404 quando FG_V12_AGENTS=0). */
export async function getV2Coverage(session: DemoSession): Promise<V2Coverage> {
  return (await call<V2Coverage>("/v1/v2/coverage", {}, session, "caregiver")).body;
}

/** v1.2 (RF36): janelas de marcha e tendência candidata da sessão (404 com flags off). */
export async function getV2MobilityTrends(session: DemoSession): Promise<V2MobilityTrends> {
  return (await call<V2MobilityTrends>("/v1/v2/mobility/trends", {}, session, "caregiver")).body;
}

/** RF24: encerra a sessão no servidor (apaga todos os dados dela) e cria uma nova. */
export async function restartDemo(session: DemoSession | null): Promise<DemoSession> {
  if (session) {
    try {
      await call<unknown>("/v1/demo/session", { method: "DELETE" }, session);
    } catch (e) {
      // 401 = sessão já expirada/removida no servidor: pode seguir. Qualquer outra falha:
      // a sessão AINDA existe no servidor; mantemos a credencial e informamos o erro.
      if (!(e instanceof ApiError && e.status === 401)) throw e;
    }
    clearSession(); // só depois da exclusão confirmada
  }
  return ensureSession();
}

export type CoverageState = "UNKNOWN" | "AVAILABLE" | "DEGRADED" | "UNAVAILABLE";

export interface ModalityCoverage {
  state: CoverageState;
  reasons: string[];
  age_s: number | null;
  input_mode: string | null;
  source_id: string | null;
  clock_skew_s: number | null;
}

export interface Coverage {
  evaluated_at: string;
  overall: "COVERED" | "PARTIAL" | "NO_COVERAGE";
  modalities: Record<"VISION" | "IMU", ModalityCoverage>;
  policy: { rules_version: string; heartbeat_interval_s: number; stale_after_s: number; unavailable_after_s: number };
}

export interface HeartbeatBody {
  schema_version: "1.0";
  modality: "VISION" | "IMU";
  input_mode: "LIVE" | "REPLAY" | "SYNTHETIC";
  source_id: string;
  stream_id: string;
  sent_at: string;
  sequence: number;
  active: boolean;
  quality: { state: "VALID" | "DEGRADED" | "INVALID"; reasons: string[] };
}

/** RF11: heartbeat de modalidade. */
export async function sendHeartbeat(session: DemoSession, body: HeartbeatBody): Promise<{ accepted: boolean }> {
  return (await call<{ accepted: boolean }>("/v1/coverage/heartbeat", { method: "POST", body: JSON.stringify(body) }, session)).body;
}

/** RF13: pedido manual de ajuda em modo TESTE (sem sensores). */
export async function requestManualHelp(session: DemoSession, reason?: string): Promise<Incident> {
  return (await call<Incident>("/v1/incidents/manual", { method: "POST", body: JSON.stringify({ reason: reason ?? null }) }, session)).body;
}

/** RF15/RF16: resposta do usuário ao check-in de teste. */
export async function sendCheckIn(session: DemoSession, incidentId: string, response: "ok" | "need_help"): Promise<Incident> {
  return (await call<Incident>(
    `/v1/incidents/${encodeURIComponent(incidentId)}/check-in`,
    { method: "POST", body: JSON.stringify({ response }) },
    session,
  )).body;
}

/** RF17: confirmação técnica de recebimento do alerta pelo painel. */
export async function sendReceipt(session: DemoSession, incidentId: string): Promise<Incident> {
  return (await call<Incident>(`/v1/incidents/${encodeURIComponent(incidentId)}/receipt`, { method: "POST" }, session, "caregiver")).body;
}

/** RF18: reconhecimento pelo cuidador (não é atendimento). */
export async function acknowledgeIncident(session: DemoSession, incidentId: string): Promise<Incident> {
  return (await call<Incident>(`/v1/incidents/${encodeURIComponent(incidentId)}/ack`, { method: "POST" }, session, "caregiver")).body;
}

/** RF19: resolução explícita com motivo de teste. */
export async function resolveIncident(session: DemoSession, incidentId: string, reason: string): Promise<Incident> {
  return (await call<Incident>(
    `/v1/incidents/${encodeURIComponent(incidentId)}/resolve`,
    { method: "POST", body: JSON.stringify({ reason }) },
    session,
    "caregiver",
  )).body;
}

export interface BenchmarkDetectorMetrics {
  tp: number;
  fp: number;
  fn: number;
  tn: number;
  precision: number | null;
  recall: number | null;
  f1: number | null;
  denominators: { FALL: number; ADL: number };
}

export interface BenchmarkReport {
  benchmark_version: string;
  input_mode: "SYNTHETIC" | "REPLAY" | "LIVE";
  dataset: { name: string; file: string; sha256: string; label: string; note: string };
  splits: { strategy: string; note: string };
  config: Record<string, unknown>;
  reproduce: { command: string; commit: string; manifest_ref: string };
  denominators: { FALL: number; ADL: number; total: number };
  detectors: Record<string, BenchmarkDetectorMetrics>;
  fusion: { fused_pairs: number; divergence_retained: number };
  errors: { scenario_id: string; detector: string; type: string; description: string }[];
  latency: { status: string; note: string };
  limitations: string[];
}

/** RF26: relatório do benchmark sobre cenários SINTÉTICOS (público, sem dados pessoais). */
export async function getBenchmark(): Promise<BenchmarkReport> {
  return (await call<BenchmarkReport>("/v1/benchmark")).body;
}
