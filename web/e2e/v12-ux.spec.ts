/**
 * v1.2 (VITE_V12_UX=1): cobertura por dispositivo no /care, eventos v1.2 com fonte e
 * dispositivo, e rótulo de resumo — "gerado por IA" só com kind AI_GENERATED; com o
 * provedor desligado/sem chave o fallback determinístico é destacado.
 * Entrada SINTÉTICA; flags FG_V12_AGENTS/FG_LLM_ENABLED ligadas só no servidor de teste.
 */
import { expect, test } from "@playwright/test";

const SESSION_KEY = "fallguard.demoSession";

test("v1.2 UX: cobertura por dispositivo, evento v1.2 na linha do tempo e fallback determinístico", async ({
  page,
  request,
}) => {
  const s = await (await request.post("/v1/demo/sessions")).json();
  const auth = { Authorization: `Bearer ${s.token}` };
  const now = new Date().toISOString();

  const hb = await request.post("/v1/v2/coverage/heartbeat", {
    headers: auth,
    data: {
      schema_version: "2.0",
      session_id: s.session_id,
      device_id: "galaxy-e2e",
      device_kind: "PHONE_ANDROID",
      body_position: "POCKET",
      sensors: [
        { sensor: "ACCEL", available: true, sampling_effective_hz: 50 },
        { sensor: "BARO", available: false, sampling_effective_hz: null },
      ],
      clock_state: "UNSYNCED",
      sent_at: now,
      sequence: 1,
      active: true,
      quality: { state: "VALID", reasons: [] },
    },
  });
  expect(hb.status()).toBe(200);

  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(s)] as const);
  await page.goto("/care");
  const platform = (await page.getByTestId("platform-header").count()) > 0;
  if (platform) await page.getByTestId("care-tech-toggle").click();
  const dc = page.getByTestId("device-coverage");
  await expect(dc).toBeVisible();
  await expect(dc.getByTestId("device-coverage-aggregate")).toHaveAttribute("data-aggregate", "AVAILABLE");
  await expect(dc.getByTestId("device-coverage-aggregate")).toHaveText("Disponível");
  await expect(dc).toContainText("galaxy-e2e");
  await expect(dc.getByTestId("device-coverage-state-ACCEL")).toHaveAttribute("data-state", "AVAILABLE");
  await expect(dc.getByTestId("device-coverage-state-ACCEL")).toHaveText("Disponível");
  await expect(dc.getByTestId("device-coverage-state-BARO")).toHaveAttribute("data-state", "NOT_SUPPORTED");
  await expect(dc.getByTestId("device-coverage-state-BARO")).toHaveText("Não suportado");
  await expect(dc.getByTestId("last-heartbeat")).toContainText("galaxy-e2e");
  await expect(dc.getByTestId("last-heartbeat")).toContainText("último heartbeat");
  await expect(dc).toContainText("coverage-rules-v2");

  const ev = await request.post("/v1/v2/evidence", {
    headers: auth,
    data: {
      schema_version: "2.0",
      event_id: `evt-e2e-${Date.now()}`,
      session_id: s.session_id,
      subject_ref: s.subject_ref,
      device_id: "galaxy-e2e",
      device_kind: "PHONE_ANDROID",
      body_position: "POCKET",
      source: "IMU",
      input_mode: "SYNTHETIC",
      source_id: "e2e-imu-v2",
      observed_at: new Date().toISOString(),
      sequence: 1,
      clock_state: "UNSYNCED",
      clock_sync: { state: "UNSYNCED", source: "NONE" },
      capabilities: [
        { sensor: "ACCEL", available: true, sampling_effective_hz: 50 },
        { sensor: "GYRO", available: true, sampling_effective_hz: 50 },
        { sensor: "BARO", available: false },
      ],
      sampling_effective_hz: 50,
      quality: { state: "VALID", reasons: [] },
      kind: "POSSIBLE_IMPACT",
      features: {
        boot_id: "boot-e2e",
        clock_state: "UNSYNCED",
        window_s: 1.5,
        sample_rate_hz: 50,
        accel_unit: "g",
        peak_accel_g: 4.1,
        free_fall_s: 0.24,
        post_impact_still_s: 1.1,
        orientation_change_deg: 75.0,
      },
      detector_version: "imu-rules-v1",
      provenance: { mode: "SYNTHETIC", ref: "fixture-e2e-v2", hardware_verified: false },
    },
  });
  expect(ev.status()).toBe(201);

  // Evento v1.2 chega pelo SSE com fonte/dispositivo.
  await expect(page.getByTestId("v2-events")).toContainText("galaxy-e2e", { timeout: 15_000 });
  await expect(page.getByTestId("v2-event-item").first()).toContainText("POSSIBLE_IMPACT");

  // Incidente criado e resumo: provedor LLM sem chave → fallback destacado, sem rótulo de IA.
  await expect(page.getByTestId("incident")).toHaveCount(1);
  if (platform) {
    await page.getByTestId("incident-page-link").click();
    await expect(page).toHaveURL(/\/incidents\//);
    await page.getByTestId("incident-tech-toggle").click();
    const card = page.getByTestId("incident-summary");
    await expect(card.getByTestId("incident-summary-label")).toHaveText("Resumo determinístico (não é IA)");
    await expect(card.getByTestId("incident-summary-fallback")).toBeVisible();
    await expect(card).not.toContainText("gerado por IA");
  } else {
    await page.getByRole("button", { name: /Ver timeline/ }).click();
    const card = page.getByTestId("care-summary");
    await expect(card.getByTestId("care-summary-label")).toHaveText("Resumo determinístico (não é IA)");
    await expect(card.getByTestId("care-summary-fallback")).toBeVisible();
    await expect(card).not.toContainText("gerado por IA");
  }
});

test("v1.2 UX: último heartbeat por dispositivo/sensor (ou nenhum nesta sessão)", async ({ page, request }) => {
  const s = await (await request.post("/v1/demo/sessions")).json();
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(s)] as const);
  await page.goto("/care");
  const platform = (await page.getByTestId("platform-header").count()) > 0;
  if (platform) await page.getByTestId("care-tech-toggle").click();
  const dc = page.getByTestId("device-coverage");
  await expect(dc).toBeVisible();
  await expect(dc.getByTestId("last-heartbeat")).toContainText("Nenhum heartbeat nesta sessão.");

  // Com heartbeat v2, mostra o último heartbeat por dispositivo/sensor.
  const hb = await request.post("/v1/v2/coverage/heartbeat", {
    headers: { Authorization: `Bearer ${s.token}` },
    data: {
      schema_version: "2.0",
      session_id: s.session_id,
      device_id: "placa-e2e",
      device_kind: "ESP32_C3_MPU6050",
      body_position: "TRUNK",
      sensors: [
        { sensor: "ACCEL", available: true, sampling_effective_hz: 50 },
        { sensor: "GYRO", available: true, sampling_effective_hz: 50 },
      ],
      clock_state: "SYNCED",
      sent_at: new Date().toISOString(),
      sequence: 1,
      active: true,
      quality: { state: "VALID", reasons: [] },
    },
  });
  expect(hb.status()).toBe(200);
  await page.reload();
  if (platform) await page.getByTestId("care-tech-toggle").click();
  await expect(dc.getByTestId("last-heartbeat")).toContainText("placa-e2e");
  await expect(dc.getByTestId("last-heartbeat")).toContainText("ACCEL");
  await expect(dc.getByTestId("last-heartbeat")).toContainText("GYRO");
  await expect(dc.getByTestId("last-heartbeat")).toContainText("último heartbeat");
  await expect(dc.getByTestId("last-heartbeat")).not.toContainText("Nenhum heartbeat");
});

test("v1.2 UX: painel principal reflete cobertura v2 agregada e atualiza ao vivo (SSE) em pt-BR e en", async ({
  page,
  request,
}) => {
  const s = await (await request.post("/v1/demo/sessions")).json();
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(s)] as const);
  const hbBody = (active: boolean, sequence: number) => ({
    schema_version: "2.0",
    session_id: s.session_id,
    device_id: "placa-sse",
    device_kind: "ESP32_C3_MPU6050",
    body_position: "TRUNK",
    sensors: [
      { sensor: "ACCEL", available: true, sampling_effective_hz: 50 },
      { sensor: "GYRO", available: true, sampling_effective_hz: 50 },
    ],
    clock_state: "SYNCED",
    sent_at: new Date().toISOString(),
    sequence,
    active,
    quality: { state: "VALID", reasons: [] },
  });
  const auth = { Authorization: `Bearer ${s.token}` };

  await page.goto("/care");
  await expect(page.getByTestId("conn-state")).toContainText("Painel conectado ao servidor");
  if ((await page.getByTestId("platform-header").count()) > 0) await page.getByTestId("care-tech-toggle").click();
  const agg = page.getByTestId("coverage-v2-aggregate");
  await expect(agg).toHaveAttribute("data-aggregate", "NO_COVERAGE");
  await expect(page.getByTestId("no-coverage")).toContainText("SEM COBERTURA");
  await expect(page.getByTestId("coverage-v2-no-signal")).toContainText("Ausência de sinal nunca significa");
  await expect(page.getByTestId("care-state-sentence")).toContainText("Sem monitoramento");
  await expect(page.getByTestId("care-state-sentence")).toContainText("NÃO significa que a pessoa está segura");

  // Heartbeat v2 AVAILABLE chega pelo SSE: painel principal atualiza sem F5.
  expect((await request.post("/v1/v2/coverage/heartbeat", { headers: auth, data: hbBody(true, 1) })).status()).toBe(200);
  await expect(agg).toHaveAttribute("data-aggregate", "AVAILABLE", { timeout: 10_000 });
  await expect(agg).toContainText("Disponível");
  await expect(page.getByTestId("no-coverage")).toHaveCount(0);
  await expect(page.getByTestId("coverage-v2-ACCEL-state")).toHaveText("Disponível");
  await expect(page.getByTestId("coverage-v2-GYRO-state")).toHaveText("Disponível");
  await expect(page.getByTestId("coverage-v2-ACCEL-ago")).toContainText("agora há pouco");

  // EN
  await page.getByTestId("language-switcher").selectOption("en");
  await expect(page.getByTestId("coverage-v2-aggregate")).toContainText("v1.2 aggregate coverage");
  await expect(page.getByTestId("coverage-v2-aggregate")).toContainText("Available");
  await expect(page.getByTestId("coverage-v2-ACCEL-state")).toHaveText("Available");
  await expect(page.getByTestId("coverage-v2-no-signal")).toContainText("Absence of signal never means the person is safe");
  await expect(page.getByTestId("care-state-sentence")).toContainText("Sensors active");

  // Heartbeat v2 inativo → NO_COVERAGE ao vivo (sem F5), em EN.
  expect((await request.post("/v1/v2/coverage/heartbeat", { headers: auth, data: hbBody(false, 2) })).status()).toBe(200);
  await expect(agg).toHaveAttribute("data-aggregate", "NO_COVERAGE", { timeout: 10_000 });
  await expect(agg).toContainText("No coverage");
  await expect(page.getByTestId("no-coverage")).toContainText("NO COVERAGE");
  await expect(page.getByTestId("coverage-v2-ACCEL-state")).toHaveText("Unavailable");
  await expect(page.getByTestId("coverage-v2-no-signal")).toContainText("never means the person is safe");
  await expect(page.getByTestId("care-state-sentence")).toContainText("No monitoring");
  await expect(page.getByTestId("care-state-sentence")).toContainText("does NOT mean the person is safe");

  // Volta a pt-BR
  await page.getByTestId("language-switcher").selectOption("pt-BR");
  await expect(page.getByTestId("coverage-v2-aggregate")).toContainText("Sem cobertura");
  await expect(page.getByTestId("no-coverage")).toContainText("SEM COBERTURA");
  await expect(page.getByTestId("coverage-v2-ACCEL-state")).toHaveText("Indisponível");
});
