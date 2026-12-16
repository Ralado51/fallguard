/**
 * Qualidade de tracking da pose (RF05).
 *
 * "ADEQUATE" só vale se TODAS as condições abaixo forem atendidas. Qualquer
 * falha => "DEGRADED", com motivos. Nenhuma falha vira sinal de normalidade.
 *   1. Ombros (11,12) e quadris (23,24) presentes com visibilidade mínima.
 *   2. Esses quatro pontos dentro do quadro.
 *   3. Proporções plausíveis do tronco (medidas em pixels, invariantes à
 *      orientação, então uma pessoa deitada continua válida).
 *   4. Corpo ocupa uma fração mínima da imagem.
 *
 * Caso-alvo: só a mão na frente da câmera deve dar DEGRADED. O MediaPipe
 * costuma "alucinar" um esqueleto nesse caso, com ombros/quadris fora do
 * quadro, com baixa visibilidade ou com proporções absurdas.
 *
 * Limiares são de ENGENHARIA (não clínicos), ajustáveis e ainda não
 * validados com vídeo humano real (docs/LIMITATIONS.md).
 */

export interface Landmark {
  x: number; // normalizado 0..1 (pode sair do intervalo)
  y: number;
  z?: number;
  visibility?: number;
}

export type QualityState = "ADEQUATE" | "DEGRADED" | "NO_PERSON";

export interface QualityResult {
  state: QualityState;
  reasons: string[];
  metrics: {
    coreVisibilityMin: number | null;
    torsoFractionOfDiagonal: number | null;
    shoulderToTorso: number | null;
    hipToTorso: number | null;
    bodyAreaFraction: number | null;
  };
}

export const QUALITY_RULES_VERSION = "quality-v1";

export const QUALITY_DEFAULTS = {
  minCoreVisibility: 0.5,
  /** Tolerância da borda do quadro, em fração (0 = estritamente dentro de [0,1]). */
  frameMargin: 0,
  /** Largura dos ombros ≤ 1,5× o comprimento do tronco (sem limite inferior: perfil estreita os ombros). */
  maxShoulderToTorso: 1.5,
  maxHipToTorso: 1.2,
  /** Tronco ≥ 5% da diagonal da imagem. */
  minTorsoFractionOfDiagonal: 0.05,
  /** Caixa dos landmarks visíveis ≥ 2% da área da imagem. */
  minBodyAreaFraction: 0.02,
  /** Visibilidade mínima para um landmark contar na caixa do corpo. */
  bodyLandmarkVisibility: 0.5,
};

export type QualityOptions = typeof QUALITY_DEFAULTS;

const L_SHOULDER = 11, R_SHOULDER = 12, L_HIP = 23, R_HIP = 24;
const CORE = [L_SHOULDER, R_SHOULDER, L_HIP, R_HIP] as const;

export function assessPoseQuality(
  landmarks: Landmark[] | undefined | null,
  frame: { width: number; height: number },
  opts: Partial<QualityOptions> = {},
): QualityResult {
  const o = { ...QUALITY_DEFAULTS, ...opts };
  const empty: QualityResult["metrics"] = {
    coreVisibilityMin: null,
    torsoFractionOfDiagonal: null,
    shoulderToTorso: null,
    hipToTorso: null,
    bodyAreaFraction: null,
  };
  if (!landmarks || landmarks.length === 0) {
    return { state: "NO_PERSON", reasons: ["no_landmarks"], metrics: empty };
  }
  const reasons: string[] = [];

  // 1. presença/visibilidade
  const coreVis = CORE.map((i) => landmarks[i]?.visibility ?? 0);
  const coreVisibilityMin = Math.min(...coreVis);
  CORE.forEach((i, k) => {
    if (!landmarks[i]) reasons.push(`core_missing:${i}`);
    else if (coreVis[k] < o.minCoreVisibility) reasons.push(`core_low_visibility:${i}`);
  });

  // 2. dentro do quadro
  for (const i of CORE) {
    const p = landmarks[i];
    if (!p) continue;
    const m = o.frameMargin;
    if (p.x < m || p.x > 1 - m || p.y < m || p.y > 1 - m) reasons.push(`core_out_of_frame:${i}`);
  }

  // 3. proporções em pixels (corrige o aspecto: x e y normalizados têm escalas diferentes)
  const px = (p: Landmark) => ({ x: p.x * frame.width, y: p.y * frame.height });
  const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
  const ls = landmarks[L_SHOULDER], rs = landmarks[R_SHOULDER], lh = landmarks[L_HIP], rh = landmarks[R_HIP];
  let shoulderToTorso: number | null = null;
  let hipToTorso: number | null = null;
  let torsoFractionOfDiagonal: number | null = null;
  if (ls && rs && lh && rh) {
    const [pls, prs, plh, prh] = [ls, rs, lh, rh].map(px);
    const midS = { x: (pls.x + prs.x) / 2, y: (pls.y + prs.y) / 2 };
    const midH = { x: (plh.x + prh.x) / 2, y: (plh.y + prh.y) / 2 };
    const torso = dist(midS, midH);
    const diag = Math.hypot(frame.width, frame.height);
    torsoFractionOfDiagonal = torso / diag;
    if (torso <= 1e-6) {
      reasons.push("torso_degenerate");
    } else {
      shoulderToTorso = dist(pls, prs) / torso;
      hipToTorso = dist(plh, prh) / torso;
      if (shoulderToTorso > o.maxShoulderToTorso) reasons.push("implausible_shoulder_width");
      if (hipToTorso > o.maxHipToTorso) reasons.push("implausible_hip_width");
    }
    // 4a. tamanho mínimo do tronco
    if (torsoFractionOfDiagonal < o.minTorsoFractionOfDiagonal) reasons.push("body_too_small");
  }

  // 4b. fração da imagem ocupada pelos landmarks visíveis (recortados ao quadro)
  const vis = landmarks.filter((p) => (p.visibility ?? 0) >= o.bodyLandmarkVisibility);
  let bodyAreaFraction: number | null = null;
  if (vis.length >= 2) {
    const clamp = (v: number) => Math.min(1, Math.max(0, v));
    const xs = vis.map((p) => clamp(p.x)), ys = vis.map((p) => clamp(p.y));
    bodyAreaFraction = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
  } else {
    bodyAreaFraction = 0;
  }
  if (bodyAreaFraction < o.minBodyAreaFraction) reasons.push("body_area_too_small");

  return {
    state: reasons.length === 0 ? "ADEQUATE" : "DEGRADED",
    reasons: [...new Set(reasons)],
    metrics: { coreVisibilityMin, torsoFractionOfDiagonal, shoulderToTorso, hipToTorso, bodyAreaFraction },
  };
}
