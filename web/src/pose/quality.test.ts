import { describe, expect, it } from "vitest";
import { assessPoseQuality } from "./quality";
import { FRAME, makePose } from "./testPoses";

describe("assessPoseQuality (RF05)", () => {
  it("pessoa de corpo inteiro, em pé, no quadro → ADEQUATE", () => {
    const r = assessPoseQuality(makePose(), FRAME);
    expect(r.reasons).toEqual([]);
    expect(r.state).toBe("ADEQUATE");
  });

  it("pessoa deitada (90°) continua ADEQUATE: regras invariantes à orientação", () => {
    const r = assessPoseQuality(makePose({ angleDeg: 90, hipY: 380 }), FRAME);
    expect(r.state).toBe("ADEQUATE");
  });

  it("pessoa de perfil (ombros estreitos) → ADEQUATE", () => {
    const r = assessPoseQuality(makePose({ widthFactor: 0.15 }), FRAME);
    expect(r.state).toBe("ADEQUATE");
  });

  it("sem landmarks → NO_PERSON (nunca 'normal')", () => {
    expect(assessPoseQuality([], FRAME).state).toBe("NO_PERSON");
    expect(assessPoseQuality(undefined, FRAME).state).toBe("NO_PERSON");
  });

  describe("só a mão na câmera → DEGRADED", () => {
    it("esqueleto alucinado enorme, com quadris abaixo do quadro", () => {
      const r = assessPoseQuality(makePose({ hipY: 700, torso: 400 }), FRAME);
      expect(r.state).toBe("DEGRADED");
      expect(r.reasons).toContain("core_out_of_frame:23");
    });

    it("ombros e quadris com baixa visibilidade", () => {
      const r = assessPoseQuality(
        makePose({ visOverride: { 11: 0.2, 12: 0.3, 23: 0.1, 24: 0.1 } }),
        FRAME,
      );
      expect(r.state).toBe("DEGRADED");
      expect(r.reasons).toEqual(expect.arrayContaining(["core_low_visibility:23", "core_low_visibility:24"]));
    });

    it("tudo no quadro e visível, mas tronco esmagado (ombros 3x o tronco)", () => {
      const r = assessPoseQuality(makePose({ torso: 40, widthFactor: 4 }), FRAME);
      expect(r.state).toBe("DEGRADED");
      expect(r.reasons).toContain("implausible_shoulder_width");
    });

    it("mão ocupando o quadro: só 2 pontos visíveis e o resto invisível", () => {
      const vis: Record<number, number> = {};
      for (let i = 0; i < 33; i++) vis[i] = i === 15 || i === 17 ? 0.9 : 0.05;
      const r = assessPoseQuality(makePose({ visOverride: vis }), FRAME);
      expect(r.state).toBe("DEGRADED");
    });
  });

  it("pessoa muito distante/pequena → DEGRADED body_too_small", () => {
    const r = assessPoseQuality(makePose({ torso: 20 }), FRAME);
    expect(r.state).toBe("DEGRADED");
    expect(r.reasons).toContain("body_too_small");
  });

  it("pessoa cortada na borda (quadril fora) → DEGRADED", () => {
    const r = assessPoseQuality(makePose({ hipY: 490 }), FRAME);
    expect(r.state).toBe("DEGRADED");
  });

  it("corrige o aspecto: proporção medida em pixels, não em coordenadas normalizadas", () => {
    // 90° num quadro 640x480: em pixels o tronco é horizontal e as proporções seguem plausíveis.
    const r = assessPoseQuality(makePose({ angleDeg: 90, hipY: 300 }), FRAME);
    expect(r.metrics.shoulderToTorso).toBeCloseTo(0.75, 2);
  });
});
