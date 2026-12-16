import { describe, expect, it } from "vitest";
import { buildVisionEvidence, DETECTOR_VERSION, VisualFallDetector, type Detection } from "./detector";
import { assessPoseQuality, QUALITY_RULES_VERSION, type QualityResult } from "./quality";
import { FRAME, makePose, type PoseSpec } from "./testPoses";

const FPS = 30;
type Seg = { dur: number; from: PoseSpec; to?: PoseSpec; degraded?: boolean };

const lerp = (a: number | undefined, b: number | undefined, k: number, dflt: number) =>
  (a ?? dflt) + ((b ?? a ?? dflt) - (a ?? dflt)) * k;

/** Roda uma sequência sintética de segmentos pelo detector e devolve as detecções. */
function run(segs: Seg[], det = new VisualFallDetector()): Detection[] {
  const out: Detection[] = [];
  let t = 0;
  for (const s of segs) {
    const n = Math.round(s.dur * FPS);
    for (let i = 0; i < n; i++) {
      const k = n > 1 ? i / (n - 1) : 1;
      const spec: PoseSpec = {
        hipX: lerp(s.from.hipX, s.to?.hipX, k, 320),
        hipY: lerp(s.from.hipY, s.to?.hipY, k, 260),
        angleDeg: lerp(s.from.angleDeg, s.to?.angleDeg, k, 0),
        torso: lerp(s.from.torso, s.to?.torso, k, 110),
      };
      const lm = makePose(spec);
      const quality: QualityResult = s.degraded
        ? { state: "DEGRADED", reasons: ["test"], metrics: {} as QualityResult["metrics"] }
        : assessPoseQuality(lm, FRAME);
      const d = det.push({ t, landmarks: lm, quality, frame: FRAME });
      if (d) out.push(d);
      t += 1 / FPS;
    }
  }
  return out;
}

const STAND: PoseSpec = { hipY: 260, angleDeg: 0 };
const LYING: PoseSpec = { hipY: 380, angleDeg: 85 };

describe("VisualFallDetector (vision-rules-v1)", () => {
  it("fixture sanity: em pé e deitado são ADEQUATE", () => {
    expect(assessPoseQuality(makePose(STAND), FRAME).state).toBe("ADEQUATE");
    expect(assessPoseQuality(makePose(LYING), FRAME).state).toBe("ADEQUATE");
  });

  it("em pé parado → nenhuma evidência", () => {
    expect(run([{ dur: 5, from: STAND }])).toEqual([]);
  });

  it("queda rápida + permanência deitado → exatamente 1 evidência", () => {
    const d = run([
      { dur: 2, from: STAND },
      { dur: 0.6, from: STAND, to: LYING },
      { dur: 2, from: LYING },
    ]);
    expect(d).toHaveLength(1);
    expect(d[0].features.trunk_orientation).toBe("near_horizontal");
    expect(d[0].features.hip_drop_torso).toBeGreaterThanOrEqual(0.5);
    expect(d[0].features.transition_s).toBeLessThanOrEqual(1.5);
    expect(d[0].features.hold_s).toBeGreaterThanOrEqual(1.0);
  });

  it("deitar devagar (transição de 4 s) → nenhuma evidência", () => {
    expect(run([{ dur: 1, from: STAND }, { dur: 4, from: STAND, to: LYING }, { dur: 3, from: LYING }])).toEqual([]);
  });

  it("queda mas levanta antes de 1 s → nenhuma evidência", () => {
    expect(
      run([
        { dur: 1, from: STAND },
        { dur: 0.6, from: STAND, to: LYING },
        { dur: 0.5, from: LYING },
        { dur: 0.6, from: LYING, to: STAND },
        { dur: 2, from: STAND },
      ]),
    ).toEqual([]);
  });

  it("sentar rápido (quadril desce, tronco ereto) → nenhuma evidência", () => {
    expect(run([{ dur: 1, from: STAND }, { dur: 0.5, from: STAND, to: { hipY: 330, angleDeg: 10 } }, { dur: 3, from: { hipY: 330, angleDeg: 10 } }])).toEqual([]);
  });

  it("inclinar o tronco sem descer o quadril → nenhuma evidência", () => {
    const BENT: PoseSpec = { hipY: 260, angleDeg: 80 };
    expect(run([{ dur: 1, from: STAND }, { dur: 0.5, from: STAND, to: BENT }, { dur: 2, from: BENT }])).toEqual([]);
  });

  it("tracking degradado depois da transição → nenhuma evidência (dado insuficiente)", () => {
    expect(
      run([
        { dur: 1, from: STAND },
        { dur: 0.6, from: STAND, to: LYING },
        { dur: 2, from: LYING, degraded: true },
      ]),
    ).toEqual([]);
  });

  it("deitado por muito tempo → sem duplicata; levantar e cair de novo → 2ª evidência", () => {
    const fall: Seg[] = [{ dur: 1, from: STAND }, { dur: 0.6, from: STAND, to: LYING }];
    const d = run([
      ...fall,
      { dur: 10, from: LYING },
      { dur: 1, from: LYING, to: STAND },
      ...fall,
      { dur: 2, from: LYING },
    ]);
    expect(d).toHaveLength(2);
  });
});

describe("buildVisionEvidence (contrato PRD §8.3)", () => {
  it("gera todos os campos obrigatórios, sem received_at do cliente", () => {
    const [d] = run([{ dur: 1, from: STAND }, { dur: 0.6, from: STAND, to: LYING }, { dur: 2, from: LYING }]);
    const ev = buildVisionEvidence(d, {
      sessionId: "session-demo-01",
      subjectRef: "subject-demo-01",
      inputMode: "REPLAY",
      sourceId: "synthetic-walk-fall",
      provenanceRef: "manifest-demo-001",
      qualityRulesVersion: QUALITY_RULES_VERSION,
      mediaOffsetS: 2.6,
      sequence: 1,
      now: () => new Date("2026-12-16T12:00:00Z"),
      newId: () => "0001",
    });
    expect(ev).toMatchObject({
      schema_version: "1.0",
      event_id: "evt-0001",
      session_id: "session-demo-01",
      subject_ref: "subject-demo-01",
      source: "VISION",
      input_mode: "REPLAY",
      source_id: "synthetic-walk-fall",
      observed_at: "2026-12-16T12:00:00.000Z",
      sequence: 1,
      quality: { state: "VALID", reasons: [] },
      kind: "POSSIBLE_POSTURE_TRANSITION",
      detector_version: DETECTOR_VERSION,
      provenance_ref: "manifest-demo-001",
    });
    expect(ev.features.media_offset_s).toBe(2.6);
    expect(ev).not.toHaveProperty("received_at");
    // Nenhum dado bruto de imagem/landmarks na evidência (ADR-0003).
    expect(JSON.stringify(ev)).not.toMatch(/landmarks|image|frame/i);
  });
});

describe("contrato cliente ↔ backend", () => {
  it("evidência do detector = contracts/vision-evidence.v1.json (o pytest a envia ao backend)", async () => {
    const [d] = run([{ dur: 1, from: STAND }, { dur: 0.6, from: STAND, to: LYING }, { dur: 2, from: LYING }]);
    const ev = buildVisionEvidence(d, {
      sessionId: "SESSION_ID",
      subjectRef: "SUBJECT_REF",
      inputMode: "SYNTHETIC",
      sourceId: "synthetic-walk-fall-v1",
      provenanceRef: "manifest:synthetic-walk-fall-v1@sha256:0123456789ab",
      qualityRulesVersion: QUALITY_RULES_VERSION,
      mediaOffsetS: Math.round(d.detectedAtT * 100) / 100,
      sequence: 1,
      now: () => new Date("2026-12-16T12:00:00Z"),
      newId: () => "contract-0001",
    });
    await expect(JSON.stringify(ev, null, 2) + "\n").toMatchFileSnapshot("../../../contracts/vision-evidence.v1.json");
  });
});
