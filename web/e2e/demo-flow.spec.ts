/**
 * Fluxo SYNTHETIC de um clique em /demo: captura (evidência SINTÉTICA) → fusão (VISION+IMU)
 * → /care com incidente CHECK_IN e timeline de fusão. Também cobre reiniciar o estado e
 * falha de backend visível. Fixtures sintéticas: não é detecção real nem validação humana.
 */
import { expect, test, type Page } from "@playwright/test";


async function waitSession(page: Page) {
  await expect(page.getByTestId("demo-session-id")).toContainText("session-", { timeout: 30_000 });
}

test("fluxo SYNTHETIC de um clique percorre captura, fusão e /care com rótulo visível", async ({ page }) => {
  await page.goto("/demo");
  await waitSession(page);
  // Rótulo de entrada sempre visível no fluxo.
  await expect(page.locator('[data-testid="input-mode-badge"]').filter({ hasText: "SYNTHETIC" }).first()).toBeVisible();
  await expect(page.getByTestId("demo-flow-status")).toContainText("Pronto");

  await page.getByTestId("demo-synthetic-flow").click();
  await expect(page).toHaveURL(/\/care$/, { timeout: 20_000 });

  await expect(page.getByTestId("incident")).toHaveCount(1);
  await expect(page.getByTestId("incident-status")).toHaveAttribute("data-status", "CHECK_IN");
  const platform = (await page.getByTestId("platform-header").count()) > 0;
  if (platform) {
    await page.getByTestId("incident-page-link").click();
    await expect(page).toHaveURL(/\/incidents\//);
  } else {
    await page.getByRole("button", { name: /Ver timeline/ }).click();
  }
  const tl = page.getByTestId(platform ? "incident-page-timeline" : "timeline");
  await expect(tl).toContainText(platform ? "Sinais combinados:" : "fusão (regra");
  if (platform) {
    await page.getByTestId("incident-tech-toggle").click();
    await page.getByTestId("incident-timeline-tech-toggle").click();
  }
  const techTl = page.getByTestId(platform ? "incident-timeline-tech-body" : "timeline");
  await expect(techTl).toContainText("fusion:candidate_pair");
  await expect(techTl).toContainText("fusion-rules-v1");
  // Evidências vis e IMU com selo SYNTHETIC visível na timeline humana.
  await expect(tl.locator('[data-testid="input-mode-badge"]').filter({ hasText: "SYNTHETIC" })).toHaveCount(2);
  await expect(techTl).toContainText("POSSIBLE_POSTURE_TRANSITION");
  await expect(techTl).toContainText("POSSIBLE_IMPACT_TRANSITION");
});

test("reiniciar o estado da demo limpa o incidente e permite rodar o fluxo de novo", async ({ page }) => {
  await page.goto("/demo");
  await waitSession(page);
  const firstSession = (await page.getByTestId("demo-session-id").innerText()).trim();

  await page.getByTestId("demo-synthetic-flow").click();
  await expect(page).toHaveURL(/\/care$/, { timeout: 20_000 });
  await expect(page.getByTestId("incident")).toHaveCount(1);

  await page.goto("/demo");
  await waitSession(page);
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("demo-reset").click();
  await expect(page.getByTestId("demo-session-id")).not.toHaveText(firstSession);
  await expect(page.getByTestId("demo-flow-status")).toContainText("Pronto");

  await page.getByTestId("demo-synthetic-flow").click();
  await expect(page).toHaveURL(/\/care$/, { timeout: 20_000 });
  await expect(page.getByTestId("incident")).toHaveCount(1);
  await expect(page.getByTestId("incident-status")).toHaveAttribute("data-status", "CHECK_IN");
});

test("falha no fluxo sintético é visível e não navega para /care", async ({ page }) => {
  await page.goto("/demo");
  await waitSession(page);
  await page.route("**/v1/evidence", (r) => r.abort());
  await page.getByTestId("demo-synthetic-flow").click();
  await expect(page.getByTestId("demo-error")).toContainText("Falha no fluxo sintético");
  await expect(page.getByTestId("demo-flow-status")).toContainText("Fluxo interrompido");
  await expect(page).toHaveURL(/\/demo$/);
});
