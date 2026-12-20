/** rc24: /incidents/{id} humano (técnico só em detalhes) e /spike.html simples com cabeçalho da plataforma. */
import { expect, test } from "@playwright/test";

const SESSION_KEY = "fallguard.demoSession";

test.use({
  launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
  permissions: ["camera"],
});

test("rc24 /incidents/{id}: título humano, ações, linha do tempo humana e técnico só em Ver detalhes técnicos", async ({ page, request }) => {
  const s = await (await request.post("/v1/demo/sessions")).json();
  const inc = await (
    await request.post("/v1/incidents/manual", { headers: { Authorization: `Bearer ${s.token}` }, data: { reason: "rc24" } })
  ).json();
  await request.post(`/v1/incidents/${inc.incident_id}/receipt`, { headers: { Authorization: `Bearer ${s.caregiver_token}` } });
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(s)] as const);
  await page.goto(`/incidents/${inc.incident_id}`);

  await expect(page.getByTestId("incident-human-title")).toHaveText("Dona Cleusa pediu ajuda (teste)");
  await expect(page.getByTestId("incident-human-meta")).toContainText("Fonte: Pedido manual");
  await expect(page.getByTestId("incident-human-meta")).toContainText(/\d{2}:\d{2}/);
  await expect(page.getByTestId("incident-cycle")).toContainText("Recebido");
  await expect(page.getByTestId("cycle-received")).toHaveAttribute("data-reached", "true");
  await expect(page.getByTestId("notification-summary")).toContainText("Aviso por e-mail:");
  // Faixa MODO TESTE única (a fina do cabeçalho).
  await expect(page.getByTestId("platform-test-banner")).toHaveCount(1);
  await expect(page.locator(".fg-banner")).toHaveCount(0);
  // Técnico escondido por padrão e sem ID cru no texto visível.
  await expect(page.getByTestId("incident-tech-body")).toBeHidden();
  const visible = await page.locator("body").innerText();
  expect(visible).not.toContain(inc.incident_id);
  expect(visible).not.toContain("SENT");

  // "Vi o alerta" → "Resolvido" com motivo → linha do tempo humana.
  await expect(page.getByTestId("ack-button")).toHaveText("Vi o alerta");
  await page.getByTestId("ack-button").click();
  await expect(page.getByTestId("incident-page-status")).toHaveAttribute("data-status", "ACKNOWLEDGED");
  await expect(page.getByTestId("incident-page-timeline")).toContainText("Cuidadora viu o alerta");
  await expect(page.getByTestId("incident-page-timeline")).toContainText(/\d{2}:\d{2}/);
  await page.getByTestId("resolve-button").click();
  await page.getByTestId("resolve-reason").fill("resolvido no teste");
  await page.getByTestId("resolve-confirm").click();
  await expect(page.getByTestId("cycle-resolved")).toHaveAttribute("data-reached", "true");
  await expect(page.getByTestId("incident-page-timeline")).toContainText("Cuidadora registrou a resolução");

  // Detalhes técnicos no fim: ID, regra, entrega crua, resumo determinístico com refs.
  await page.getByTestId("incident-tech-toggle").click();
  const tech = page.getByTestId("incident-tech-body");
  await expect(tech).toContainText(inc.incident_id);
  await expect(tech).toContainText("manual-help-v1");
  await expect(tech).toContainText("Entrega do alerta: SENT");
  await expect(tech).toContainText("resolvido no teste");
  await expect(tech.getByTestId("incident-summary")).toBeVisible();
});

test("rc24 /spike.html: cabeçalho/rodapé da plataforma, tela simples e quadro preto só ao ligar a câmera", async ({ page, request }) => {
  const s = await (await request.post("/v1/demo/sessions")).json();
  const { buildCameraPairingLink } = await import("../src/ui/pairing");
  const link = buildCameraPairingLink("http://localhost:5173", {
    session_id: s.session_id,
    subject_ref: s.subject_ref,
    token: s.token,
    device_id: "camera-ambiente",
    body_position: "FULL_BODY",
  });
  await page.goto(link.replace("/spike.html", "/spike.html?delegate=cpu"));
  await expect(page.getByTestId("platform-header")).toBeVisible();
  await expect(page.getByTestId("platform-footer")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Câmera ambiente" })).toBeVisible();
  await expect(page.getByTestId("ambient-instruction")).toBeVisible();
  await expect(page.getByTestId("ambient-room")).toBeVisible();
  await expect(page.getByTestId("spike-start-camera")).toHaveText("Ligar câmera");
  await expect(page.getByTestId("spike-stop-camera")).toHaveText("Parar");
  await expect(page.getByTestId("ambient-camera-indicator")).toHaveText("Câmera parada");
  await expect(page.getByTestId("ambient-before-card")).toBeVisible();
  await expect(page.getByTestId("pose-canvas")).toBeHidden();
  await expect(page.getByTestId("spike-tech-body")).toBeHidden();
  const visible = await page.locator("body").innerText();
  expect(visible).not.toContain(s.session_id);
  expect(visible).not.toContain("Sessão atual");

  await expect(page.getByTestId("status")).toContainText("Modelo pronto", { timeout: 60_000 });
  await page.getByTestId("spike-start-camera").click();
  await expect(page.getByTestId("ambient-camera-indicator")).toHaveText("Câmera ativa · só pontos do corpo · nenhum vídeo sai do aparelho", { timeout: 20_000 });
  await expect(page.getByTestId("pose-canvas")).toBeVisible();
  await expect(page.getByTestId("ambient-before-card")).toHaveCount(0);

  await page.getByTestId("spike-stop-camera").click();
  await expect(page.getByTestId("ambient-camera-indicator")).toHaveText("Câmera parada");
  await expect(page.getByTestId("pose-canvas")).toBeHidden();
  await expect(page.getByTestId("ambient-before-card")).toBeVisible();

  // Replay, simulação, MediaPipe, DevTools e IDs ficam em Ver detalhes técnicos.
  await page.getByTestId("spike-tech-toggle").click();
  const tech = page.getByTestId("spike-tech-body");
  await expect(tech).toContainText("MediaPipe tasks-vision");
  await expect(tech).toContainText("DevTools");
  await expect(tech).toContainText("Simular evidência SINTÉTICA");
  await expect(tech).toContainText("Escolher vídeo autorizado");
});


test("rc24 /spike.html: câmera fake liga, Fonte vira webcam, loop roda (inferências > 0) e canvas tem proporção", async ({ page }) => {
  await page.goto("/spike.html?delegate=cpu");
  await expect(page.getByTestId("status")).toContainText("Modelo pronto", { timeout: 60_000 });
  await page.getByTestId("spike-tech-toggle").click();
  await expect(page.getByTestId("spike-tech-body")).toContainText("Fonte: nenhuma");
  await page.getByTestId("spike-start-camera").click();
  await expect(page.getByTestId("ambient-camera-indicator")).toHaveText("Câmera ativa · só pontos do corpo · nenhum vídeo sai do aparelho", { timeout: 20_000 });
  await expect(page.getByTestId("spike-tech-body")).toContainText(/Fonte: LIVE · webcam/);
  await expect.poll(async () => Number((await page.getByTestId("inference-stats").innerText()).match(/Inferências:\s*(\d+)/)?.[1] ?? 0), { timeout: 20_000 }).toBeGreaterThan(0);
  const box = await page.getByTestId("pose-canvas").boundingBox();
  expect(box!.width).toBeGreaterThan(300);
  expect(box!.height).toBeGreaterThan(200);
  const ratio = box!.width / box!.height;
  expect(ratio).toBeGreaterThan(1.2);
  expect(ratio).toBeLessThan(1.5);
  await page.getByTestId("spike-stop-camera").click();
});
