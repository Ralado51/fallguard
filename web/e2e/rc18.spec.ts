/**
 * rc18: clique duplo nas ações do /care não gera "transição inválida: RECEIVED → RECEIVED".
 * Roda nos dois modos (plataforma v1.2 e /care v1.1): botões desabilitados durante a
 * requisição, guard contra clique duplo e backend idempotente para o estado atual.
 */
import { expect, test } from "@playwright/test";

const SESSION_KEY = "fallguard.demoSession";

test("rc18: clique duplo em reconhecer/resolver não duplica transição nem mostra erro", async ({ page, request }) => {
  const s = await (await request.post("/v1/demo/sessions")).json();
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(s)] as const);
  await page.goto("/care");
  const platform = (await page.getByTestId("platform-header").count()) > 0;

  await page.getByTestId("manual-help").click();
  const status = page.getByTestId("incident-status").first();
  await expect(status).toHaveAttribute("data-status", "RECEIVED", { timeout: 10_000 });
  await expect(page.getByTestId("ack-button")).toBeVisible({ timeout: 10_000 });

  // Incidente criado (para conferir a timeline via API).
  const incidents = await (await request.get("/v1/incidents", { headers: { Authorization: `Bearer ${s.token}` } })).json();
  const incId = incidents[0].incident_id as string;
  const timelineOf = async () =>
    (await (
      await request.get(`/v1/incidents/${incId}/timeline`, { headers: { Authorization: `Bearer ${s.token}` } })
    ).json()) as { incident: { status: string; audit_version: number }; timeline: Array<Record<string, unknown>> };

  // Recebimento repetido (ex.: duas abas) é idempotente: 200 e sem nova linha.
  const before = await timelineOf();
  const dupReceipt = await request.post(`/v1/incidents/${incId}/receipt`, {
    headers: { Authorization: `Bearer ${s.caregiver_token}` },
  });
  expect(dupReceipt.status()).toBe(200);
  expect((await dupReceipt.json()).status).toBe("RECEIVED");
  const afterReceipt = await timelineOf();
  expect(afterReceipt.timeline.length).toBe(before.timeline.length);
  expect(afterReceipt.incident.audit_version).toBe(before.incident.audit_version);

  // Clique duplo síncrono em "Reconhecer": um único ACKNOWLEDGED, sem erro na tela.
  await page.getByTestId("ack-button").evaluate((el) => {
    (el as HTMLButtonElement).click();
    (el as HTMLButtonElement).click();
  });
  await expect(page.getByTestId("incident-status").first()).toHaveAttribute("data-status", "ACKNOWLEDGED", { timeout: 10_000 });
  await expect(page.getByTestId("action-error")).toHaveCount(0);
  const afterAck = await timelineOf();
  expect(afterAck.timeline.filter((e) => e.to_status === "ACKNOWLEDGED")).toHaveLength(1);
  expect(afterAck.timeline.some((e) => e.from_status && e.from_status === e.to_status)).toBe(false);

  // Clique duplo síncrono em "Registrar resolução": um único RESOLVED, sem erro.
  if (platform) await page.getByTestId("resolve-button").click(); // "Resolvido" abre o campo em linha própria
  await page.getByTestId("resolve-reason").fill("teste rc18 clique duplo");
  await page.getByTestId(platform ? "resolve-confirm" : "resolve-button").evaluate((el) => {
    (el as HTMLButtonElement).click();
    (el as HTMLButtonElement).click();
  });
  if (platform) {
    await expect(page.getByTestId("active-alert")).toHaveCount(0, { timeout: 10_000 });
  } else {
    await expect(page.getByTestId("incident-status").first()).toHaveAttribute("data-status", "RESOLVED", { timeout: 10_000 });
  }
  await expect(page.getByTestId("action-error")).toHaveCount(0);
  const afterResolve = await timelineOf();
  expect(afterResolve.incident.status).toBe("RESOLVED");
  expect(afterResolve.timeline.filter((e) => e.to_status === "RESOLVED")).toHaveLength(1);
  expect(afterResolve.timeline.some((e) => e.from_status && e.from_status === e.to_status)).toBe(false);
});
