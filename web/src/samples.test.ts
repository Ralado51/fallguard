import { describe, expect, it } from "vitest";
import { identify, sha256Hex, type SampleEntry } from "./samples";

const entry = (over: Partial<SampleEntry> = {}): SampleEntry => ({
  id: "synthetic-walk-fall-v1",
  file: "synthetic-walk-fall.webm",
  input_mode: "SYNTHETIC",
  description: "",
  provenance: "",
  license: "",
  consent_ref: null,
  authorized_for_public_demo: true,
  valid_as_human_evidence: false,
  sha256: "a".repeat(64),
  ...over,
});

describe("identify (RF02)", () => {
  it("arquivo do manifesto herda rótulo e proveniência do catálogo", () => {
    const id = identify("a".repeat(64), [entry()]);
    expect(id).toMatchObject({ inputMode: "SYNTHETIC", sourceId: "synthetic-walk-fall-v1", verified: true });
    expect(id.provenanceRef).toBe("manifest:synthetic-walk-fall-v1@sha256:aaaaaaaaaaaa");
  });

  it("arquivo fora do manifesto: REPLAY não verificado, sem expor nome", () => {
    const id = identify("b".repeat(64), [entry()]);
    expect(id).toMatchObject({ inputMode: "REPLAY", verified: false, provenanceRef: "unverified-local-file", entry: null });
    expect(id.sourceId).toBe("unverified-bbbbbbbbbbbb");
  });

  it("manifesto vazio nunca promove arquivo a autorizado", () => {
    expect(identify("a".repeat(64), []).verified).toBe(false);
  });

  it("sha256Hex confere com vetor conhecido", async () => {
    const h = await sha256Hex(new TextEncoder().encode("abc").buffer as ArrayBuffer);
    expect(h).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});
