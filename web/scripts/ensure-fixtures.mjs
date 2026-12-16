#!/usr/bin/env node
/**
 * Garante as fixtures SINTÉTICAS de teste (fora do Git, em data/samples/).
 * Gera com o gerador versionado se faltarem. Falha com código ≠ 0 se não
 * conseguir: teste nunca deve ser pulado por fixture ausente (CLAUDE.md).
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT_DIR = join(ROOT, "data", "samples");
const VIDEO = join(OUT_DIR, "synthetic-walk-fall.webm");

if (existsSync(VIDEO)) {
  console.log(`fixtures ok: ${VIDEO}`);
} else {
  console.log("fixtures: gerando vídeo sintético (tools/fixtures/gen_synthetic_video.py)…");
  const r = spawnSync(
    "uv",
    ["run", "--no-project", "--with", "numpy", "--with", "imageio", "--with", "imageio-ffmpeg",
     "python", join(ROOT, "tools", "fixtures", "gen_synthetic_video.py"), OUT_DIR],
    { stdio: "inherit", cwd: ROOT },
  );
  if (r.status !== 0 || !existsSync(VIDEO)) {
    console.error("fixtures: FALHA ao gerar o vídeo sintético (requer uv). Testes não podem prosseguir.");
    process.exit(1);
  }
}
