/** Helpers compartilhados dos E2E de privacidade/câmera. */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";

export const SAMPLE =
  process.env.FG_SAMPLE_VIDEO ?? resolve(import.meta.dirname, "../../data/samples/synthetic-walk-fall.webm");

/** Fixture ausente = FALHA (checado após o webServer, que roda `npm run fixtures`), nunca skip. */
export function requireFixture() {
  test.beforeAll(() => {
    if (!existsSync(SAMPLE)) {
      throw new Error(`Fixture ausente: ${SAMPLE}. Rode \`npm run fixtures\` (testes de privacidade não são pulados).`);
    }
  });
}

export const TELEMETRY = "odml.pa.googleapis.com";
// O logger do MediaPipe faz flush a cada 60 s; esperamos um ciclo completo.
export const TELEMETRY_WAIT_MS = 70_000;
export const MAX_BODY = 16 * 1024;

export type Upload = { url: string; method: string; size: number; contentType: string; mediaSignature: string | null };

/** Assinaturas de mídia que nunca podem aparecer num upload (frames/vídeo). */
export function mediaSignature(buf: Buffer | string): string | null {
  const b = typeof buf === "string" ? Buffer.from(buf) : buf;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.length >= 4 && b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return "png";
  if (b.length >= 4 && b.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return "webm/mkv";
  if (b.subarray(0, 4).toString("latin1") === "RIFF") return "riff";
  const s = b.toString("latin1");
  if (/data:(image|video)\//i.test(s)) return "data-url";
  if (/"(image|frame|pixels|landmarks)"\s*:/i.test(s)) return "raw-field";
  return null;
}

export async function instrument(page: Page) {
  await page.addInitScript(() => {
    const w = window as any;
    w.__csp = [];
    document.addEventListener("securitypolicyviolation", (e) =>
      w.__csp.push({ uri: e.blockedURI, directive: e.effectiveDirective }),
    );
    // Espião (não altera comportamento): guarda os streams para conferir a liberação da câmera.
    w.__streams = [];
    const orig = navigator.mediaDevices?.getUserMedia?.bind(navigator.mediaDevices);
    if (orig)
      navigator.mediaDevices.getUserMedia = async (c) => {
        const s = await orig(c);
        w.__streams.push(s);
        return s;
      };
  });
  const offOrigin: string[] = [];
  const uploads: Upload[] = [];
  page.on("request", (r) => {
    const u = new URL(r.url());
    const local = ["localhost", "127.0.0.1"].includes(u.hostname) || ["blob:", "data:"].includes(u.protocol);
    if (!local) offOrigin.push(r.url());
    const body = r.postDataBuffer();
    if (body && body.length > 0) {
      uploads.push({
        url: r.url(),
        method: r.method(),
        size: body.length,
        contentType: r.headers()["content-type"] ?? "",
        mediaSignature: mediaSignature(body),
      });
    }
  });
  page.on("websocket", (ws) =>
    ws.on("framesent", (f) =>
      uploads.push({
        url: ws.url(),
        method: "WS",
        size: typeof f.payload === "string" ? f.payload.length : f.payload.length,
        contentType: "websocket",
        mediaSignature: mediaSignature(f.payload),
      }),
    ),
  );
  page.on("console", (m) => {
    if (m.type() === "error" && !/websocket|Vite server/i.test(m.text())) console.log("[browser error]", m.text().slice(0, 200));
  });
  return { offOrigin, uploads };
}

export function expectNoFrameUploads(uploads: Upload[]) {
  for (const u of uploads) {
    expect(u.mediaSignature, `upload com mídia: ${u.method} ${u.url}`).toBeNull();
    expect(u.size, `upload grande demais: ${u.method} ${u.url}`).toBeLessThanOrEqual(MAX_BODY);
    expect(u.contentType).not.toMatch(/^(image|video)\/|multipart/i);
  }
}

export const inferences = async (page: Page) =>
  Number((await page.getByTestId("inference-stats").innerText()).match(/Inferências:\s*(\d+)/)?.[1] ?? 0);

export async function loadSpike(page: Page) {
  await page.goto("/spike.html?delegate=cpu");
  await expect(page.getByTestId("status")).toContainText("Modelo pronto", { timeout: 60_000 });
}

export async function runReplay(page: Page) {
  await loadSpike(page);
  await page.locator('input[type="file"]').setInputFiles(SAMPLE);
  // Vazão em headless/CPU não é representativa; só provamos que a inferência roda.
  await expect.poll(() => inferences(page), { timeout: 60_000 }).toBeGreaterThanOrEqual(5);
}

