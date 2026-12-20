/**
 * rc19: link /incidents/{id} aberto sem a sessão (ex.: celular a partir do e-mail)
 * mostra tela humana em vez de erro/página vazia; o link não leva token.
 */
import { expect, test } from "@playwright/test";

test("rc19: /incidents/{id} sem sessão mostra tela humana com caminhos para o cuidador", async ({
  browser,
  request,
}) => {
  const s = await (await request.post("/v1/demo/sessions")).json();
  const inc = await (await request.post("/v1/incidents/manual", {
    headers: { Authorization: `Bearer ${s.token}` },
    data: { reason: "teste rc19" },
  })).json();
  const incidentId = inc.incident_id as string;

  // Navegador sem a sessão (como um celular abrindo o link do e-mail).
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(`/incidents/${incidentId}`);
  const screen = page.getByTestId("incident-no-session");
  await expect(screen).toBeVisible();
  await expect(screen.getByTestId("incident-no-session-message")).toHaveText(
    "Abra este alerta no aparelho do cuidador ou entre na sessão de demonstração.",
  );
  await expect(screen.getByRole("link", { name: "Abrir o painel do cuidador" })).toHaveAttribute("href", "/care");
  if ((await page.getByTestId("platform-header").count()) > 0) {
    await expect(screen.getByRole("link", { name: "Entrar na sessão de demonstração" })).toHaveCount(0);
    await expect(screen.locator('a[href="/demo"]')).toHaveCount(0);
  } else {
    await expect(screen.getByRole("link", { name: "Entrar na sessão de demonstração" })).toHaveAttribute("href", "/demo");
  }
  await expect(page.getByTestId("incident-error")).toHaveCount(0);
  await expect(page.getByTestId("incident-page-timeline")).toHaveCount(0);
  const html = await page.content();
  expect(html).not.toContain(s.token);
  expect(html).not.toContain(s.caregiver_token);
  expect(page.url()).not.toContain("token");
  expect(page.url()).not.toContain("#pair=");

  // EN
  await page.addInitScript(() => localStorage.setItem("fallguard.lang", "en"));
  await page.reload();
  const screenEn = page.getByTestId("incident-no-session");
  await expect(screenEn.getByTestId("incident-no-session-message")).toHaveText(
    "Open this alert on the caregiver device or enter the demo session.",
  );
  await expect(screenEn.getByRole("link", { name: "Open the caregiver dashboard" })).toHaveAttribute("href", "/care");
  await ctx.close();
});
