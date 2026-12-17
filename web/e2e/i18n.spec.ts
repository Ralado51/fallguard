/**
 * Internacionalização: pt-BR continua padrão; inglês alternável por seletor visível.
 * Cobre home, /demo, /care e os avisos de protótipo/não é dispositivo médico.
 */
import { expect, test } from "@playwright/test";

test("pt-BR é padrão e o seletor visível alterna para EN com avisos equivalentes", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  const sw = page.getByTestId("language-switcher");
  await expect(sw).toBeVisible();
  await expect(sw).toHaveValue("pt-BR");
  await expect(page.getByText("Cuidar também é")).toBeVisible();
  await expect(page.getByText("Não é dispositivo médico").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Como funciona em 3 passos" })).toBeVisible();

  await sw.selectOption("en");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByText("Caring also means seeing")).toBeVisible();
  await expect(page.getByText("not a medical device").first()).toBeVisible();
  await expect(page.getByText("does not replace human supervision").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "How it works in 3 steps" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Home" })).toBeVisible();

  // Persistência do idioma escolhido.
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("heading", { name: "How it works in 3 steps" })).toBeVisible();

  // /demo em EN: aviso de modo de teste, fluxo e pedido manual.
  await page.goto("/demo");
  await expect(page.locator(".fg-banner")).toContainText("TEST MODE");
  await expect(page.getByRole("heading", { name: "Demo", exact: true })).toBeVisible();
  await expect(page.getByTestId("demo-session-id")).toContainText("session-", { timeout: 30_000 });
  await expect(page.getByTestId("demo-synthetic-flow")).toHaveText("Run one-click SYNTHETIC demo");
  await page.getByTestId("demo-manual-help").click();
  await expect(page.getByTestId("demo-manual-result")).toContainText("Manual request recorded");

  // /care em EN: título, aviso sem cobertura, status e botões.
  await page.goto("/care");
  await expect(page.getByRole("heading", { name: "Caregiver dashboard" })).toBeVisible();
  await expect(page.locator(".fg-banner")).toContainText("TEST MODE");
  await expect(page.getByTestId("no-coverage")).toContainText("NO COVERAGE");
  await expect(page.getByTestId("incident")).toContainText("RECEIVED by the dashboard");
  await expect(page.getByRole("button", { name: "Acknowledge alert (not attendance)" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Ask for help (test, no sensors)" })).toBeVisible();
  await expect(page.getByTestId("language-switcher")).toHaveValue("en");

  // Voltar para pt-BR pelo seletor: padrão inalterado.
  await page.getByTestId("language-switcher").selectOption("pt-BR");
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  await expect(page.getByRole("heading", { name: "Painel do cuidador" })).toBeVisible();
  await expect(page.getByTestId("no-coverage")).toContainText("SEM COBERTURA");
});
