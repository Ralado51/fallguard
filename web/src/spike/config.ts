/**
 * Assets do MediaPipe fixados e versionados (PRD §8, ADR-0001).
 * WASM deve casar com a versão do pacote npm @mediapipe/tasks-vision
 * (ver web/package.json). Ao atualizar o pacote, atualizar WASM_VERSION.
 */
export const WASM_VERSION = "1.4.0";

export const WASM_BASE_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${WASM_VERSION}/wasm`;

/** Modelo pose_landmarker_lite, float16, versão 1 (URL versionada do Google Storage). */
export const POSE_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

export const POSE_MODEL_VERSION = "pose_landmarker_lite/float16/1";

/** Landmarks nucleais para qualidade de tracking (tronco: ombros, quadril). */
export const CORE_LANDMARKS = [11, 12, 23, 24] as const;

/** Média de visibilidade abaixo disso = tracking degradado (RF05). */
export const DEGRADED_VISIBILITY_THRESHOLD = 0.5;
