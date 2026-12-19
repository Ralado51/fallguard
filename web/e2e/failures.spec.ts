/**
 * Casos de falha do PRD §11/§12: backend fora (/demo e /monitor), evidência tardia visível.
 * Câmera negada, parada de câmera/perda de rastreamento e queda do SSE têm specs próprios
 * (camera-denied.spec.ts, camera-absent.spec.ts, webcam.spec.ts, care.spec.ts).
 * Fixtures SINTÉTICAS: prova de comportamento técnico, não validação em humanos.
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

test("backend fora em /demo: erro visível, nenhuma sessão falsa", async ({ page }) => {
  await page.route("**/v1/demo/sessions", (r) => r.abort());
  await page.goto("/demo");
  await expect(page.getByTestId("demo-error")).toBeVisible();
  await expect(page.getByTestId("demo-error")).toContainText("Não foi possível iniciar a sessão de teste");
  await expect(page.getByTestId("demo-session-id")).toHaveCount(0);
});

test("backend fora em /monitor: FALHA NA ENTREGA visível, sem confirmação falsa", async ({ page }) => {
  const s = await (await page.request.post("/v1/demo/sessions")).json();
  await useSession(page, s);
  await page.route("**/v1/evidence", (r) => r.abort());
  await page.goto("/monitor");
  await page.getByTestId("imu-file").setInputFiles(IMU_SAMPLE);
  const state = page.getByTestId("imu-delivery-state");
  await expect(state).toContainText("FALHA NA ENTREGA", { timeout: 15_000 });
  await expect(state).toHaveAttribute("role", "alert");
  await expect(page.getByTestId("imu-status")).toContainText("Falha ao entregar");
  await expect(state).not.toContainText("aceita");
});

test("evidência tardia/fora de ordem: estado visível na timeline do incidente", async ({ page }) => {
  const s = await (await page.request.post("/v1/demo/sessions")).json();
  const headers = { Authorization: `Bearer ${s.token}` };
  const base = {
    schema_version: "1.0",
    session_id: s.session_id,
    subject_ref: s.subject_ref,
    source: "VISION",
    input_mode: "SYNTHETIC",
    source_id: "synthetic-walk-fall-v1",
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
  const r1 = await page.request.post("/v1/evidence", {
    data: { ...base, event_id: `evt-late-1-${Date.now()}`, sequence: 1, observed_at: new Date().toISOString() },
    headers,
  });
  expect(r1.status()).toBe(201);
  const r2 = await page.request.post("/v1/evidence", {
    data: {
      ...base,
      event_id: `evt-late-0-${Date.now()}`,
      sequence: 0,
      observed_at: new Date(Date.now() - 30_000).toISOString(),
    },
    headers,
  });
  expect(r2.status()).toBe(201);
  const incId = (await r2.json()).incident_id as string;

  await useSession(page, s);
  await page.goto(`/incidents/${incId}`);
  if ((await page.getByTestId("platform-header").count()) > 0) {
    await page.getByTestId("incident-tech-toggle").click();
    await page.getByTestId("incident-timeline-tech-toggle").click();
  }
  await expect(page.getByTestId("evidence-out-of-order")).toHaveText("fora de ordem");
  if ((await page.getByTestId("platform-header").count()) > 0) {
    await expect(page.getByTestId("incident-timeline-tech-body")).toContainText("atraso");
  } else {
    await expect(page.getByTestId("incident-page-timeline")).toContainText("atraso");
  }
});

test("spike: falha de entrega visível quando /v1/evidence está indisponível", async ({ page }) => {
  await page.route("**/v1/evidence", (r) => r.abort());
  await page.goto("/spike.html?delegate=cpu");
  await expect(page.getByTestId("session-info")).toContainText("session-", { timeout: 30_000 });
  await page.getByTestId("spike-tech-toggle").click();
  const btn = page.getByTestId("spike-test-evidence");
  await expect(btn).toContainText("SINTÉTICA");
  await btn.click();
  const delivery = page.getByTestId("delivery").first();
  await expect(delivery).toContainText("FALHA NA ENTREGA");
  await expect(delivery).toContainText("comunicação indisponível");
  await expect(delivery).not.toContainText("recebida pelo servidor");
});

test("spike: evidência SINTÉTICA de teste é aceita quando o backend responde", async ({ page }) => {
  await page.goto("/spike.html?delegate=cpu");
  await expect(page.getByTestId("session-info")).toContainText("session-", { timeout: 30_000 });
  await page.getByTestId("spike-tech-toggle").click();
  await page.getByTestId("spike-test-evidence").click();
  const delivery = page.getByTestId("delivery").first();
  await expect(delivery).toContainText("recebida pelo servidor", { timeout: 10_000 });
  await expect(delivery).toContainText("incidente inc-");
});
