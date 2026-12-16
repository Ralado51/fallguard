/**
 * Gerador de poses sintéticas (33 landmarks no layout do BlazePose) para testes.
 * Coordenadas em PIXELS de um quadro 640x480, convertidas para normalizadas.
 * Não representam dados de pessoas reais.
 */
import type { Landmark } from "./quality";

export const FRAME = { width: 640, height: 480 };

export interface PoseSpec {
  /** Centro do quadril em pixels. */
  hipX?: number;
  hipY?: number;
  /** Comprimento do tronco (meio-ombro → meio-quadril) em pixels. */
  torso?: number;
  /** Rotação do corpo em graus (0 = em pé, 90 = deitado). */
  angleDeg?: number;
  /** Fator de largura dos ombros (1 = frontal, ~0.15 = perfil). */
  widthFactor?: number;
  visibility?: number;
  /** Sobrescreve visibilidade de índices específicos. */
  visOverride?: Record<number, number>;
}

export function makePose(spec: PoseSpec = {}): Landmark[] {
  const { hipX = 320, hipY = 260, torso = 110, angleDeg = 0, widthFactor = 1, visibility = 0.95, visOverride = {} } = spec;
  const sw = torso * 0.75 * widthFactor; // largura dos ombros
  const hw = torso * 0.5 * widthFactor; // largura do quadril
  // Pontos no referencial do corpo (y para cima = negativo), origem no meio do quadril.
  const local: Record<number, [number, number]> = {
    0: [0, -torso * 1.35], // nariz
    11: [-sw / 2, -torso], 12: [sw / 2, -torso],
    13: [-sw / 2 - 10, -torso * 0.55], 14: [sw / 2 + 10, -torso * 0.55],
    15: [-sw / 2 - 12, -torso * 0.1], 16: [sw / 2 + 12, -torso * 0.1],
    23: [-hw / 2, 0], 24: [hw / 2, 0],
    25: [-hw / 2, torso * 0.5], 26: [hw / 2, torso * 0.5],
    27: [-hw / 2, torso * 1.0], 28: [hw / 2, torso * 1.0],
  };
  const a = (angleDeg * Math.PI) / 180;
  const out: Landmark[] = [];
  for (let i = 0; i < 33; i++) {
    // Pontos de rosto/mãos/pés não modelados herdam o vizinho mais próximo.
    const base = local[i] ?? local[i <= 10 ? 0 : i <= 22 ? (i % 2 ? 15 : 16) : i % 2 ? 27 : 28];
    const [lx, ly] = base;
    const x = hipX + lx * Math.cos(a) - ly * Math.sin(a);
    const y = hipY + lx * Math.sin(a) + ly * Math.cos(a);
    out.push({ x: x / FRAME.width, y: y / FRAME.height, z: 0, visibility: visOverride[i] ?? visibility });
  }
  return out;
}
