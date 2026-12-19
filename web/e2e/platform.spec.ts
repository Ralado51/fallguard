/** Plataforma v1.2 (VITE_V12_UX=1): jornada do Diário, alerta de teste, sensores e header. */
import { expect, test } from "@playwright/test";

const SESSION_KEY = "fallguard.demoSession";

async function journey(page: import("@playwright/test").Page, request: import("@playwright/test").APIRequestContext, lang: "pt" | "en") {
  const s = await (await request.post("/v1/demo/sessions")).json();
  await page.addInitScript(([k, v, l]) => {
    localStorage.setItem(k, v);
    localStorage.setItem("fallguard.lang", l);
  }, [SESSION_KEY, JSON.stringify(s), lang === "en" ? "en" : "pt-BR"] as const);
  await page.goto("/care");
  const L = lang === "en"
    ? { title: "Diary of the accompanied person (fictitious)", help: "Ask for help (test, no sensors)", ack: "Acknowledge alert", resolve: "Record resolution", placeholder: "Resolution reason (test)", resolved: "Resolved" }
    : { title: "Diário da pessoa acompanhada (fictícia)", help: "Pedir ajuda (teste, sem sensores)", ack: "Reconhecer alerta", resolve: "Registrar resolução", placeholder: "Motivo da resolução (teste)", resolved: "Resolvido" };
  await expect(page.getByRole("heading", { name: L.title })).toBeVisible();
  await expect(page.getByTestId("platform-header")).toBeVisible();
  await page.getByTestId("switch-session").click();
  await expect(page.getByTestId("session-valid-until")).toContainText(lang === "en" ? "Valid until" : "Válida até");
  await page.getByTestId("switch-session").click();
  await expect(page.getByTestId("diary")).toBeVisible();
  await expect(page.getByTestId("diary-empty")).toBeVisible();
  // Alerta de teste (pedido manual) → Reconhecer → Resolver → aparece no dia de hoje.
  await page.getByTestId("manual-help").click();
  await expect(page.getByTestId("active-alert")).toBeVisible();
  await expect(page.getByTestId("active-alert")).toContainText(lang === "en" ? "Help request (test) · awaiting someone to acknowledge" : "Pedido de ajuda (teste) · aguardando alguém reconhecer");
  await expect(page.getByTestId("diary-entry").first()).toBeVisible();
  await expect(page.getByTestId("ack-button")).toBeVisible({ timeout: 10_000 });
  await page.getByTestId("ack-button").click();
  await expect(page.getByTestId("active-alert")).toContainText(lang === "en" ? "Acknowledged · awaiting resolution" : "Reconhecido · aguardando resolução");
  await page.getByTestId("resolve-reason").fill("teste e2e");
  await page.getByTestId("resolve-button").click();
  await expect(page.getByTestId("active-alert")).toHaveCount(0);
  const today = await page.getByTestId("diary-entry").first();
  await expect(today).toContainText(L.resolved);
  await expect(page.getByTestId("diary-empty")).toHaveCount(0);
  // Filtros e contagem real.
  // Pedido de ajuda conta como alerta no filtro e no cartão do dia (mesma fonte).
  await expect(page.getByTestId("diary-filter-help")).toContainText("1");
  await expect(page.getByTestId("diary-filter-alerts")).toContainText("1");
  await expect(page.getByTestId(`diary-day-${new Date().toLocaleDateString("sv-SE")}`)).toContainText("1");
  await page.getByTestId("diary-filter-alerts").click();
  await expect(page.getByTestId("diary-entry").first()).toBeVisible();
  await page.getByTestId("diary-filter-help").click();
  await expect(page.getByTestId("diary-entry").first()).toBeVisible();
  await page.getByTestId("diary-view-timeline").click();
  await expect(page.getByTestId("diary-entries")).toBeVisible();
  // Página do incidente: ciclo e estado.
  await today.getByRole("link").click();
  await expect(page).toHaveURL(/\/incidents\//);
  await expect(page.getByTestId("incident-cycle")).toBeVisible();
  await expect(page.getByTestId("cycle-resolved")).toHaveAttribute("data-reached", "true");
  await expect(page.getByTestId("platform-footer")).toContainText(lang === "en" ? "Test data. Does not replace 192." : "Dados de teste. Não substitui o 192.");
}

test("plataforma pt-BR: Entrar → Diário → alerta de teste → Reconhecer → Resolver → aparece no dia de hoje", async ({ page, request }) => {
  await journey(page, request, "pt");
});

test("plataforma en: mesma jornada em inglês", async ({ page, request }) => {
  await journey(page, request, "en");
});

test("plataforma: header Sensores abre modal com estado por aparelho e página /sensors", async ({ page, request }) => {
  const s = await (await request.post("/v1/demo/sessions")).json();
  const auth = { Authorization: `Bearer ${s.token}` };
  const hb = await request.post("/v1/v2/coverage/heartbeat", {
    headers: auth,
    data: {
      schema_version: "2.0", session_id: s.session_id, device_id: "esp32-edge-01", device_kind: "ESP32_C3_MPU6050", body_position: "TRUNK",
      sensors: [{ sensor: "ACCEL", available: true, sampling_effective_hz: 50 }, { sensor: "GYRO", available: true, sampling_effective_hz: 50 }, { sensor: "BARO", available: false, sampling_effective_hz: null }],
      clock_state: "SYNCED", sent_at: new Date().toISOString(), sequence: 1, active: true, quality: { state: "VALID", reasons: [] },
    },
  });
  expect(hb.status()).toBe(200);
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(s)] as const);
  await page.goto("/care");
  const sensorBtn = page.getByTestId("platform-header").getByTestId("sensor-modal-open");
  await expect(sensorBtn).toContainText("Sensores");
  await sensorBtn.click();
  const dialog = page.getByTestId("sensor-modal-dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId("sensor-modal-devices")).toContainText("FallGuard Edge");
  await expect(dialog.getByTestId("sensor-modal-valid-until")).toContainText("Válida até");
  await page.keyboard.press("Escape");
  await page.getByTestId("switch-session").click();
  await expect(page.getByTestId("session-valid-until")).toContainText("Válida até");
  await page.getByTestId("switch-session").click();
  await page.goto("/sensors");
  await expect(page.getByRole("heading", { name: "Sensores" })).toBeVisible();
  const card = page.getByTestId("sensor-card-ESP32_C3_MPU6050");
  await expect(card).toContainText("FallGuard Edge");
  await expect(card).toContainText("Disponível");
  await expect(card).toContainText("Simular no celular");
  await expect(card.getByTestId("sensor-tech-ESP32_C3_MPU6050-toggle")).toHaveAttribute("aria-expanded", "false");
  await card.getByTestId("sensor-tech-ESP32_C3_MPU6050-toggle").click();
  await expect(card.getByTestId("sensor-tech-ESP32_C3_MPU6050-body")).toContainText("esp32-edge-01");
  await expect(card.getByTestId("sensor-tech-ESP32_C3_MPU6050-body")).toContainText("BARO");
});

test("plataforma mobile 390px sem overflow em /care, /sensors e /incidents", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const s = await (await request.post("/v1/demo/sessions")).json();
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(s)] as const);
  await page.goto("/care");
  const inc = await (await request.post("/v1/incidents/manual", { headers: { Authorization: `Bearer ${s.token}` }, data: { reason: "mobile" } })).json();
  await expect(page.getByTestId("diary")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  await page.goto("/sensors");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  await page.goto(`/incidents/${inc.incident_id}`);
  await expect(page.getByTestId("incident-cycle")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});
