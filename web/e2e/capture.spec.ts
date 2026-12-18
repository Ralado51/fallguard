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
