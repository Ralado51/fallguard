/**
 * v1.2 (rc16): aviso ao cuidador fora da tela (SIMULATED no servidor de teste — nenhum
 * envio real). Status separado do ciclo do incidente; destinatário mascarado.
 */
import { expect, test } from "@playwright/test";

const SESSION_KEY = "fallguard.demoSession";

test("rc16: pedido de ajuda enfileira aviso SIMULADO e o Diário/incidente mostram o status sem reload", async ({
  page,
  request,
}) => {
  const s = await (await request.post("/v1/demo/sessions")).json();
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(s)] as const);
  await page.goto("/care");
  await expect(page.getByTestId("conn-state")).toContainText("Painel conectado ao servidor");

  await page.getByTestId("manual-help").click();
  const alert = page.getByTestId("active-alert");
  await expect(alert).toBeVisible();
  const status = alert.getByTestId("notification-status");
  await expect(status).toBeVisible();
  await expect(status).toContainText("Aviso por e-mail:");
  await expect(status).toContainText("simulado (nenhum envio real)");
  // O worker assíncrono processa o aviso: na fila → enviado (simulado); nunca recebido/reconhecido.
  await expect(status.getByTestId("notification-item")).toHaveAttribute("data-status", "SENT", { timeout: 10_000 });
  await expect(status).toContainText("simulado (nenhum envio real)");
  await expect(status).toContainText("Enviado não significa recebido nem reconhecido.");
  await expect(status).not.toContainText(s.token);
  await expect(status).not.toContainText(s.caregiver_token);

  // Status do aviso é separado: o incidente segue seu ciclo (ALERT_SENT/RECEIVED pelo painel),
  // nunca vira reconhecido por causa do aviso; o aviso continua "enviado".
  await expect(page.getByTestId("incident-status")).toHaveAttribute("data-status", /ALERT_SENT|RECEIVED/);
  await expect(page.getByTestId("incident-status")).not.toHaveAttribute("data-status", "ACKNOWLEDGED");
  await expect(status.getByTestId("notification-item")).toHaveAttribute("data-status", "SENT");

  // Página do incidente mostra o mesmo componente no topo.
  await page.getByTestId("incident-page-link").click();
  await expect(page).toHaveURL(/\/incidents\//);
  const incStatus = page.getByTestId("notification-status");
  await expect(incStatus).toBeVisible();
  await expect(incStatus).toContainText("Aviso por e-mail:");
  await expect(incStatus).toContainText("simulado (nenhum envio real)");
  await expect(incStatus).toContainText("Enviado não significa recebido nem reconhecido.");
});
