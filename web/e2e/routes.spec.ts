/**
 * Rotas /demo, /monitor e /incidents/{id} (PRD §10; RF01, RF06/RF07, RF23).
 * Fixtures SINTÉTICAS autorais: provam o fluxo técnico, não validação em humanos.
 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const SESSION_KEY = "fallguard.demoSession";
const IMU_SAMPLE = process.env.FG_SAMPLE_IMU ?? resolve(import.meta.dirname, "../../data/samples/synthetic-imu-impact.csv");

test.beforeAll(() => {
  if (!existsSync(IMU_SAMPLE)) {
    throw new Error(`Fixture ausente: ${IMU_SAMPLE}. Rode \`npm run fixtures\` (testes não são pulados).`);
  }
});

async function useSession(page: Page, s: object) {
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(s)] as const);
}

test("RF01: /demo inicia sessão isolada sem login e sem dados pessoais; pedido manual e reinício funcionam", async ({ page }) => {
  await page.goto("/demo");
  await expect(page.getByText("MODO TESTE")).toBeVisible();
  await expect(page.getByTestId("demo-session-id")).toContainText("session-");
  const stored = await page.evaluate((k) => localStorage.getItem(k), SESSION_KEY);
  const session = JSON.parse(stored!) as { session_id: string; subject_ref: string; token: string };
  expect(session.subject_ref).toContain("subject-demo-");

  await page.getByTestId("demo-manual-help").click();
  await expect(page.getByTestId("demo-manual-result")).toContainText("ALERT_SENT");
  await expect(page.getByTestId("demo-manual-result")).toContainText("nenhum contato real");

  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Reiniciar demo" }).click();
  await expect(page.getByTestId("demo-session-id")).not.toHaveText(session.session_id);
});

test("RF06/RF07/RF11: /monitor processa fixture IMU SYNTHETIC rotulada pelo manifesto e envia só features", async ({ page }) => {
  const s = await page.request.post("/v1/demo/sessions");
  expect(s.status()).toBe(201);
  const session = (await s.json()) as { session_id: string; subject_ref: string; token: string };
  await useSession(page, session);
  await page.goto("/monitor");
  await expect(page.getByText("MODO TESTE")).toBeVisible();

  await page.getByTestId("imu-file").setInputFiles(IMU_SAMPLE);
  await expect(page.getByTestId("imu-label")).toContainText("SYNTHETIC", { timeout: 15_000 });
  await expect(page.getByTestId("imu-label")).toContainText("synthetic-imu-impact-v1");
  await expect(page.getByTestId("imu-label")).toContainText("manifest:synthetic-imu-impact-v1@sha256:");
  await expect(page.getByTestId("imu-analysis")).toContainText("VALID");
  await expect(page.getByTestId("imu-analysis")).toContainText("POSSIBLE_IMPACT_TRANSITION");
  await expect(page.getByTestId("imu-delivery")).toContainText("accepted");
  await expect(page.getByTestId("imu-delivery")).toContainText("inc-");

  // Incidente criado e visível no /care com cobertura IMU observada.
  await page.goto("/care");
  await expect(page.getByTestId("incident-status")).toHaveText("CHECK_IN");
  await expect(page.getByTestId("coverage-IMU-state")).toHaveText(/DISPONÍVEL|DEGRADADA/);
});

test("RF23/RF25: /incidents/{id} mostra timeline da própria sessão e nega outra sessão", async ({ page }) => {
  const a = await (await page.request.post("/v1/demo/sessions")).json();
  const b = await (await page.request.post("/v1/demo/sessions")).json();
  const headers = { Authorization: `Bearer ${a.token}` };
  const inc = await (await page.request.post("/v1/incidents/manual", { data: {}, headers })).json();

  await useSession(page, a);
  await page.goto(`/incidents/${inc.incident_id}`);
  await expect(page.getByTestId("incident-page-status")).toHaveText("ALERT_SENT");
  const tl = page.getByTestId("incident-page-timeline");
  await expect(tl).toContainText("ALERT_PENDING");
  await expect(tl).toContainText("alert-test-policy-v1");

  await useSession(page, b);
  await page.goto(`/incidents/${inc.incident_id}`);
  await expect(page.getByTestId("incident-error")).toBeVisible();
  await expect(page.getByTestId("incident-page-status")).toHaveCount(0);
});

test("RF26: /benchmark mostra métricas rotuladas SYNTHETIC, denominadores e comando de reprodução", async ({ page }) => {
  await page.goto("/benchmark");
  await expect(page.getByText("dados SINTÉTICOS")).toBeVisible();
  await expect(page.getByTestId("benchmark-label")).toContainText("SYNTHETIC");
  await expect(page.getByTestId("benchmark-label")).toContainText("synthetic-benchmark-scenarios-v1");
  const table = page.getByTestId("benchmark-table");
  for (const det of ["VISION", "IMU", "FUSION"]) {
    await expect(table).toContainText(det);
  }
  await expect(page.getByText("6 FALL · 6 ADL · total 12")).toBeVisible();
  await expect(page.getByText("uv run python -m app.benchmark")).toBeVisible();
  await expect(page.getByTestId("benchmark-errors")).toContainText("syn-adl-02");
});
