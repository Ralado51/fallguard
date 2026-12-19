/**
 * Internacionalização: pt-BR continua padrão; inglês alternável por seletor visível.
 * Cobre home, /demo, /care e os avisos de protótipo/não é dispositivo médico.
 */
import { expect, test } from "@playwright/test";

test("pt-BR é padrão e o seletor visível alterna para EN com avisos equivalentes", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  const sw = page.getByTestId("language-switcher").first();
  await expect(sw).toBeVisible();
  await expect(sw).toHaveValue("pt-BR");
  await expect(page.getByText("Detecção de quedas e acompanhamento da mobilidade")).toBeVisible();
  await expect(page.getByText("Não é dispositivo médico").first()).toBeVisible();
  await expect(page.getByText(/Como funciona/).first()).toBeVisible();

  await sw.selectOption("en");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByText("Fall detection and mobility monitoring")).toBeVisible();
  await expect(page.getByText("not a medical device").first()).toBeVisible();
  await expect(page.getByText("does not replace human supervision").first()).toBeVisible();
  await expect(page.getByText(/How it works/).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /How it works|Home/ }).first()).toBeVisible();

  // Persistência do idioma escolhido.
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByText(/How it works/).first()).toBeVisible();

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
  const platform = (await page.getByTestId("platform-header").count()) > 0;
  await expect(page.getByRole("heading", { name: platform ? "Dona Lúcia's Diary" : "Caregiver dashboard" })).toBeVisible();
  if (platform) await expect(page.getByTestId("platform-test-banner")).toContainText("TEST MODE");
  else await expect(page.locator(".fg-banner")).toContainText("TEST MODE");
  await expect(page.getByTestId("no-coverage")).toContainText("NO COVERAGE");
  if (platform) {
    await expect(page.getByTestId("active-alert")).toContainText("Dona Lúcia asked for help (test)");
    await expect(page.getByRole("button", { name: "I saw the alert" }).first()).toBeVisible();
    await expect(page.getByTestId("switch-session")).toContainText("Caregiver (fictitious)");
  } else {
    await expect(page.getByTestId("incident")).toContainText("Received by the dashboard");
    await expect(page.getByRole("button", { name: "Acknowledge alert (not attendance)" }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Ask for help (test, no sensors)" }).first()).toBeVisible();
  }
  await expect(page.getByTestId("language-switcher").first()).toHaveValue("en");

  // Voltar para pt-BR pelo seletor: padrão inalterado.
  await page.getByTestId("language-switcher").first().selectOption("pt-BR");
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  await expect(page.getByRole("heading", { name: platform ? "Diário da Dona Lúcia" : "Painel do cuidador" })).toBeVisible();
  await expect(page.getByTestId("no-coverage")).toContainText("SEM COBERTURA");
});

test("/care e /incidents/{id} em pt-BR e en: subtítulo, status sem repetição, timeline, resumo e limites", async ({
  page,
  request,
}) => {
  const s = await (await request.post("/v1/demo/sessions")).json();
  const inc = await (
    await request.post("/v1/incidents/manual", {
      headers: { Authorization: `Bearer ${s.token}` },
      data: { reason: "teste i18n" },
    })
  ).json();
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), ["fallguard.demoSession", JSON.stringify(s)] as const);

  await page.goto("/care");
  await expect(page.getByTestId("conn-state")).toContainText("Painel conectado ao servidor");
  await expect(page.getByTestId("conn-state")).toContainText("última atualização do servidor");
  await expect(page.locator(".fg-brand-sub")).toHaveText("Protótipo experimental · sem validação clínica");
  const platform = (await page.getByTestId("platform-header").count()) > 0;
  if (platform) {
    await expect(page.getByTestId("incident-status")).toHaveAttribute("data-status", "RECEIVED", { timeout: 10_000 });
    await expect(page.getByTestId("incident-status")).toHaveText("Dona Lúcia pediu ajuda (teste)");
    await expect(page.getByTestId("active-alert")).not.toContainText("RECEIVED:");
  } else {
    const card = page.getByTestId("incident").first();
    await expect(card.getByTestId("incident-status")).toHaveAttribute("data-status", "RECEIVED", { timeout: 10_000 });
    await expect(card.getByTestId("incident-status")).toHaveText("Recebido pelo painel (confirmação técnica)");
    await expect(card).not.toContainText("RECEIVED:");
    await card.getByRole("button", { name: /Ver timeline/ }).click();
    await expect(card.getByTestId("care-summary")).toContainText("Limites e ausências:");
    await expect(card.getByTestId("timeline")).toContainText("transição");
    await expect(card.getByTestId("timeline")).toContainText("motivos:");
  }

  // EN no /care
  await page.getByTestId("language-switcher").first().selectOption("en");
  await expect(page.locator(".fg-brand-sub")).toHaveText("Experimental prototype · no clinical validation");
  await expect(page.getByTestId("conn-state")).toContainText("Dashboard connected to the server");
  await expect(page.getByTestId("conn-state")).toContainText("last server update");
  if (platform) {
    await expect(page.getByTestId("incident-status")).toHaveText("Dona Lúcia asked for help (test)");
  } else {
    const card = page.getByTestId("incident").first();
    await expect(card.getByTestId("incident-status")).toHaveText("Received by the dashboard (technical confirmation)");
    await expect(card.getByTestId("care-summary")).toContainText("Limits and absences:");
    await expect(card.getByTestId("timeline")).toContainText("transition");
    await expect(card.getByTestId("timeline")).toContainText("reasons:");
    await expect(card.getByTestId("care-summary-facts")).toContainText("Manual help request recorded");
  }

  // /incidents/{id} em EN
  await page.goto(`/incidents/${inc.incident_id}`);
  if (platform) {
    await expect(page.getByTestId("incident-human-title")).toHaveText("Dona Lúcia asked for help (test)");
    await page.getByTestId("incident-tech-toggle").click();
    await page.getByTestId("incident-timeline-tech-toggle").click();
  } else {
    await expect(page.getByRole("heading", { name: /Incident/ })).toBeVisible();
  }
  await expect(page.getByTestId("incident-page-status")).toHaveAttribute("data-status", "RECEIVED");
  await expect(page.getByTestId("incident-page-status")).toHaveText(platform ? "RECEIVED" : "Received by the dashboard (technical confirmation)");
  await expect(page.getByTestId("incident-page-summary")).toContainText("Alert delivery:");
  await expect(page.getByRole("heading", { name: platform ? "Timeline" : "Timeline (append-only)" })).toBeVisible();
  await expect(page.getByTestId("incident-summary-limits")).toContainText("Limits and absences:");
  await expect(page.getByTestId("incident-summary-facts")).toContainText("Manual help request recorded");

  // Volta a pt-BR na página de incidente
  await page.getByTestId("language-switcher").first().selectOption("pt-BR");
  if (!platform) await expect(page.getByRole("heading", { name: /Incidente/ })).toBeVisible();
  await expect(page.getByTestId("incident-page-status")).toHaveText(platform ? "RECEIVED" : "Recebido pelo painel (confirmação técnica)");
  if (platform) {
    await expect(page.getByTestId("incident-timeline-tech-body")).toContainText("transição");
  } else {
    await expect(page.getByTestId("incident-page-timeline")).toContainText("transição");
  }
  await expect(page.getByTestId("incident-summary-limits")).toContainText("Limites e ausências:");
});
