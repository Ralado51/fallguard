/**
 * Página /capture.html (captura web v1.2) — E2E com sensor SIMULADO marcado SYNTHETIC.
 *
 * Requer o backend com FG_V12_AGENTS=1 (endpoints /v1/v2/evidence, /v1/v2/coverage/heartbeat,
 * /v1/v2/coverage). Com a flag desligada o teste FALHA (não é pulado): dependência ausente é
 * falha. Nenhum sensor real de celular é exercitado aqui (ver docs/LIMITATIONS.md).
 */
import { expect, test } from "@playwright/test";

const DEVICE_ID = "e2e-web-capture-phone";

test("captura SYNTHETIC envia envelope v2, heartbeat e mostra fila entregue e cobertura", async ({ page }) => {
  const sessRes = await page.request.post("/v1/demo/sessions");
  expect(sessRes.status()).toBe(201);
  const session = (await sessRes.json()) as { session_id: string; subject_ref: string; token: string };

  // Sem requisições fora da própria origem (CSP connect-src 'self').
  const offOrigin: string[] = [];
  page.on("request", (r) => {
    const u = new URL(r.url());
    const local = ["localhost", "127.0.0.1"].includes(u.hostname) || ["blob:", "data:"].includes(u.protocol);
    if (!local) offOrigin.push(r.url());
  });

  await page.goto("/capture.html");
  await page.getByTestId("capture-advanced-toggle").click();
  await expect(page.getByTestId("capture-warnings")).toContainText(/não é dispositivo médico/i);
  await expect(page.getByTestId("capture-warnings")).toContainText("primeiro plano");

  await page.getByTestId("capture-session-id").fill(session.session_id);
  await page.getByTestId("capture-subject-ref").fill(session.subject_ref);
  await page.getByTestId("capture-token").fill(session.token);
  await page.getByTestId("capture-device-id").fill(DEVICE_ID);
  await page.getByTestId("capture-body-position").selectOption("POCKET");

  await page.getByTestId("capture-simulate").click();

  // Rótulo SYNTHETIC explícito e fonte simulada.
  await expect(page.getByTestId("capture-state-card")).toContainText("Monitorando · nenhum impacto agora · isso não garante que está tudo bem");
  await expect(page.getByTestId("capture-mode-badge")).toContainText("SYNTHETIC");
  await expect(page.getByTestId("capture-sensor-source")).toContainText("Simulador SYNTHETIC");

  // Taxa efetiva > 0 e pelo menos um envelope gerado.
  await expect
    .poll(async () => Number.parseFloat((await page.getByTestId("capture-hz").innerText()).trim()), { timeout: 15_000 })
    .toBeGreaterThan(0);
  await expect
    .poll(async () => Number((await page.getByTestId("capture-sent").innerText()).trim()), { timeout: 15_000 })
    .toBeGreaterThanOrEqual(1);

  // Fila confirma entrega só após resposta do servidor.
  await expect(page.getByTestId("capture-queue-counts")).toContainText(/entregues:\s*[1-9]/, { timeout: 15_000 });
  await expect(page.getByTestId("capture-queue-item").first()).toContainText("delivered");

  // O envelope chegou ao backend v2 e virou incidente para a sessão.
  await expect
    .poll(
      async () => {
        const r = await page.request.get("/v1/incidents", {
          headers: { Authorization: `Bearer ${session.token}` },
        });
        if (!r.ok()) return 0;
        const list = (await r.json()) as unknown[];
        return Array.isArray(list) ? list.length : 0;
      },
      { timeout: 30_000 },
    )
    .toBeGreaterThanOrEqual(1);

  // Cobertura v2 por dispositivo/sensor/posição disponível via API e na página.
  await expect
    .poll(
      async () => {
        const r = await page.request.get("/v1/v2/coverage", {
          headers: { Authorization: `Bearer ${session.token}` },
        });
        if (!r.ok()) return "";
        const body = (await r.json()) as { coverage?: Array<{ device_id: string; sensor: string; state: string }> };
        const entry = body.coverage?.find((c) => c.device_id === DEVICE_ID && c.sensor === "ACCEL");
        return entry?.state ?? "";
      },
      { timeout: 30_000 },
    )
    .toBe("AVAILABLE");

  await expect
    .poll(async () => (await page.getByTestId("capture-coverage-aggregate").innerText()).trim(), { timeout: 15_000 })
    .not.toBe("—");
  await expect(
    page.getByTestId("capture-coverage-row").filter({ hasText: DEVICE_ID }).filter({ hasText: "ACCEL" }),
  ).toContainText("AVAILABLE");

  await page.getByTestId("capture-stop").click();
  await expect(page.getByTestId("capture-stop")).toBeDisabled();

  // Sem chamadas externas e o token não é persistido pela página de captura.
  expect(offOrigin).toEqual([]);
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
  expect(stored).not.toContain(session.token);
});

test("sem sensores de movimento a página informa indisponibilidade e não inicia LIVE", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "Accelerometer", { value: undefined, configurable: true });
    Object.defineProperty(window, "DeviceMotionEvent", { value: undefined, configurable: true });
  });
  await page.goto("/capture.html");
  await page.getByTestId("capture-advanced-toggle").click();
  await page.getByTestId("capture-session-id").fill("session-unavail");
  await page.getByTestId("capture-subject-ref").fill("subject-demo");
  await page.getByTestId("capture-token").fill("token-x");
  await page.getByTestId("capture-start-live").click();
  await expect(page.getByTestId("capture-sensor-error")).toContainText("indisponíveis");
  await expect(page.getByTestId("capture-sensor-source")).toHaveText("—");
});

test("captura SYNTHETIC caminhando envia janela de mobilidade e o Diário atualiza por SSE", async ({ page, context }) => {
  const sessRes = await page.request.post("/v1/demo/sessions");
  expect(sessRes.status()).toBe(201);
  const session = (await sessRes.json()) as {
    session_id: string;
    subject_ref: string;
    token: string;
    caregiver_token: string;
  };
  const careAuth = { Authorization: `Bearer ${session.caregiver_token}` };

  // Diário aberto antes da captura: o cartão deve atualizar por SSE, sem recarregar.
  const care = await context.newPage();
  await care.addInitScript(([k, v]) => localStorage.setItem(k, v), ["fallguard.demoSession", JSON.stringify(session)] as const);
  await care.goto("/care");
  await expect(care.getByTestId("mobility-card")).toBeVisible();
  await expect(care.getByTestId("mobility-card")).toContainText("Atividade e mobilidade (experimental)");
  await expect(care.getByTestId("mobility-card")).toContainText("candidato · sem uso clínico");
  await expect(care.getByTestId("conn-state")).toContainText("Painel conectado ao servidor");

  await page.goto("/capture.html");
  await page.getByTestId("capture-advanced-toggle").click();
  await page.getByTestId("capture-session-id").fill(session.session_id);
  await page.getByTestId("capture-subject-ref").fill(session.subject_ref);
  await page.getByTestId("capture-token").fill(session.token);
  await page.getByTestId("capture-device-id").fill(DEVICE_ID);
  await page.getByTestId("capture-body-position").selectOption("POCKET");

  const firstWindow = page.waitForResponse(
    (r) => r.url().includes("/v1/v2/mobility/analyze") && r.request().method() === "POST",
    { timeout: 25_000 },
  );
  await page.getByTestId("capture-simulate").click();
  const resp = await firstWindow;
  expect(resp.status()).toBe(200);
  const reqBody = resp.request().postDataJSON() as Record<string, unknown>;
  expect(reqBody.device_kind).toBe("PHONE_ANDROID");
  expect(reqBody.body_position).toBe("POCKET");
  expect(reqBody.input_mode).toBe("SYNTHETIC");
  expect(reqBody.provenance).toEqual({
    mode: "SYNTHETIC",
    ref: "web-capture-browser-sensors-v1",
    hardware_verified: false,
  });
  expect(Array.isArray(reqBody.capabilities)).toBe(true);
  expect((reqBody.samples as unknown[]).length).toBeGreaterThanOrEqual(10);
  expect((reqBody.samples as unknown[]).length).toBeLessThanOrEqual(1200);
  expect((reqBody.refs as string[]).length).toBeGreaterThanOrEqual(1);
  expect((reqBody.refs as string[]).length).toBeLessThanOrEqual(16);
  expect(typeof reqBody.clock_state).toBe("string");
  expect(typeof reqBody.observed_at).toBe("string");
  const apiBody = (await resp.json()) as { rule_version: string; events: Array<{ status: string; event_id: string }> };
  expect(apiBody.rule_version).toBe("mobility-rules-v1");
  expect(apiBody.events.length).toBeGreaterThanOrEqual(1);
  expect(apiBody.events.every((e) => e.status === "accepted" && e.event_id.startsWith("mob-"))).toBe(true);
  const firstIds = new Set(apiBody.events.map((e) => e.event_id));

  // Evidência da API: janela de marcha candidata persistida para a sessão.
  await expect
    .poll(async () => {
      const r = await page.request.get("/v1/v2/mobility/trends", { headers: careAuth });
      if (!r.ok()) return 0;
      const body = (await r.json()) as { windows?: Array<{ features?: { steps_candidate?: number } }> };
      return body.windows?.length ?? 0;
    }, { timeout: 10_000 })
    .toBeGreaterThanOrEqual(1);
  const trends = (await (await page.request.get("/v1/v2/mobility/trends", { headers: careAuth })).json()) as {
    windows: Array<{ device_id: string; input_mode: string; features: { steps_candidate: number; cadence_spm: number } }>;
  };
  expect(trends.windows[0].device_id).toBe(DEVICE_ID);
  expect(trends.windows[0].input_mode).toBe("SYNTHETIC");
  expect(trends.windows[0].features.steps_candidate).toBeGreaterThanOrEqual(1);
  expect(trends.windows[0].features.cadence_spm).toBeGreaterThan(0);

  // O cartão no Diário mostra GAIT_WINDOW_SUMMARY e ACTIVITY_SEGMENT com selo SYNTHETIC, sem F5.
  const card = care.getByTestId("mobility-card");
  await expect(card).toContainText("GAIT_WINDOW_SUMMARY", { timeout: 15_000 });
  await expect(card).toContainText("ACTIVITY_SEGMENT", { timeout: 15_000 });
  await expect(card).toContainText("SYNTHETIC");
  await expect(card).toContainText("Passos (candidato)");
  await expect(card.getByTestId("mobility-card-event").first()).toBeVisible();
  await expect(care).toHaveURL(/\/care$/);

  // Parar envia a janela restante e mantém a perda de cobertura (heartbeat inativo).
  await expect.poll(async () => Number(await page.getByTestId("capture-mobility-sent").innerText()), { timeout: 10_000 }).toBeGreaterThanOrEqual(1);
  await page.waitForTimeout(2500);
  const stopWindow = page.waitForResponse(
    (r) => r.url().includes("/v1/v2/mobility/analyze") && r.request().method() === "POST",
    { timeout: 15_000 },
  );
  await page.getByTestId("capture-stop").click();
  const stopResp = await stopWindow;
  expect(stopResp.status()).toBe(200);
  const stopBody = (await stopResp.json()) as { events: Array<{ status: string; event_id: string }> };
  expect(stopBody.events.length).toBeGreaterThanOrEqual(1);
  expect(stopBody.events.every((e) => !firstIds.has(e.event_id))).toBe(true);
  await expect
    .poll(async () => {
      const r = await page.request.get("/v1/v2/coverage", { headers: careAuth });
      if (!r.ok()) return "";
      const body = (await r.json()) as { aggregate?: string; coverage?: Array<{ device_id: string; sensor: string; state: string }> };
      const accel = body.coverage?.find((c) => c.device_id === DEVICE_ID && c.sensor === "ACCEL");
      return accel?.state ?? "";
    }, { timeout: 10_000 })
    .toBe("UNAVAILABLE");
});
