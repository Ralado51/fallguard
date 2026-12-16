/**
 * Privacidade (ADR-0003, H05): o spike de pose não fala com nenhuma origem
 * externa; a telemetria do MediaPipe (odml.pa.googleapis.com/v1/log) é
 * bloqueada pela CSP `connect-src 'self'`.
 *
 * Amostra: vídeo SINTÉTICO autoral fora do Git (data/samples, ver MANIFEST).
 * Sobrescreva com FG_SAMPLE_VIDEO=/caminho/video.webm.
 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const SAMPLE =
  process.env.FG_SAMPLE_VIDEO ?? resolve(import.meta.dirname, "../../data/samples/synthetic-walk-fall.webm");
const TELEMETRY = "odml.pa.googleapis.com";
// O logger do MediaPipe faz flush a cada 60 s; esperamos um ciclo completo.
const TELEMETRY_WAIT_MS = 70_000;

async function instrument(page: Page) {
  await page.addInitScript(() => {
    (window as any).__csp = [];
    document.addEventListener("securitypolicyviolation", (e) =>
      (window as any).__csp.push({ uri: e.blockedURI, directive: e.effectiveDirective }),
    );
  });
  const offOrigin: string[] = [];
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (!["localhost", "127.0.0.1"].includes(u.hostname) && !u.protocol.startsWith("blob") && !u.protocol.startsWith("data"))
      offOrigin.push(r.url());
  });
  return offOrigin;
}

async function runReplay(page: Page) {
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") console.log(`[browser ${m.type()}]`, m.text().slice(0, 300));
  });
  await page.goto("/spike.html?delegate=cpu");
  await expect(page.getByTestId("status")).toContainText("Modelo pronto", { timeout: 60_000 });
  await page.locator('input[type="file"]').setInputFiles(SAMPLE);
  await expect
    .poll(async () => Number((await page.getByTestId("inference-stats").innerText()).match(/Inferências:\s*(\d+)/)?.[1] ?? 0), {
      timeout: 60_000,
    })
    // Prova que a inferência roda; vazão em headless/CPU não é representativa.
    .toBeGreaterThanOrEqual(5);
}

test.skip(!existsSync(SAMPLE), `amostra ausente: ${SAMPLE}`);

test("com CSP: pose roda só com assets locais e a telemetria é bloqueada", async ({ page }) => {
  const offOrigin = await instrument(page);
  await runReplay(page);
  await page.waitForTimeout(TELEMETRY_WAIT_MS);

  const csp = await page.evaluate(() => (window as any).__csp as { uri: string; directive: string }[]);
  const stats = await page.getByTestId("inference-stats").innerText();
  console.log("stats:", stats);
  console.log("CSP violations:", JSON.stringify(csp));
  expect(offOrigin, "nenhuma requisição deve sair da origem").toEqual([]);
  for (const v of csp) expect(v.directive).toBe("connect-src");
  // tasks-vision 1.4.0 tenta a telemetria na inicialização/close (visto no controle):
  expect(csp.some((v) => v.uri.includes(TELEMETRY)), "telemetria deve ter sido BLOQUEADA pela CSP").toBe(true);
  // Pose segue funcionando com assets locais.
  expect(Number(stats.match(/frames com pose:\s*(\d+)/)?.[1] ?? 0)).toBeGreaterThan(0);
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
