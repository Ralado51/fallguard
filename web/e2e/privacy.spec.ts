/**
 * Privacidade (ADR-0003, H05, RF02–RF04) no navegador, contra Vite + backend reais.
 *
 * - Fixture SINTÉTICA autoral (tools/fixtures/gen_synthetic_video.py), garantida por
 *   `npm run fixtures` no start do webServer. Ausente = ERRO, nunca skip.
 * - Webcam: câmera FAKE do Chromium (padrão gerado, sem pessoa). Prova processamento local e
 *   liberação da câmera; NÃO é validação humana (ver HV-02).
 */
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import {
  expectNoFrameUploads,
  instrument,
  loadSpike,
  requireFixture,
  runReplay,
  SAMPLE,
  TELEMETRY,
  TELEMETRY_WAIT_MS,
} from "./helpers";

requireFixture();

test("replay com CSP: assets locais, telemetria bloqueada, nenhum frame enviado, rótulo do manifesto", async ({ page }) => {
  const { offOrigin, uploads } = await instrument(page);
  await runReplay(page);
  await page.getByTestId("spike-tech-toggle").click();
  // RF02: rótulo e ID vêm do manifesto (hash), não de escolha manual.
  await expect(page.getByTestId("source-identity")).toContainText("Entrada SYNTHETIC");
  await expect(page.getByTestId("source-identity")).toContainText("synthetic-walk-fall-v1");
  await page.waitForTimeout(TELEMETRY_WAIT_MS);

  const csp = await page.evaluate(() => (window as any).__csp as { uri: string; directive: string }[]);
  const stats = await page.getByTestId("inference-stats").innerText();
  console.log("stats:", stats);
  console.log("CSP violations:", JSON.stringify(csp));
  console.log("uploads:", JSON.stringify(uploads.map(({ method, url, size }) => ({ method, url, size }))));
  expect(offOrigin, "nenhuma requisição deve sair da origem").toEqual([]);
  for (const v of csp) expect(v.directive).toBe("connect-src");
  // tasks-vision 1.4.0 tenta a telemetria na inicialização/close (visto no controle):
  expect(csp.some((v) => v.uri.includes(TELEMETRY)), "telemetria deve ter sido BLOQUEADA pela CSP").toBe(true);
  expect(Number(stats.match(/frames com pose:\s*(\d+)/)?.[1] ?? 0)).toBeGreaterThan(0);
  expectNoFrameUploads(uploads);
});

test("arquivo fora do manifesto é REPLAY de fonte NÃO verificada", async ({ page }) => {
  await instrument(page);
  await loadSpike(page);
  // Mesmo vídeo com 1 byte a mais: hash diferente → não pode herdar o rótulo autorizado.
  const buf = Buffer.concat([readFileSync(SAMPLE), Buffer.from([0])]);
  await page.getByTestId("spike-tech-toggle").click();
  await page.locator('input[type="file"]').setInputFiles({ name: "qualquer.webm", mimeType: "video/webm", buffer: buf });
  const id = page.getByTestId("source-identity");
  await expect(id).toContainText("Entrada REPLAY");
  await expect(id).toContainText("unverified-local-file");
  await expect(id).not.toContainText("qualquer.webm"); // nome do arquivo não vira identificador
});

test("controle sem CSP: registra se o MediaPipe TENTA enviar telemetria (requisição abortada)", async ({ page }) => {
  // Remove a meta CSP só neste teste e intercepta a telemetria sem deixá-la sair.
  await page.route("**/spike.html?*", async (route) => {
    const res = await route.fetch();
    const body = (await res.text()).replace(/<meta\s+http-equiv="Content-Security-Policy"[\s\S]*?\/>/, "");
    await route.fulfill({ response: res, body });
  });
  const attempts: string[] = [];
  await page.route(`**/${TELEMETRY}/**`, (route) => {
    attempts.push(route.request().url());
    return route.abort();
  });
  await runReplay(page);
  await page.waitForTimeout(TELEMETRY_WAIT_MS);
  console.log("telemetry attempts without CSP:", JSON.stringify(attempts));
  // Não afirma: apenas documenta o comportamento do pacote (ver saída).
});
