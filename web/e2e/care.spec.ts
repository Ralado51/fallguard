/**
 * /care contra o backend REAL via proxy same-origin (/v1). A evidência é
 * enviada pela API exatamente no formato que o spike envia; a detecção visual
 * ponta a ponta com vídeo humano não é coberta aqui (docs/LIMITATIONS.md).
 */
import { expect, test, type Page } from "@playwright/test";

const SESSION_KEY = "fallguard.demoSession";

async function newSession(page: Page) {
  const r = await page.request.post("/v1/demo/sessions"); // passa pelo proxy do Vite
  expect(r.status()).toBe(201);
  return (await r.json()) as { session_id: string; subject_ref: string; token: string };
}

function evidence(s: { session_id: string; subject_ref: string }, eventId: string) {
  return {
    schema_version: "1.0",
    event_id: eventId,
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
}

async function useSession(page: Page, s: object) {
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(s)] as const);
}

function trackOffOrigin(page: Page) {
  const off: string[] = [];
  page.on("request", (r) => {
    const h = new URL(r.url()).hostname;
    if (h !== "localhost" && h !== "127.0.0.1") off.push(r.url());
  });
  return off;
}

test("sem sessão no navegador: orienta a abrir a captura", async ({ page }) => {
  await page.goto("/care");
  await expect(page.getByTestId("no-session")).toBeVisible();
  await expect(page.getByText("MODO TESTE")).toBeVisible();
});

test("sessão sem incidentes: não afirma que a pessoa está segura", async ({ page }) => {
  await useSession(page, await newSession(page));
  await page.goto("/care");
  await expect(page.getByTestId("no-incidents")).toContainText("não significa que a pessoa está segura");
});

test("evidência candidata → incidente CANDIDATE com timeline no /care", async ({ page }) => {
  const off = trackOffOrigin(page);
  const s = await newSession(page);
  const ev = evidence(s, `evt-e2e-${Date.now()}`);
  const headers = { Authorization: `Bearer ${s.token}` };
  const first = await page.request.post("/v1/evidence", { data: ev, headers });
  expect(first.status()).toBe(201);
  // Reenvio idêntico (retry) não duplica o incidente.
  expect((await page.request.post("/v1/evidence", { data: ev, headers })).status()).toBe(200);

  await useSession(page, s);
  await page.goto("/care");
  await expect(page.getByTestId("incident")).toHaveCount(1);
  await expect(page.getByTestId("incident-status")).toHaveText("CANDIDATE");
  await expect(page.getByTestId("incident")).toContainText("DESCONHECIDA"); // cobertura não implementada
  await expect(page.getByTestId("incident")).toContainText("nenhum alerta enviado");

  await page.getByRole("button", { name: /Ver timeline/ }).click();
  const tl = page.getByTestId("timeline");
  await expect(tl).toContainText("POSSIBLE_POSTURE_TRANSITION");
  await expect(tl).toContainText("vision-rules-v1");
  await expect(tl).toContainText("→ CANDIDATE");
  await expect(tl).toContainText("hip_drop_torso");
  expect(off).toEqual([]);
});

test("backend indisponível: mostra falha de comunicação, nunca lista vazia", async ({ page }) => {
  await useSession(page, await newSession(page));
  await page.route("**/v1/incidents", (r) => r.abort());
  await page.goto("/care");
  await expect(page.getByTestId("comm-error")).toContainText("Comunicação indisponível");
  await expect(page.getByTestId("no-incidents")).toHaveCount(0);
});

test("outra sessão não vê o incidente (RF25)", async ({ page }) => {
  const a = await newSession(page);
  await page.request.post("/v1/evidence", {
    data: evidence(a, `evt-iso-${Date.now()}`),
    headers: { Authorization: `Bearer ${a.token}` },
  });
  await useSession(page, await newSession(page)); // sessão B
  await page.goto("/care");
  await expect(page.getByTestId("no-incidents")).toBeVisible();
});

test("spike cria a sessão de demo no backend e a compartilha com /care", async ({ page }) => {
  await page.goto("/spike.html?delegate=cpu");
  await expect(page.getByTestId("session-info")).toContainText("session-", { timeout: 30_000 });
  const stored = await page.evaluate((k) => localStorage.getItem(k), SESSION_KEY);
  expect(JSON.parse(stored!).token).toBeTruthy();
  await page.goto("/care");
  await expect(page.getByTestId("no-incidents")).toBeVisible();
});
