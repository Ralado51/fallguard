/**
 * Identificação de entradas de replay por manifesto (RF02).
 * O rótulo (REPLAY/SYNTHETIC) e a proveniência vêm do catálogo autorizado, pelo
 * SHA-256 do arquivo, e não de escolha manual. Arquivo desconhecido é REPLAY com
 * fonte NÃO verificada: nunca é promovido a amostra autorizada.
 */

export interface SampleEntry {
  id: string;
  file: string;
  input_mode: "REPLAY" | "SYNTHETIC";
  description: string;
  provenance: string;
  license: string;
  consent_ref: string | null;
  authorized_for_public_demo: boolean;
  valid_as_human_evidence: boolean;
  sha256: string;
}

export interface SourceIdentity {
  inputMode: "REPLAY" | "SYNTHETIC";
  sourceId: string;
  provenanceRef: string;
  verified: boolean;
  entry: SampleEntry | null;
}

export async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function loadManifest(url = "/samples/manifest.json"): Promise<SampleEntry[]> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`manifesto indisponível (HTTP ${res.status})`);
  return ((await res.json()) as { samples: SampleEntry[] }).samples;
}

export function identify(hash: string, manifest: SampleEntry[]): SourceIdentity {
  const entry = manifest.find((s) => s.sha256 === hash) ?? null;
  if (entry) {
    return {
      inputMode: entry.input_mode,
      sourceId: entry.id,
      provenanceRef: `manifest:${entry.id}@sha256:${hash.slice(0, 12)}`,
      verified: true,
      entry,
    };
  }
  return {
    inputMode: "REPLAY",
    // Hash parcial do conteúdo: estável e sem expor o nome do arquivo.
    sourceId: `unverified-${hash.slice(0, 12)}`,
    provenanceRef: "unverified-local-file",
    verified: false,
    entry: null,
  };
}
