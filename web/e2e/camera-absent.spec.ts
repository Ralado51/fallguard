/**
 * RF04 — câmera AUSENTE: Chromium headless sem dispositivo fake não tem câmera
 * (comportamento real do navegador, sem mock). Permissão concedida.
 */
import { expect, test } from "@playwright/test";
import { inferences, loadSpike, requireFixture, SAMPLE } from "./helpers";

requireFixture();
test.use({ permissions: ["camera"] });

test("RF04: sem câmera → motivo compreensível e replay continua disponível", async ({ page }) => {
  await loadSpike(page);
  await page.getByRole("button", { name: "Habilitar webcam" }).click();
  await expect(page.getByTestId("status")).toContainText(/Nenhuma câmera encontrada|bloqueado ou não suportado/);
  console.log("status:", await page.getByTestId("status").innerText());
  await expect(page.getByTestId("status")).toContainText("vídeo de replay");
  await page.locator('input[type="file"]').setInputFiles(SAMPLE);
  await expect.poll(() => inferences(page), { timeout: 60_000 }).toBeGreaterThanOrEqual(1);
});
