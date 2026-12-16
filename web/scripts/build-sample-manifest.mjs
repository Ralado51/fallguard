#!/usr/bin/env node
/**
 * Monta web/public/samples/manifest.json (RF02) a partir de samples/catalog.json
 * (versionado, só metadados) + SHA-256 dos arquivos presentes em data/samples/
 * (mídia fora do Git). O navegador compara o hash do arquivo escolhido com este
 * manifesto para rotular a entrada (REPLAY/SYNTHETIC) e a proveniência; arquivo
 * fora do manifesto é "fonte não verificada".
 *
 * Entradas do catálogo sem arquivo local são omitidas (e avisadas), nunca inventadas.
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = join(WEB, "..");
const CATALOG = join(ROOT, "samples", "catalog.json");
const MEDIA_DIR = process.env.FG_SAMPLES_DIR ?? join(ROOT, "data", "samples");
const OUT = join(WEB, "public", "samples", "manifest.json");

const catalog = JSON.parse(await readFile(CATALOG, "utf8"));
const samples = [];
for (const s of catalog.samples) {
  const path = join(MEDIA_DIR, s.file);
  if (!existsSync(path)) {
    console.warn(`build-sample-manifest: ${s.id} sem arquivo local (${path}); omitido`);
    continue;
  }
  const sha256 = createHash("sha256").update(await readFile(path)).digest("hex");
  samples.push({ ...s, sha256 });
}
await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify({ schema_version: catalog.schema_version, samples }, null, 2));
console.log(`sample manifest ok → ${OUT} (${samples.length}/${catalog.samples.length} amostras com arquivo local)`);
