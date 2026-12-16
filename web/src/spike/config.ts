/**
 * Assets do MediaPipe servidos pela PRÓPRIA origem (ADR-0003, docs/LIMITATIONS.md).
 * Copiados/baixados com hash fixado por scripts/fetch-mediapipe-assets.mjs
 * (roda em predev/prebuild). Nenhuma requisição a CDN em runtime; a CSP
 * `connect-src 'self'` bloqueia o resto (inclusive a telemetria do MediaPipe).
 */
export const WASM_VERSION = "1.4.0"; // = @mediapipe/tasks-vision fixado em package.json

export const WASM_BASE_URL = "/mediapipe/wasm";

export const POSE_MODEL_URL = "/mediapipe/pose_landmarker_lite.task";

export const POSE_MODEL_VERSION = "pose_landmarker_lite/float16/1";

/** Landmarks nucleais para qualidade de tracking (tronco: ombros, quadril). */
export const CORE_LANDMARKS = [11, 12, 23, 24] as const;

/** Média de visibilidade abaixo disso = tracking degradado (RF05). */
export const DEGRADED_VISIBILITY_THRESHOLD = 0.5;
