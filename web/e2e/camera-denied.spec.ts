/**
 * RF04 — permissão de câmera NEGADA, aplicada pela política real de permissões do Chromium
 * (CDP Browser.setPermission = denied). Não é mock de getUserMedia. Câmera FAKE presente.
 */
import { expect, test } from "@playwright/test";
import { inferences, loadSpike, requireFixture, SAMPLE } from "./helpers";

requireFixture();
// Chromium completo (new headless): o headless shell reduzido reporta negação como NotSupportedError.
test.use({ channel: "chromium", launchOptions: { args: ["--use-fake-device-for-media-stream"] } });

test("RF04: permissão negada → motivo compreensível e replay continua disponível", async ({ page, baseURL }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Browser.setPermission", {
    permission: { name: "camera" },
    setting: "denied",
    origin: new URL(baseURL!).origin,
  });
  await loadSpike(page);
  await page.getByRole("button", { name: "Habilitar webcam" }).click();
  await expect(page.getByTestId("status")).toContainText("Permissão da câmera negada");
  await expect(page.getByTestId("status")).toContainText("vídeo de replay");
  // Replay continua funcionando depois da negação.
  await page.locator('input[type="file"]').setInputFiles(SAMPLE);
  await expect.poll(() => inferences(page), { timeout: 60_000 }).toBeGreaterThanOrEqual(1);
});
