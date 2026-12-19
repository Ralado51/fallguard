/**
 * RF29/RF30: resumo de incidente DETERMINÍSTICO, rotulado "Resumo determinístico (não é IA)",
 * só com fatos da timeline e referências internas; sem provedor de LLM ligado.
 */
import { expect, test, type Page } from "@playwright/test";

async function waitSession(page: Page) {
  await expect(page.getByTestId("demo-session-id")).toContainText("session-", { timeout: 30_000 });
}

test("resumo determinístico aparece rotulado em /care e /incidents/{id} com referências", async ({ page }) => {
  await page.goto("/demo");
  await waitSession(page);
  await page.getByTestId("demo-manual-help").click();
  await expect(page.getByTestId("demo-manual-result")).toContainText("ALERT_SENT");

  await page.goto("/care");
  await expect(page.getByTestId("incident")).toHaveCount(1);
  const platform = (await page.getByTestId("platform-header").count()) > 0;
  if (!platform) {
    await page.getByRole("button", { name: /Ver timeline/ }).click();
    const card = page.getByTestId("care-summary");
    await expect(card.getByTestId("care-summary-label")).toHaveText("Resumo determinístico (não é IA)");
    await expect(card).toContainText("Pedido manual de ajuda registrado");
    await expect(card.getByTestId("care-summary-facts")).toContainText("refs: incident:inc-");
    await expect(card.getByTestId("care-summary-limits")).toContainText("Nenhuma evidência de sensor");
  }
  await expect(page.locator("body")).not.toContainText("Resumo de IA");

  await page.getByTestId("incident-page-link").click();
  await expect(page).toHaveURL(/\/incidents\//);
  const pageCard = page.getByTestId("incident-summary");
  await expect(pageCard.getByTestId("incident-summary-label")).toHaveText("Resumo determinístico (não é IA)");
  await expect(pageCard).toContainText("Pedido manual de ajuda registrado");
  await expect(page.getByTestId("incident-page-timeline")).toBeVisible();
});
