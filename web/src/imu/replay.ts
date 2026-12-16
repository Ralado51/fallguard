/**
 * Replay IMU local (RF06, RF07, RF02): identifica o arquivo pelo manifesto (hash SHA-256),
 * nunca por escolha manual, e gera a evidência versionada `imu-rules-v1` (só features).
 */
import { identify, loadManifest, sha256Hex, type SampleEntry, type SourceIdentity } from "../samples";
import { analyzeImuWindow, buildImuEvidence, parseImuCsv, type ImuEvidence, type ImuWindowAnalysis } from "./imu";

export interface ImuReplayResult {
  identity: SourceIdentity;
  analysis: ImuWindowAnalysis;
  evidence: ImuEvidence;
}

export async function replayImuFile(
  file: File,
  manifest: SampleEntry[],
  meta: { sessionId: string; subjectRef: string; eventId: string; sequence: number; observedAt?: string },
): Promise<ImuReplayResult> {
  const bytes = await file.arrayBuffer();
  const hash = await sha256Hex(bytes);
  // O rótulo vem do MANIFESTO (RF02); comentário do arquivo não promove a amostra autorizada.
  const identity = identify(hash, manifest);
  const parsed = parseImuCsv(new TextDecoder().decode(bytes));
  const analysis = analyzeImuWindow(parsed);
  const evidence = buildImuEvidence(analysis, {
    eventId: meta.eventId,
    sessionId: meta.sessionId,
    subjectRef: meta.subjectRef,
    inputMode: identity.inputMode,
    sourceId: identity.sourceId,
    provenanceRef: identity.provenanceRef,
    sequence: meta.sequence,
    observedAt: meta.observedAt ?? new Date().toISOString(),
  });
  return { identity, analysis, evidence };
}

export { loadManifest };
