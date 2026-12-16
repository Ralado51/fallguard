/**
 * Detector visual por regras (PRD §8.1) → evidência no contrato v1 (PRD §8.3).
 *
 * Dispara POSSIBLE_POSTURE_TRANSITION quando, só com frames ADEQUATE (RF05):
 *   1. o tronco sai de "em pé" (inclinação ≤ uprightMaxDeg) para "quase
 *      horizontal" (≥ horizontalMinDeg) em ≤ maxTransitionS;
 *   2. o quadril desce ≥ minHipDropTorso comprimentos de tronco nesse intervalo;
 *   3. a postura quase horizontal se mantém por ≥ minHoldS.
 * Uma lacuna de tracking adequado > maxGapS cancela a candidata: dados
 * insuficientes não viram evento nem "normalidade". Depois de disparar, só
 * se rearma quando a pessoa é vista em pé de novo (sem evidência duplicada).
 *
 * É evidência CANDIDATA, não diagnóstico. Limiares de engenharia, não
 * clínicos e ainda não validados com vídeo humano (docs/LIMITATIONS.md).
 * Câmera monocular: "chão" não é inferido com certeza.
 */
import type { Landmark, QualityResult } from "./quality";

export const DETECTOR_VERSION = "vision-rules-v1";

export const DETECTOR_DEFAULTS = {
  uprightMaxDeg: 30,
  horizontalMinDeg: 60,
  minHipDropTorso: 0.5,
  maxTransitionS: 1.5,
  minHoldS: 1.0,
  maxGapS: 0.5,
};
export type DetectorConfig = typeof DETECTOR_DEFAULTS;

export interface DetectorFrame {
  /** Tempo do frame em segundos (tempo de mídia no replay; relógio monotônico ao vivo). */
  t: number;
  landmarks: Landmark[] | undefined;
  quality: QualityResult;
  frame: { width: number; height: number };
}

export interface Detection {
  kind: "POSSIBLE_POSTURE_TRANSITION";
  /** Início da transição (último frame em pé) e momento do disparo. */
  transitionStartT: number;
  transitionEndT: number;
  detectedAtT: number;
  features: {
    trunk_orientation: "near_horizontal";
    tracking_state: "adequate";
    trunk_inclination_deg: number;
    hip_drop_torso: number;
    transition_s: number;
    hold_s: number;
  };
}

interface Sample {
  t: number;
  inclinationDeg: number;
  hipY: number; // pixels, y para baixo
  torso: number; // pixels
}

/** Inclinação do tronco em graus em relação à vertical (0 = em pé), medida em pixels. */
export function trunkSample(lm: Landmark[], frame: { width: number; height: number }, t: number): Sample {
  const P = (i: number) => ({ x: lm[i].x * frame.width, y: lm[i].y * frame.height });
  const ls = P(11), rs = P(12), lh = P(23), rh = P(24);
  const midS = { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 };
  const midH = { x: (lh.x + rh.x) / 2, y: (lh.y + rh.y) / 2 };
  const dx = midS.x - midH.x, dy = midS.y - midH.y;
  const torso = Math.hypot(dx, dy);
  // Vetor quadril→ombro vs. "para cima" (0,-1).
  const cos = torso > 0 ? -dy / torso : 1;
  const inclinationDeg = (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
  return { t, inclinationDeg, hipY: midH.y, torso };
}

type State =
  | { name: "IDLE" }
  | { name: "HOLDING"; start: Sample; end: Sample; hipDrop: number; maxIncl: number }
  | { name: "FIRED" };

export class VisualFallDetector {
  private cfg: DetectorConfig;
  private history: Sample[] = [];
  private state: State = { name: "IDLE" };
  private lastAdequateT: number | null = null;

  constructor(cfg: Partial<DetectorConfig> = {}) {
    this.cfg = { ...DETECTOR_DEFAULTS, ...cfg };
  }

  reset() {
    this.history = [];
    this.state = { name: "IDLE" };
    this.lastAdequateT = null;
  }

  /** Processa um frame; retorna uma Detection no máximo uma vez por evento. */
  push(f: DetectorFrame): Detection | null {
    const c = this.cfg;
    if (f.quality.state !== "ADEQUATE" || !f.landmarks) {
      // Frame não adequado não conta como evidência; lacuna longa cancela a candidata.
      if (this.lastAdequateT !== null && f.t - this.lastAdequateT > c.maxGapS) {
        if (this.state.name === "HOLDING") this.state = { name: "IDLE" };
        this.history = [];
      }
      return null;
    }
    if (this.lastAdequateT !== null && f.t - this.lastAdequateT > c.maxGapS) {
      if (this.state.name === "HOLDING") this.state = { name: "IDLE" };
      this.history = [];
    }
    this.lastAdequateT = f.t;

    const s = trunkSample(f.landmarks, f.frame, f.t);
    this.history.push(s);
    // Mantém só o necessário para olhar para trás uma transição.
    const horizon = c.maxTransitionS + c.maxGapS;
    while (this.history.length && s.t - this.history[0].t > horizon) this.history.shift();

    switch (this.state.name) {
      case "FIRED":
        if (s.inclinationDeg <= c.uprightMaxDeg) this.state = { name: "IDLE" };
        return null;

      case "HOLDING": {
        const st = this.state;
        if (s.inclinationDeg < c.horizontalMinDeg) {
          this.state = { name: "IDLE" };
          return null;
        }
        st.maxIncl = Math.max(st.maxIncl, s.inclinationDeg);
        const hold = s.t - st.end.t;
        if (hold >= c.minHoldS) {
          this.state = { name: "FIRED" };
          return {
            kind: "POSSIBLE_POSTURE_TRANSITION",
            transitionStartT: st.start.t,
            transitionEndT: st.end.t,
            detectedAtT: s.t,
            features: {
              trunk_orientation: "near_horizontal",
              tracking_state: "adequate",
              trunk_inclination_deg: round(st.maxIncl, 1),
              hip_drop_torso: round(st.hipDrop, 2),
              transition_s: round(st.end.t - st.start.t, 2),
              hold_s: round(hold, 2),
            },
          };
        }
        return null;
      }

      case "IDLE": {
        if (s.inclinationDeg < c.horizontalMinDeg) return null;
        // Procura o último frame em pé dentro da janela de transição.
        for (let i = this.history.length - 2; i >= 0; i--) {
          const u = this.history[i];
          if (s.t - u.t > c.maxTransitionS) break;
          if (u.inclinationDeg <= c.uprightMaxDeg) {
            const hipDrop = (s.hipY - u.hipY) / u.torso;
            if (hipDrop >= c.minHipDropTorso) {
              this.state = { name: "HOLDING", start: u, end: s, hipDrop, maxIncl: s.inclinationDeg };
            }
            break;
          }
        }
        return null;
      }
    }
  }
}

const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;

// ---------------------------------------------------------------------------
// Contrato de evidências v1 (PRD §8.3)

export type InputMode = "LIVE" | "REPLAY" | "SYNTHETIC";

export interface EvidenceV1 {
  schema_version: "1.0";
  event_id: string;
  session_id: string;
  subject_ref: string;
  source: "VISION";
  input_mode: InputMode;
  source_id: string;
  observed_at: string;
  sequence: number;
  quality: { state: "VALID"; reasons: string[] };
  kind: "POSSIBLE_POSTURE_TRANSITION";
  features: Detection["features"] & { media_offset_s: number | null; quality_rules: string };
  detector_version: string;
  provenance_ref: string;
}

export interface EvidenceContext {
  sessionId: string;
  subjectRef: string;
  inputMode: InputMode;
  sourceId: string;
  provenanceRef: string;
  qualityRulesVersion: string;
  /** Para replay: tempo de mídia é a referência de associação (PRD §8.3). */
  mediaOffsetS: number | null;
  sequence: number;
  now?: () => Date;
  newId?: () => string;
}

/**
 * Monta a evidência. `received_at` NÃO é preenchido no cliente: o servidor o
 * registra. `observed_at` = relógio local no disparo; para replay a associação
 * usa `features.media_offset_s`, não o horário de upload.
 */
export function buildVisionEvidence(d: Detection, ctx: EvidenceContext): EvidenceV1 {
  const now = ctx.now ?? (() => new Date());
  const newId = ctx.newId ?? (() => crypto.randomUUID());
  return {
    schema_version: "1.0",
    event_id: `evt-${newId()}`,
    session_id: ctx.sessionId,
    subject_ref: ctx.subjectRef,
    source: "VISION",
    input_mode: ctx.inputMode,
    source_id: ctx.sourceId,
    observed_at: now().toISOString(),
    sequence: ctx.sequence,
    quality: { state: "VALID", reasons: [] },
    kind: d.kind,
    features: { ...d.features, media_offset_s: ctx.mediaOffsetS, quality_rules: ctx.qualityRulesVersion },
    detector_version: DETECTOR_VERSION,
    provenance_ref: ctx.provenanceRef,
  };
}
