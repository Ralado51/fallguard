#!/usr/bin/env node
/**
 * Self-hosting dos assets do MediaPipe (ADR-0003, docs/LIMITATIONS.md).
 *
 * - Copia o runtime wasm do pacote npm fixado (@mediapipe/tasks-vision) para
 *   web/public/mediapipe/wasm/.
 * - Baixa UMA VEZ o modelo pose_landmarker_lite (URL versionada) para
 *   web/public/mediapipe/ e confere o SHA-256 fixado; falha se divergir.
 *
 * web/public/mediapipe/ é ignorado pelo Git: a licença de redistribuição do
 * modelo ainda não foi confirmada na fonte, e o repositório é público.
 * Em runtime o navegador só busca esses arquivos na própria origem.
 */
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(WEB, "public", "mediapipe");

export const TASKS_VISION_VERSION = "1.4.0";
const WASM_FILES = {
  "vision_wasm_internal.js": "6923fb81cd329cc178bf6431810b075a5318ed82d4727ed0c14b99b4657159bb",
  "vision_wasm_internal.wasm": "f576c8eb51efd419e700b13c5802cfb9df1d150e1ada442a73eb1194bb2683e3",
};
const MODEL = {
  file: "pose_landmarker_lite.task",
  url: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
  sha256: "59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a",
};

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

async function verify(path, expected) {
  const got = sha256(await readFile(path));
  if (got !== expected) throw new Error(`SHA-256 divergente em ${path}: ${got} != ${expected}`);
}

async function main() {
  const pkgDir = join(WEB, "node_modules", "@mediapipe", "tasks-vision");
  const pkg = JSON.parse(await readFile(join(pkgDir, "package.json"), "utf8"));
  if (pkg.version !== TASKS_VISION_VERSION) {
    throw new Error(`@mediapipe/tasks-vision ${pkg.version} instalado; esperado ${TASKS_VISION_VERSION}`);
  }

  await mkdir(join(OUT, "wasm"), { recursive: true });
  for (const [name, hash] of Object.entries(WASM_FILES)) {
    const dst = join(OUT, "wasm", name);
    await copyFile(join(pkgDir, "wasm", name), dst);
    await verify(dst, hash);
  }

  const modelPath = join(OUT, MODEL.file);
  if (!existsSync(modelPath) || sha256(await readFile(modelPath)) !== MODEL.sha256) {
    const res = await fetch(MODEL.url);
    if (!res.ok) throw new Error(`download do modelo falhou: HTTP ${res.status}`);
    await writeFile(modelPath, Buffer.from(await res.arrayBuffer()));
    await verify(modelPath, MODEL.sha256);
  }
  console.log(`mediapipe assets ok → ${OUT} (tasks-vision ${TASKS_VISION_VERSION}, modelo sha256 ${MODEL.sha256.slice(0, 12)}…)`);
}

main().catch((err) => {
  console.error(`fetch-mediapipe-assets: ${err.message}`);
  process.exit(1);
});
