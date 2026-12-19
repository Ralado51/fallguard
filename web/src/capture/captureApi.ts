/**
 * Cliente dos endpoints v2 usados pela página de captura (gateway v1.2, atrás de
 * FG_V12_AGENTS no backend). Mesma origem por padrão (CSP connect-src 'self').
 */

export class CaptureApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface EvidenceV2Ack {
  status: "accepted" | "duplicate";
  event_id: string;
  received_at: string;
  incident_id: string | null;
  duplicate?: boolean;
  traces?: unknown[];
  note?: string | null;
}

export interface HeartbeatV2Sensor {
  sensor: "ACCEL" | "GYRO" | "BARO" | "CAMERA" | "POSE";
  available: boolean;
  sampling_effective_hz?: number | null;
}

export interface HeartbeatV2Body {
  schema_version: "2.0";
  session_id: string;
  device_id: string;
  device_kind: "PHONE_ANDROID" | "WEBCAM";
  body_position: string;
  sensors: HeartbeatV2Sensor[];
  clock_state: "SYNCED" | "UNSYNCED" | "UNKNOWN";
  sent_at: string;
  sequence: number;
  active: boolean;
  quality: { state: "VALID" | "DEGRADED" | "INVALID"; reasons: string[] };
}

export interface CoverageV2Entry {
  device_id: string;
  device_kind: string;
  sensor: string;
  body_position: string;
  state: string;
  age_s: number | null;
  rule_version: string;
}

export interface CoverageV2Response {
  evaluated_at: string;
  aggregate: string;
  coverage: CoverageV2Entry[];
  rule_version: string;
}

async function call<T>(base: string, path: string, token: string, init: RequestInit = {}): Promise<T> {
  const root = base.replace(/\/+$/, "");
  let res: Response;
  try {
    res = await fetch(`${root}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...(init.headers as Record<string, string> | undefined),
      },
    });
  } catch (e) {
    throw new CaptureApiError(0, `comunicação indisponível: ${String(e)}`);
  }
  if (!res.ok) {
    let detail = res.statusText;
    try {
      detail = JSON.stringify((await res.json()).detail ?? detail);
    } catch {
      /* corpo não-JSON */
    }
    throw new CaptureApiError(res.status, detail);
  }
  return (await res.json()) as T;
}

export interface MobilitySample {
  t_s: number;
  ax: number;
  ay: number;
  az: number;
}

export interface MobilityCapability {
  sensor: "ACCEL" | "GYRO" | "BARO";
  available: boolean;
  sampling_effective_hz?: number | null;
}

export interface MobilityRequest {
  session_id: string;
  device_id: string;
  device_kind: "PHONE_ANDROID" | "WEBCAM";
  body_position: string;
  input_mode: "LIVE" | "SYNTHETIC";
  source_id: string;
  provenance: { mode: "LIVE" | "SYNTHETIC"; ref: string; hardware_verified: boolean };
  capabilities: MobilityCapability[];
  clock_state: "UNSYNCED";
  samples: MobilitySample[];
  refs: string[];
  observed_at: string;
}

export interface MobilityEventAck {
  http_status: number;
  status: string;
  event_id: string;
  received_at?: string;
  incident_id?: string | null;
  duplicate?: boolean;
}

export interface MobilityAnalyzeResponse {
  rule_version: string;
  note: string;
  events: MobilityEventAck[];
}

export async function postEvidenceV2(
  base: string,
  token: string,
  envelope: Record<string, unknown>,
): Promise<EvidenceV2Ack> {
  return call<EvidenceV2Ack>(base, "/v1/v2/evidence", token, {
    method: "POST",
    body: JSON.stringify(envelope),
  });
}

export async function postHeartbeatV2(
  base: string,
  token: string,
  body: HeartbeatV2Body,
): Promise<{ accepted: boolean; received_at?: string }> {
  return call<{ accepted: boolean; received_at?: string }>(base, "/v1/v2/coverage/heartbeat", token, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function postMobilityAnalyze(
  base: string,
  token: string,
  body: MobilityRequest,
): Promise<MobilityAnalyzeResponse> {
  return call<MobilityAnalyzeResponse>(base, "/v1/v2/mobility/analyze", token, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function getCoverageV2(base: string, token: string): Promise<CoverageV2Response> {
  return call<CoverageV2Response>(base, "/v1/v2/coverage", token);
}
