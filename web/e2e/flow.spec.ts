/** Fluxo rc10: câmera traseira/pontos apenas e cartão de estado + aba Ao vivo da captura. */
import { expect, test } from "@playwright/test";

test.use({ launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] } });

test("spike: câmera traseira por padrão, trocar câmera, vídeo oculto e só pontos", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __gumCalls: string[] };
    w.__gumCalls = [];
    const orig = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = (c) => {
      w.__gumCalls.push(JSON.stringify(c));
      return orig(c);
    };
  });
  await page.goto("/spike.html?delegate=cpu");
  await expect(page.getByTestId("status")).toContainText("Modelo pronto", { timeout: 60_000 });
  await expect(page.getByTestId("spike-points-only")).toContainText("Mostrando só os pontos do corpo");
  await page.getByRole("button", { name: /Habilitar webcam/ }).click();
  await expect(page.getByTestId("spike-switch-camera")).toBeVisible({ timeout: 20_000 });
  const calls = await page.evaluate(() => (window as unknown as { __gumCalls: string[] }).__gumCalls);
  expect(calls.length).toBeGreaterThanOrEqual(1);
  expect(calls[0]).toContain("environment");
  // Vídeo não é exibido; canvas fica sobre fundo preto.
  const videoStyle = await page.locator("video").evaluate((el) => {
    const s = getComputedStyle(el);
    return { opacity: s.opacity, width: s.width };
  });
  expect(videoStyle.opacity).toBe("0");
  const canvasBg = await page.getByTestId("pose-canvas").evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(canvasBg).toBe("rgb(0, 0, 0)");
  // Trocar câmera pede a frontal.
  await page.getByTestId("spike-switch-camera").click();
  await expect.poll(async () => page.evaluate(() => (window as unknown as { __gumCalls: string[] }).__gumCalls.length)).toBeGreaterThanOrEqual(2);
  const calls2 = await page.evaluate(() => (window as unknown as { __gumCalls: string[] }).__gumCalls);
  expect(calls2[calls2.length - 1]).toContain("user");
  await expect(page.getByTestId("spike-switch-camera")).toContainText("frontal");
});

test("capture: cartão de estado normal → possível queda → normal, aba Ao vivo e detalhes recolhidos", async ({ page, request }) => {
  const s = await (await request.post("/v1/demo/sessions")).json();
  await page.goto("/capture.html");
  await page.getByTestId("capture-advanced-toggle").click();
  await page.getByTestId("capture-session-id").fill(s.session_id);
  await page.getByTestId("capture-subject-ref").fill(s.subject_ref);
  await page.getByTestId("capture-token").fill(s.token);
  await page.getByTestId("capture-device-id").fill("e2e-flow-capture");
  await page.getByTestId("capture-simulate").click();

  const card = page.getByTestId("capture-state-card");
  await expect(card).toHaveAttribute("aria-live", "polite");
  await expect(card).toContainText("Monitorando · nenhum impacto agora · isso não garante que está tudo bem");
  await expect(card).not.toContainText("Está tudo bem");

  // O simulador SYNTHETIC gera impacto (~6 s por ciclo): cartão muda e depois volta ao normal.
  await expect(card).toContainText("Atenção: possível queda! (teste)", { timeout: 20_000 });
  await expect(card).toContainText("Monitorando · nenhum impacto agora · isso não garante que está tudo bem", { timeout: 12_000 });

  // Aba Ao vivo: gráfico, Hz, impactos, último impacto, espera ativa e envio.
  await page.getByTestId("capture-tab-live").click();
  await expect(page.getByTestId("capture-live-chart")).toBeVisible();
  const stats = page.getByTestId("capture-live-stats");
  await expect(stats).toContainText("Hz");
  await expect(stats).toContainText(/impactos detectados: [1-9]/);
  await expect(stats).toContainText(/último impacto há \d+ s/);
  await expect(page.getByTestId("capture-live-wait")).toContainText("espera ativa: não");
  await expect(page.getByTestId("capture-live-wait")).toContainText(/envio: \d+ enviados/);
  const tech = page.getByTestId("capture-live-tech-toggle");
  await expect(tech).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByTestId("capture-live-tech-body")).toBeHidden();
  await tech.click();
  await expect(tech).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByTestId("capture-live-tech-body")).toContainText("Sem espera/cooldown");
  await page.getByTestId("capture-stop").click();
});

test("capture en + mobile: cartão de estado em inglês e sem overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem("fallguard.lang", "en"));
  await page.goto("/capture.html");
  await expect(page.getByTestId("capture-state-card")).toContainText("Ready");
  await expect(page.getByTestId("capture-advanced-toggle")).toHaveText("View technical details");
  await page.getByTestId("capture-advanced-toggle").click();
  await page.getByTestId("capture-tab-live").click();
  await expect(page.getByTestId("capture-live-wait")).toContainText("wait active: no");
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(over).toBeLessThanOrEqual(1);
  await page.goto("/spike.html?delegate=cpu");
  const overSpike = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overSpike).toBeLessThanOrEqual(1);
});
