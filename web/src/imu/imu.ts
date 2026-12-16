/**
 * Replay IMU (RF06, RF07, RF08) — regras determinísticas `imu-rules-v1`.
 *
 * - Normaliza unidade e timestamp: acelerômetro em m/s², giroscópio em rad/s, tempo em
 *   segundos relativos ao início do registro (PRD §8.3: replay associa por tempo relativo).
 * - Gaps ou unidade desconhecida → janela marcada INVALID com motivo (RF07); nunca vira
 *   "normal".
 * - Features versionadas: magnitude de pico, energia, velocidade angular de pico, recuperação,
 *   taxa efetiva de amostragem e duração da janela.
 * - Limiares são de ENGENHARIA para demo (não clínicos, não transferidos de cintura para pulso
 *   sem calibração — PRD §8.1). Espelhados no backend em `backend/app/validation.py`.
 *
 * A entrada é rotulada SYNTHETIC/REPLAY pelo manifesto (mesmo fluxo do vídeo).
 */

export const IMU_RULES_VERSION = "imu-rules-v1";
export const IMU_THRESHOLDS = {
  magnitude_min_ms2: 25.0,
  angular_velocity_min_rad_s: 3.0,
  max_gap_s: 0.5,
  min_window_s: 0.5,
} as const;

export type ImuInputMode = "LIVE" | "REPLAY" | "SYNTHETIC";

export interface ImuSample {
  /** Tempo relativo ao início do registro, em segundos. */
  t_s: number;
  /** Acelerômetro normalizado em m/s². */
  ax: number;
  ay: number;
  az: number;
  /** Giroscópio normalizado em rad/s. */
  gx: number;
  gy: number;
  gz: number;
}

export interface ImuParseResult {
  samples: ImuSample[];
  inputMode: ImuInputMode | null;
  accelUnit: string;
  gyroUnit: string;
  errors: string[];
}

const G = 9.80665;
const DEG = Math.PI / 180;

function normUnit(u: string): string {
  return u.trim().toLowerCase().replace(/\s+/g, "");
}

/** Converte aceleração para m/s². Retorna null se a unidade for desconhecida. */
export function toMs2(value: number, unit: string): number | null {
  switch (normUnit(unit)) {
    case "m/s2":
    case "m/s²":
    case "ms-2":
      return value;
    case "g":
      return value * G;
    default:
      return null;
  }
}

/** Converte velocidade angular para rad/s. Retorna null se a unidade for desconhecida. */
export function toRadS(value: number, unit: string): number | null {
  switch (normUnit(unit)) {
    case "rad/s":
    case "rads-1":
      return value;
    case "dps":
    case "deg/s":
    case "°/s":
      return value * DEG;
    default:
      return null;
  }
}

/**
 * Parser do CSV de replay IMU. Metadados em comentários `# chave: valor`
 * (`accel_unit`, `gyro_unit`, `input_mode`); cabeçalho `t_s,ax,ay,az,gx,gy,gz`.
 * Unidades ausentes/desconhecidas são reportadas em `errors` (RF07).
 */
export function parseImuCsv(text: string): ImuParseResult {
  let accelUnit = "";
  let gyroUnit = "";
  let inputMode: ImuInputMode | null = null;
  const errors: string[] = [];
  const samples: ImuSample[] = [];
  let header: string[] | null = null;

  for (const rawLine of text.replace(/\r\n/g, "\n").split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith("#")) {
      const m = line.slice(1).match(/^\s*([A-Za-z_]+)\s*:\s*(.+?)\s*$/);
      if (m) {
        const key = m[1].toLowerCase();
        if (key === "accel_unit") accelUnit = m[2];
        else if (key === "gyro_unit") gyroUnit = m[2];
        else if (key === "input_mode") {
          const v = m[2].toUpperCase();
          if (v === "LIVE" || v === "REPLAY" || v === "SYNTHETIC") inputMode = v;
        }
      }
      continue;
    }
    const cells = line.split(",").map((c) => c.trim());
    if (!header) {
      header = cells.map((c) => c.toLowerCase());
      continue;
    }
    if (cells.length !== header.length) {
      errors.push("malformed_row");
      continue;
    }
    const row: Record<string, string> = {};
    header.forEach((h, i) => (row[h] = cells[i]));
    const nums = ["t_s", "ax", "ay", "az", "gx", "gy", "gz"].map((k) => Number(row[k]));
    if (nums.some((n) => !Number.isFinite(n))) {
      errors.push("non_numeric_value");
      continue;
    }
    const [t_s, ax, ay, az, gx, gy, gz] = nums;
    samples.push({ t_s, ax, ay, az, gx, gy, gz });
  }

  if (!header) errors.push("missing_header");
  if (samples.length === 0) errors.push("no_samples");
  return { samples, inputMode, accelUnit, gyroUnit, errors };
}

export interface ImuWindowAnalysis {
  /** Qualidade da janela: INVALID quando há gap, unidade desconhecida ou dado insuficiente. */
  state: "VALID" | "INVALID";
  reasons: string[];
  sampling_rate_hz: number | null;
  window_s: number | null;
  magnitude_peak_ms2: number | null;
  angular_velocity_peak_rad_s: number | null;
  energy: number | null;
  recovery_s: number | null;
  impact_detected: boolean;
  /** Segundos relativos ao início do registro em que a janela começa. */
  media_offset_s: number;
}

/**
 * Analisa uma janela de amostras (RF06) e marca INVALID quando há gap/estado ruim (RF07).
 * Função pura: mesma entrada → mesma saída.
 */
export function analyzeImuWindow(parsed: ImuParseResult): ImuWindowAnalysis {
  const reasons: string[] = [...parsed.errors];
  const samples = [...parsed.samples].sort((a, b) => a.t_s - b.t_s);
  const base: ImuWindowAnalysis = {
    state: "INVALID",
    reasons,
    sampling_rate_hz: null,
    window_s: null,
    magnitude_peak_ms2: null,
    angular_velocity_peak_rad_s: null,
    energy: null,
    recovery_s: null,
    impact_detected: false,
    media_offset_s: samples.length ? samples[0].t_s : 0,
  };

  if (parsed.errors.includes("unknown_accel_unit") || parsed.errors.includes("unknown_gyro_unit")) {
    return base;
  }
  const accelOk = parsed.samples.length === 0 || toMs2(1, parsed.accelUnit) !== null;
  const gyroOk = parsed.samples.length === 0 || toRadS(1, parsed.gyroUnit) !== null;
  if (!accelOk) reasons.push("unknown_accel_unit");
  if (!gyroOk) reasons.push("unknown_gyro_unit");
  if (!accelOk || !gyroOk) return { ...base, reasons };

  if (samples.length < 2) {
    reasons.push("insufficient_samples");
    return { ...base, reasons };
  }

  const normalized: ImuSample[] = [];
  for (const s of samples) {
    const ax = toMs2(s.ax, parsed.accelUnit);
    const ay = toMs2(s.ay, parsed.accelUnit);
    const az = toMs2(s.az, parsed.accelUnit);
    const gx = toRadS(s.gx, parsed.gyroUnit);
    const gy = toRadS(s.gy, parsed.gyroUnit);
    const gz = toRadS(s.gz, parsed.gyroUnit);
    if (ax === null || ay === null || az === null || gx === null || gy === null || gz === null) {
      reasons.push("unknown_unit");
      return { ...base, reasons };
    }
    normalized.push({ t_s: s.t_s, ax, ay, az, gx, gy, gz });
  }

  const dt: number[] = [];
  for (let i = 1; i < normalized.length; i++) dt.push(normalized[i].t_s - normalized[i - 1].t_s);
  if (dt.some((d) => d <= 0)) {
    reasons.push("non_monotonic_timestamps");
    return { ...base, reasons };
  }
  const sortedDt = [...dt].sort((a, b) => a - b);
  const medianDt = sortedDt[Math.floor(sortedDt.length / 2)];
  const maxGap = Math.max(...dt);
  if (maxGap > Math.max(IMU_THRESHOLDS.max_gap_s, medianDt * 5)) {
    reasons.push(`gap_exceeds_max:${maxGap.toFixed(3)}s`);
  }
  if (reasons.length > 0) return { ...base, reasons };

  const duration = normalized[normalized.length - 1].t_s - normalized[0].t_s;
  if (duration < IMU_THRESHOLDS.min_window_s) {
    reasons.push("window_too_short");
    return { ...base, reasons };
  }
  const sampling_rate_hz = (normalized.length - 1) / duration;

  let magnitudePeak = 0;
  let angularPeak = 0;
  let peakIndex = 0;
  let energy = 0;
  for (let i = 0; i < normalized.length; i++) {
    const s = normalized[i];
    const mag = Math.hypot(s.ax, s.ay, s.az);
    const ang = Math.hypot(s.gx, s.gy, s.gz);
    if (mag > magnitudePeak) {
      magnitudePeak = mag;
      peakIndex = i;
    }
    if (ang > angularPeak) angularPeak = ang;
    if (i > 0) {
      const prev = normalized[i - 1];
      const magPrev = Math.hypot(prev.ax, prev.ay, prev.az);
      const avg = (mag * mag + magPrev * magPrev) / 2;
      energy += avg * (s.t_s - prev.t_s);
    }
  }
  // Recuperação: tempo após o pico até a magnitude voltar para perto de 1 g (< 2 g).
  let recovery_s: number | null = null;
  for (let i = peakIndex; i < normalized.length; i++) {
    const s = normalized[i];
    if (Math.hypot(s.ax, s.ay, s.az) < 2 * G) {
      recovery_s = Math.max(0, s.t_s - normalized[peakIndex].t_s);
      break;
    }
  }

  const impact =
    magnitudePeak >= IMU_THRESHOLDS.magnitude_min_ms2 &&
    angularPeak >= IMU_THRESHOLDS.angular_velocity_min_rad_s;

  return {
    state: "VALID",
    reasons: [],
    sampling_rate_hz: Math.round(sampling_rate_hz * 100) / 100,
    window_s: Math.round(duration * 100) / 100,
    magnitude_peak_ms2: Math.round(magnitudePeak * 100) / 100,
    angular_velocity_peak_rad_s: Math.round(angularPeak * 100) / 100,
    energy: Math.round(energy * 100) / 100,
    recovery_s: recovery_s === null ? null : Math.round(recovery_s * 100) / 100,
    impact_detected: impact,
    media_offset_s: Math.round(normalized[0].t_s * 100) / 100,
  };
}

export interface ImuEvidence {
  schema_version: "1.0";
  event_id: string;
  session_id: string;
  subject_ref: string;
  source: "IMU";
  input_mode: ImuInputMode;
  source_id: string;
  observed_at: string;
  sequence: number;
  quality: { state: "VALID" | "INVALID"; reasons: string[] };
  kind: "POSSIBLE_IMPACT_TRANSITION" | "NO_IMPACT_OBSERVED";
  features: Record<string, string | number | boolean | null>;
  detector_version: string;
  provenance_ref: string;
}

/** Constrói a evidência v1 da janela IMU (só features; nenhuma amostra bruta sai do cliente). */
export function buildImuEvidence(
  analysis: ImuWindowAnalysis,
  meta: {
    eventId: string;
    sessionId: string;
    subjectRef: string;
    inputMode: ImuInputMode;
    sourceId: string;
    provenanceRef: string;
    sequence: number;
    observedAt: string;
    live?: boolean;
  },
): ImuEvidence {
  const features: Record<string, string | number | boolean | null> = {
    unit_normalization: "SI",
    sampling_rate_hz: analysis.sampling_rate_hz ?? 0,
    window_s: analysis.window_s ?? 0,
    magnitude_peak_ms2: analysis.magnitude_peak_ms2 ?? 0,
    angular_velocity_peak_rad_s: analysis.angular_velocity_peak_rad_s ?? 0,
    energy: analysis.energy ?? 0,
    recovery_s: analysis.recovery_s ?? -1,
  };
  if (!meta.live) features.media_offset_s = analysis.media_offset_s;
  if (analysis.state === "INVALID") {
    return {
      schema_version: "1.0",
      event_id: meta.eventId,
      session_id: meta.sessionId,
      subject_ref: meta.subjectRef,
      source: "IMU",
      input_mode: meta.inputMode,
      source_id: meta.sourceId,
      observed_at: meta.observedAt,
      sequence: meta.sequence,
      quality: { state: "INVALID", reasons: analysis.reasons.slice(0, 16) },
      kind: "NO_IMPACT_OBSERVED",
      features,
      detector_version: IMU_RULES_VERSION,
      provenance_ref: meta.provenanceRef,
    };
  }
  return {
    schema_version: "1.0",
    event_id: meta.eventId,
    session_id: meta.sessionId,
    subject_ref: meta.subjectRef,
    source: "IMU",
    input_mode: meta.inputMode,
    source_id: meta.sourceId,
    observed_at: meta.observedAt,
    sequence: meta.sequence,
    quality: { state: "VALID", reasons: [] },
    kind: analysis.impact_detected ? "POSSIBLE_IMPACT_TRANSITION" : "NO_IMPACT_OBSERVED",
    features,
    detector_version: IMU_RULES_VERSION,
    provenance_ref: meta.provenanceRef,
  };
}
