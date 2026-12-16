import { describe, expect, it } from "vitest";
import { loadManifest, replayImuFile } from "./replay";
import { sha256Hex } from "../samples";

function fixtureCsv(): string {
  const rows: string[] = [];
  for (let i = 0; i < 100; i++) {
    const t = i / 50;
    const hit = t >= 0.8 && t < 0.92;
    rows.push(`${t},${hit ? 24 : 0},${hit ? 18 : 0},${hit ? 35.8 : 9.80665},${hit ? 6.5 : 0},0,0`);
  }
  return [
    "# input_mode: SYNTHETIC",
    "# accel_unit: m/s2",
    "# gyro_unit: rad/s",
    "t_s,ax,ay,az,gx,gy,gz",
    ...rows,
  ].join("\n");
}

function fileOf(text: string): File {
  return new File([text], "qualquer-nome.csv", { type: "text/csv" });
}

describe("replay IMU rotulado pelo manifesto", () => {
  it("arquivo fora do manifesto → REPLAY de fonte não verificada (não promove a SYNTHETIC)", async () => {
    const r = await replayImuFile(fileOf(fixtureCsv()), [], {
      sessionId: "session-1",
      subjectRef: "subject-1",
      eventId: "evt-1",
      sequence: 1,
    });
    expect(r.identity.verified).toBe(false);
    expect(r.identity.inputMode).toBe("REPLAY");
    expect(r.evidence.input_mode).toBe("REPLAY");
    expect(r.evidence.provenance_ref).toBe("unverified-local-file");
    expect(r.analysis.state).toBe("VALID");
    expect(r.evidence.kind).toBe("POSSIBLE_IMPACT_TRANSITION");
  });

  it("arquivo no manifesto → SYNTHETIC com proveniência manifest:<id>@sha256:...", async () => {
    const text = fixtureCsv();
    const hash = await sha256Hex(new TextEncoder().encode(text).buffer as ArrayBuffer);
    const manifest = [
      {
        id: "synthetic-imu-impact-v1",
        file: "synthetic-imu-impact.csv",
        input_mode: "SYNTHETIC" as const,
        description: "sintética",
        provenance: "autoral",
        license: "autoral",
        consent_ref: null,
        authorized_for_public_demo: true,
        valid_as_human_evidence: false,
        sha256: hash,
      },
    ];
    const r = await replayImuFile(fileOf(text), manifest, {
      sessionId: "session-1",
      subjectRef: "subject-1",
      eventId: "evt-2",
      sequence: 2,
    });
    expect(r.identity.verified).toBe(true);
    expect(r.identity.inputMode).toBe("SYNTHETIC");
    expect(r.evidence.input_mode).toBe("SYNTHETIC");
    expect(r.evidence.provenance_ref).toBe(`manifest:synthetic-imu-impact-v1@sha256:${hash.slice(0, 12)}`);
    expect(r.evidence.source_id).toBe("synthetic-imu-impact-v1");
  });

  it("loadManifest falha alto se o manifesto não existe", async () => {
    await expect(loadManifest("/samples/nao-existe.json")).rejects.toThrow();
  });
});
