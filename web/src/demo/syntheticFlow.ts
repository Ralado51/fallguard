/**
 * Fluxo SYNTHETIC de um clique para /demo (demo gravada / roteiro):
 * gera uma evidência visual e uma evidência IMU SINTÉTICAS (rotuladas como tal), envia
 * ambas ao backend real (mesma sessão/sujeito e mesma janela → fusão tardia) e devolve o
 * incidente criado. Não usa detecção real nem dados de pessoa: é demonstração explícita.
 */
import { postEvidence, type DemoSession } from "../api";
import { buildVisionEvidence } from "../pose/detector";
import { analyzeImuWindow, buildImuEvidence } from "../imu/imu";
import { parseImuCsvForDemo } from "./syntheticImu";

export interface SyntheticFlowResult {
  incidentId: string | null;
  visionStatus: string;
  imuStatus: string;
  inputMode: "SYNTHETIC";
}

export async function runSyntheticDemoFlow(
  session: DemoSession,
  onStep?: (step: "vision" | "fusion" | "care") => void,
): Promise<SyntheticFlowResult> {
  const observedAt = new Date().toISOString();
  onStep?.("vision");

  const vision = buildVisionEvidence(
    {
      kind: "POSSIBLE_POSTURE_TRANSITION",
      transitionStartT: 0,
      transitionEndT: 0.6,
      detectedAtT: 1.6,
      features: {
        trunk_orientation: "near_horizontal",
        tracking_state: "adequate",
        trunk_inclination_deg: 84.2,
        hip_drop_torso: 1.07,
        transition_s: 0.6,
        hold_s: 1.0,
      },
    },
    {
      sessionId: session.session_id,
      subjectRef: session.subject_ref,
      inputMode: "SYNTHETIC",
      sourceId: "synthetic-demo-flow",
      provenanceRef: "manifest:synthetic-demo-flow@sha256:demo-flow-v1",
      qualityRulesVersion: "quality-v1",
      mediaOffsetS: 0,
      sequence: 1,
      now: () => new Date(observedAt),
      newId: () => `evt-demo-vis-${crypto.randomUUID()}`,
    },
  );

  const imuWindow = analyzeImuWindow(parseImuCsvForDemo());
  const imu = buildImuEvidence(imuWindow, {
    eventId: `evt-demo-imu-${crypto.randomUUID()}`,
    sessionId: session.session_id,
    subjectRef: session.subject_ref,
    inputMode: "SYNTHETIC",
    sourceId: "synthetic-demo-flow",
    provenanceRef: "manifest:synthetic-demo-flow@sha256:demo-flow-v1",
    sequence: 1,
    observedAt,
  });

  const visionAck = await postEvidence(session, vision);
  onStep?.("fusion");
  const imuAck = await postEvidence(session, imu);
  onStep?.("care");
  return {
    incidentId: imuAck.incident_id ?? visionAck.incident_id,
    visionStatus: visionAck.status,
    imuStatus: imuAck.status,
    inputMode: "SYNTHETIC",
  };
}
