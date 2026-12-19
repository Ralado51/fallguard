/**
 * RF03 — webcam processada localmente e liberada ao parar.
 * Câmera FAKE do Chromium (padrão gerado, sem pessoa): prova comportamento técnico, NÃO é
 * validação humana (HV-02).
 */
import { expect, test } from "@playwright/test";
import { expectNoFrameUploads, inferences, instrument, loadSpike, requireFixture } from "./helpers";

requireFixture();
test.use({
  launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
  permissions: ["camera"],
});

test("RF03: processa localmente, não envia frames e libera a câmera ao parar", async ({ page }) => {
  const { offOrigin, uploads } = await instrument(page);
  await loadSpike(page);
  await page.getByRole("button", { name: "Ligar câmera" }).click();
  await expect(page.getByTestId("ambient-camera-indicator")).toHaveText("Câmera ativa · só pontos do corpo · nenhum vídeo sai do aparelho");
  await expect.poll(() => inferences(page), { timeout: 60_000 }).toBeGreaterThanOrEqual(5);

  await page.getByRole("button", { name: /Parar/ }).click();
  const tracks = await page.evaluate(() =>
    ((window as any).__streams as MediaStream[]).flatMap((s) => s.getTracks().map((t) => `${t.kind}:${t.readyState}`)),
  );
  console.log("tracks after stop:", JSON.stringify(tracks));
  expect(tracks.length).toBeGreaterThan(0);
  expect(tracks.every((t) => t.endsWith(":ended")), "todas as trilhas encerradas").toBe(true);
  expect(tracks.some((t) => t.startsWith("audio")), "áudio nunca é solicitado").toBe(false);
  expect(await page.evaluate(() => document.querySelector("video")!.srcObject)).toBeNull();
  expect(offOrigin).toEqual([]);
  expectNoFrameUploads(uploads);
});

test("RF11: webcam (fake) → heartbeats reais do spike → cobertura VISÃO no /care; parar → INDISPONÍVEL", async ({ page, context }) => {
  await loadSpike(page);
  await expect(page.getByTestId("session-info")).toContainText("session-");
  const care = await context.newPage();
  await care.goto("/care");
  const platform = (await care.getByTestId("platform-header").count()) > 0;
  if (platform) {
    // rc17 (VITE_V12_UX=1): a câmera ambiente também emite heartbeat v2 (WEBCAM/POSE+CAMERA).
    await expect(care.getByTestId("device-coverage-aggregate")).toHaveAttribute("data-aggregate", "NO_COVERAGE", { timeout: 15_000 });
  } else {
    await expect(care.getByTestId("coverage-VISION-state")).toHaveText("DESCONHECIDA");
  }

  await page.getByRole("button", { name: "Ligar câmera" }).click();
  await expect(page.getByTestId("heartbeat-status")).toContainText("reportada às");
  if (platform) {
    // Câmera fake não tem pessoa: estado real é DEGRADED (no_person/no_frames_yet); o que importa
    // é que a fonte foi observada no cartão v2 por dispositivo.
    await expect(care.getByTestId("device-coverage-state-POSE")).toHaveAttribute("data-state", /AVAILABLE|DEGRADED/, { timeout: 15_000 });
    console.log("cobertura v2 com câmera fake:", await care.getByTestId("device-coverage").innerText());
    await page.getByRole("button", { name: /Parar/ }).click();
    await expect(care.getByTestId("device-coverage-state-POSE")).toHaveAttribute("data-state", "UNAVAILABLE", { timeout: 10_000 });
    return;
  }
  // Câmera fake não tem pessoa: o estado real é DEGRADADA (no_person/no_frames_yet) ou DISPONÍVEL;
  // o que importa é que a fonte foi observada.
  await expect(care.getByTestId("coverage-VISION-state")).toHaveText(/DISPONÍVEL|DEGRADADA/, { timeout: 15_000 });
  console.log("cobertura com câmera fake:", await care.getByTestId("coverage-VISION").innerText());

  await page.getByRole("button", { name: /Parar/ }).click();
  await expect(care.getByTestId("coverage-VISION-state")).toHaveText("INDISPONÍVEL", { timeout: 10_000 });
  await expect(care.getByTestId("coverage-VISION")).toContainText("source_stopped");
});
