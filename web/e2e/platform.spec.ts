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
    ? { title: "Ms. Cleusa's Diary", helpTitle: "Ms. Cleusa asked for help (test)", ack: "I saw the alert", acked: "Alert acknowledged", resolveOpen: "Resolved", resolve: "Record resolution", resolved: "Resolved", footer: "Prototype · test data · does not replace 192.", person: "team test data" }
    : { title: "Diário da Dona Cleusa", helpTitle: "Dona Cleusa pediu ajuda (teste)", ack: "Vi o alerta", acked: "Alerta reconhecido", resolveOpen: "Resolvido", resolve: "Registrar resolução", resolved: "Resolvido", footer: "Protótipo · dados de teste · não substitui o 192.", person: "dados de testes da equipe" };
  await expect(page.getByRole("heading", { name: L.title })).toBeVisible();
  await expect(page.getByTestId("platform-person-note")).toHaveText(L.person);
  await expect(page.getByTestId("platform-header")).toBeVisible();
  await expect(page.getByTestId("platform-test-banner")).toContainText(lang === "en" ? "TEST MODE" : "MODO TESTE");
  await page.getByTestId("switch-session").click();
  await expect(page.getByTestId("session-valid-until")).toContainText(lang === "en" ? "Valid until" : "Válida até");
  await page.getByTestId("switch-session").click();
  await expect(page.getByTestId("diary")).toBeVisible();
  await expect(page.getByTestId("diary-empty")).toBeVisible();
  // Alerta de teste (pedido manual) → "Vi o alerta" → "Resolvido" (abre motivo em linha própria) → aparece no dia de hoje.
  await page.getByTestId("manual-help").click();
  await expect(page.getByTestId("active-alert")).toBeVisible();
  await expect(page.getByTestId("active-alert")).toContainText(L.helpTitle);
  await expect(page.getByTestId("diary-entry").first()).toBeVisible();
  const ack = page.getByTestId("ack-button");
  await expect(ack).toBeVisible({ timeout: 10_000 });
  await expect(ack).toHaveText(L.ack);
  await ack.click();
  await expect(page.getByTestId("active-alert")).toContainText(L.acked);
  // "Resolvido" abre o campo de motivo em linha própria; o envio é o botão de confirmar.
  await expect(page.getByTestId("resolve-reason")).toHaveCount(0);
  await page.getByTestId("resolve-button").click();
  await expect(page.getByTestId("resolve-button")).toHaveText(L.resolveOpen);
  await page.getByTestId("resolve-reason").fill("teste e2e");
  await page.getByTestId("resolve-confirm").click();
  await expect(page.getByTestId("active-alert")).toHaveCount(0);
  const today = await page.getByTestId("diary-entry").first();
  await expect(today).toContainText(L.resolved);
  await expect(page.getByTestId("diary-empty")).toHaveCount(0);
  // Filtros como chips: Todos · Quedas (vermelho) · Pedido de ajuda (âmbar) · Sem cobertura (cinza).
  await expect(page.getByTestId("diary-filter-all")).toContainText("1");
  await expect(page.getByTestId("diary-filter-help")).toContainText("1");
  await expect(page.getByTestId("diary-filter-alerts")).toContainText("0");
  await expect(page.getByTestId("diary-filter-nocov")).toBeVisible();
  await expect(page.getByTestId(`diary-day-${new Date().toLocaleDateString("sv-SE")}`)).toContainText("1");
  await page.getByTestId("diary-filter-alerts").click();
  await expect(page.getByTestId("diary-entry")).toHaveCount(0);
  await page.getByTestId("diary-filter-help").click();
  await expect(page.getByTestId("diary-entry").first()).toBeVisible();
  await page.getByTestId("diary-filter-all").click();
  await expect(page.getByTestId("diary-entry").first()).toBeVisible();
  await page.getByTestId("diary-view-timeline").click();
  await expect(page.getByTestId("diary-entries")).toBeVisible();
  // Página do incidente: ciclo e estado.
  await today.getByRole("link").click();
  await expect(page).toHaveURL(/\/incidents\//);
  await expect(page.getByTestId("incident-cycle")).toBeVisible();
  await expect(page.getByTestId("cycle-resolved")).toHaveAttribute("data-reached", "true");
  await expect(page.getByTestId("platform-footer")).toContainText(L.footer);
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

test("rc21 /care: detalhes do aviso abaixo dos botões, plural PT/EN e regra de mobilidade em detalhes", async ({ page, request }) => {
  const s = await (await request.post("/v1/demo/sessions")).json();
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(s)] as const);
  await page.goto("/care");
  await expect(page.getByTestId("diary")).toBeVisible();

  // 1 pedido de ajuda → 1 alerta (singular) no cartão do dia e no resumo da semana.
  await page.getByTestId("manual-help").click();
  const alert = page.getByTestId("active-alert");
  await expect(alert).toBeVisible();
  await expect(page.getByTestId("notification-status")).toContainText("Aviso por e-mail:");
  const today = new Date().toLocaleDateString("sv-SE");
  const dayCard = page.getByTestId(`diary-day-${today}`);
  await expect(dayCard).toContainText("alerta");
  await expect(dayCard).not.toContainText("alertas");
  await expect(page.getByTestId("diary-week-caption")).toContainText("1 alerta e 0 períodos sem cobertura na semana");

  // "Ver detalhes técnicos" do aviso fica abaixo dos botões "Vi o alerta"/"Resolvido".
  const ack = page.getByTestId("ack-button");
  const resolveBtn = page.getByTestId("resolve-button");
  await expect(ack).toBeVisible({ timeout: 10_000 });
  const techToggle = alert.getByTestId("notification-tech-toggle");
  await expect(techToggle).toBeVisible();
  const [ackBox, resolveBox, techBox] = await Promise.all([ack.boundingBox(), resolveBtn.boundingBox(), techToggle.boundingBox()]);
  expect(techBox!.y).toBeGreaterThan(ackBox!.y);
  expect(techBox!.y).toBeGreaterThan(resolveBox!.y);
  // Motivo técnico só dentro dos detalhes do aviso.
  await expect(alert.getByTestId("notification-tech-body")).toBeHidden();
  await techToggle.click();
  await expect(alert.getByTestId("notification-tech-body")).toContainText("SIMULATED");

  // 2 pedidos → plural no cartão do dia e na semana (PT) e em EN (segundo pedido pelo menu).
  await page.getByTestId("switch-session").click();
  await page.getByTestId("menu-manual-help").click();
  await expect(page.getByTestId("active-alert")).toContainText("Dona Cleusa pediu ajuda (teste)");
  // (o segundo pedido cria outro incidente; o cartão do dia passa a 2)
  await expect(page.getByTestId("diary-entry")).toHaveCount(2);
  await expect(dayCard).toContainText("alertas");
  await expect(page.getByTestId("diary-week-caption")).toContainText("2 alertas e 0 períodos sem cobertura na semana");
  await page.getByTestId("language-switcher").selectOption("en");
  await expect(page.getByTestId("diary-week-caption")).toContainText("2 alerts and 0 no-coverage periods this week");
  await expect(page.getByTestId(`diary-day-${today}`)).toContainText("alerts");

  // Regra de mobilidade só em Ver detalhes técnicos do cartão.
  const card = page.getByTestId("mobility-card");
  const rule = card.getByTestId("mobility-card-rule");
  await expect(rule).toBeHidden();
  await card.getByTestId("mobility-card-tech-toggle").click();
  await expect(rule).toBeVisible();
  await expect(rule).toContainText("mobility-rules-v1");
});
