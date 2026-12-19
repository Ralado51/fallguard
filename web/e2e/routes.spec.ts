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
  await expect(page.getByAltText("FallGuard — escudo com linha de pulso")).toBeVisible();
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
  await expect(page.getByTestId("input-mode-badge")).toHaveText(/◆ SYNTHETIC/);
  await expect(page.getByTestId("imu-label")).toContainText("synthetic-imu-impact-v1");
  await expect(page.getByTestId("imu-label")).toContainText("manifest:synthetic-imu-impact-v1@sha256:");
  await expect(page.getByTestId("imu-analysis")).toContainText("VALID");
  await expect(page.getByTestId("imu-analysis")).toContainText("POSSIBLE_IMPACT_TRANSITION");
  await expect(page.getByTestId("imu-delivery-state")).toContainText("Evidência aceita");
  await expect(page.getByTestId("imu-delivery")).toContainText("inc-");

  // Incidente criado e visível no /care com cobertura IMU observada.
  await page.goto("/care");
  await expect(page.getByTestId("incident-status")).toHaveAttribute("data-status", "CHECK_IN");
  await expect(page.getByTestId("coverage-IMU-state")).toHaveText(/DISPONÍVEL|DEGRADADA/);
});

test("RF23/RF25: /incidents/{id} mostra timeline da própria sessão e nega outra sessão", async ({ page }) => {
  const a = await (await page.request.post("/v1/demo/sessions")).json();
  const b = await (await page.request.post("/v1/demo/sessions")).json();
  const headers = { Authorization: `Bearer ${a.token}` };
  const inc = await (await page.request.post("/v1/incidents/manual", { data: {}, headers })).json();

  await useSession(page, a);
  await page.goto(`/incidents/${inc.incident_id}`);
  await expect(page.getByTestId("incident-page-status")).toHaveAttribute("data-status", "ALERT_SENT");
  const platform = (await page.getByTestId("platform-header").count()) > 0;
  if (platform) {
    await page.getByTestId("incident-tech-toggle").click();
    await page.getByTestId("incident-timeline-tech-toggle").click();
  }
  const tl = page.getByTestId(platform ? "incident-timeline-tech-body" : "incident-page-timeline");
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

test("RF25: papéis de demo distintos — cuidador não envia evidência; sujeito não reconhece alerta", async ({ page }) => {
  const s = await (await page.request.post("/v1/demo/sessions")).json();
  expect(s.token).toBeTruthy();
  expect(s.caregiver_token).toBeTruthy();
  expect(s.token).not.toBe(s.caregiver_token);
  const subject = { Authorization: `Bearer ${s.token}` };
  const caregiver = { Authorization: `Bearer ${s.caregiver_token}` };

  const ev = {
    schema_version: "1.0",
    event_id: `evt-role-${Date.now()}`,
    session_id: s.session_id,
    subject_ref: s.subject_ref,
    source: "VISION",
    input_mode: "SYNTHETIC",
    source_id: "synthetic-walk-fall-v1",
    observed_at: new Date().toISOString(),
    sequence: 1,
    quality: { state: "VALID", reasons: [] },
    kind: "POSSIBLE_POSTURE_TRANSITION",
    features: {
      trunk_orientation: "near_horizontal",
      tracking_state: "adequate",
      trunk_inclination_deg: 84.2,
      hip_drop_torso: 1.07,
      transition_s: 0.6,
      hold_s: 1.0,
      media_offset_s: 4.1,
      quality_rules: "quality-v1",
    },
    detector_version: "vision-rules-v1",
    provenance_ref: "manifest:synthetic-walk-fall-v1@sha256:0123456789ab",
  };
  // Cuidador não pode produzir evidência; sujeito pode.
  expect((await page.request.post("/v1/evidence", { data: ev, headers: caregiver })).status()).toBe(403);
  const rv = await page.request.post("/v1/evidence", { data: ev, headers: subject });
  expect(rv.status()).toBe(201);
  const incId = (await rv.json()).incident_id as string;
  // Sujeito não pode reconhecer alerta; cuidador pode (via /care).
  expect((await page.request.post(`/v1/incidents/${incId}/ack`, { headers: subject })).status()).toBe(403);
  expect((await page.request.post(`/v1/incidents/${incId}/check-in`, { data: { response: "need_help" }, headers: subject })).status()).toBe(200);
  expect((await page.request.post(`/v1/incidents/${incId}/receipt`, { headers: caregiver })).status()).toBe(200);
  expect((await page.request.post(`/v1/incidents/${incId}/ack`, { headers: caregiver })).status()).toBe(200);
});

test("página inicial /: avisos de honestidade, passos, privacidade/FAQ e links", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await expect(page.getByText("Não é dispositivo médico").first()).toBeVisible();
  if ((await page.getByTestId("landing-header").count()) > 0) {
    await expect(page.getByText("Como funciona").first()).toBeVisible();
    await expect(page.locator('[data-testid^="how-frame-"]')).toHaveCount(4);
    await expect(page.getByTestId("landing-faq")).toContainText("É dispositivo médico?");
    await expect(page.getByTestId("landing-faq")).toContainText("validade limitada");
    await expect(page.getByTestId("landing-case-1")).toContainText("LIVE");
    await expect(page.getByTestId("landing-case-4")).toContainText("SYNTHETIC");
    await expect(page.getByTestId("landing-tech-footer").getByRole("link", { name: "Benchmark" })).toHaveAttribute("href", "/benchmark");
  } else {
    await expect(page.getByText("não substitui supervisão").first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "Como funciona em 3 passos" })).toBeVisible();
    await expect(page.locator(".fg-steps > li")).toHaveCount(3);
    await expect(page.getByText("Vídeo processado no navegador")).toBeVisible();
    await expect(page.getByText("apenas evidências resumidas")).toBeVisible();
    await expect(page.getByText("validade definida pelo servidor")).toBeVisible();
    await expect(page.getByText("decisão em aberto")).toBeVisible();
    await expect(page.getByRole("link", { name: /Abrir a demonstração/ }).first()).toHaveAttribute("href", "/demo");
    await expect(page.getByRole("link", { name: /benchmark sintético/ }).first()).toHaveAttribute("href", "/benchmark");
    await expect(page.getByTestId("input-mode-badge").filter({ hasText: "LIVE" }).first()).toBeVisible();
    await expect(page.getByTestId("input-mode-badge").filter({ hasText: "REPLAY" }).first()).toBeVisible();
    await expect(page.getByTestId("input-mode-badge").filter({ hasText: "SYNTHETIC" }).first()).toBeVisible();
  }
  // Favicon original servido.
  const fav = await page.request.get("/favicon.svg");
  expect(fav.status()).toBe(200);
});
