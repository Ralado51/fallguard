/**
 * v1.2 (rc17): /spike.html como Câmera ambiente.
 * Câmera FAKE do Chromium (sem pessoa): prova o comportamento técnico, não validação humana.
 * Requer backend com FG_V12_AGENTS=1 e web com VITE_V12_UX=1 (falha se ausente, não pula).
 */
import { expect, test } from "@playwright/test";
import { buildCameraPairingLink } from "../src/ui/pairing";

const SESSION_KEY = "fallguard.demoSession";

test.use({
  launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
  permissions: ["camera"],
});

test("rc17: câmera ambiente pareada por link → Sensores → VISION v2 + impacto SYNTHETIC → FUSION na timeline", async ({
  page,
  browser,
  request,
}) => {
  const s = await (await request.post("/v1/demo/sessions")).json();

  // Painel do cuidador com a sessão: abre o SensorModal e pega o link da câmera ambiente.
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(s)] as const);
  await page.goto("/care");
  await page.getByTestId("sensor-modal-open").click();
  await expect(page.getByTestId("sensor-modal-camera")).toContainText("Câmera ambiente");
  await expect(page.getByTestId("sensor-modal-camera-copy")).toBeVisible();
  const cameraLink = buildCameraPairingLink("http://localhost:5173", {
    session_id: s.session_id,
    subject_ref: s.subject_ref,
    token: s.token,
    device_id: "camera-ambiente",
    body_position: "FULL_BODY",
  });
  expect(cameraLink).toContain("/spike.html#pair=");
  await page.getByTestId("sensor-modal-close").click();

  // Contexto novo (sem localStorage): a câmera é pareada só pelo link (token em memória).
  const camCtx = await browser.newContext({ permissions: ["camera"] });
  const cam = await camCtx.newPage();
  const camUrl = cameraLink.replace("/spike.html", "/spike.html?delegate=cpu");
  await cam.goto(camUrl);
  await expect(cam.getByTestId("ambient-paired")).toContainText("pareada por link");
  // Mesmo cabeçalho/rodapé da plataforma, sem sessão/session_id visíveis.
  await expect(cam.getByTestId("platform-header")).toBeVisible();
  await expect(cam.getByTestId("platform-footer")).toBeVisible();
  const visibleText = await cam.locator("body").innerText();
  expect(visibleText).not.toContain(s.session_id);
  expect(visibleText).not.toContain("Sessão atual");
  await expect(cam.getByTestId("status")).toContainText("Modelo pronto", { timeout: 60_000 });
  await expect(cam.getByTestId("ambient-instruction")).toContainText("ponto fixo do cômodo");
  await expect(cam.getByTestId("ambient-instruction")).toContainText("não precisa operar nada");

  // Token não fica persistido no navegador da câmera; fragmento é apagado.
  const stored = await cam.evaluate(
    () => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + location.hash,
  );
  expect(stored).not.toContain(s.token);

  await cam.getByTestId("ambient-room").fill("Sala");
  await cam.getByRole("button", { name: "Ligar câmera" }).click();
  await expect(cam.getByTestId("ambient-camera-indicator")).toHaveText(
    "Câmera ativa · só pontos do corpo · nenhum vídeo sai do aparelho",
  );
  await expect(cam.getByTestId("v2-heartbeat-status")).toContainText("v2 reportada", { timeout: 15_000 });

  // Câmera aparece em Sensores como "Câmera — Sala" (heartbeat v2 WEBCAM/FULL_BODY).
  await page.goto("/sensors");
  const card = page.getByTestId("sensor-card-WEBCAM");
  await expect(card).toContainText("Câmera — Sala", { timeout: 15_000 });
  await expect(card).toContainText("Câmera (pose)");
  await expect(card).toContainText("Câmera (vídeo)");

  // Evidência VISION v2 emitida pelo caminho v2 junto do v1 (botão SINTÉTICO: a câmera fake
  // não tem pessoa, então não há detecção real de postura).
  await cam.getByTestId("spike-tech-toggle").click();
  const v2Vision = cam.waitForResponse(
    (r) => r.url().includes("/v1/v2/evidence") && r.request().method() === "POST",
    { timeout: 20_000 },
  );
  await cam.getByTestId("spike-test-evidence").click();
  const vr = await v2Vision;
  expect(vr.status()).toBe(201);
  const visionReq = vr.request().postDataJSON() as Record<string, any>;
  expect(visionReq.device_kind).toBe("WEBCAM");
  expect(visionReq.device_id).toBe("camera:Sala");
  expect(visionReq.body_position).toBe("FULL_BODY");
  expect(visionReq.source).toBe("VISION");
  expect(visionReq.kind).toBe("POSSIBLE_POSTURE_TRANSITION");
  expect(visionReq.input_mode).toBe("SYNTHETIC");
  expect(visionReq.provenance).toEqual({
    mode: "SYNTHETIC",
    ref: "manifest:synthetic-test-evidence@sha256:test",
    hardware_verified: false,
  });
  expect((visionReq.capabilities as Array<{ sensor: string }>).map((c) => c.sensor)).toEqual(["POSE", "CAMERA"]);
  const visionAck = (await vr.json()) as { status: string; incident_id: string | null };
  expect(visionAck.status).toBe("accepted");
  expect(visionAck.incident_id).toBeTruthy();

  // Impacto SYNTHETIC do celular na mesma sessão, na mesma janela temporal → fusão v2.
  const phone = await request.post("/v1/v2/evidence", {
    headers: { Authorization: `Bearer ${s.token}` },
    data: {
      schema_version: "2.0",
      event_id: `evt-ambient-phone-${Date.now()}`,
      session_id: s.session_id,
      subject_ref: s.subject_ref,
      device_id: "galaxy-ambient-e2e",
      device_kind: "PHONE_ANDROID",
      body_position: "POCKET",
      source: "IMU",
      input_mode: "SYNTHETIC",
      source_id: "e2e-imu-ambient",
      observed_at: new Date().toISOString(),
      sequence: 1,
      clock_state: "UNSYNCED",
      clock_sync: { state: "UNSYNCED", source: "NONE" },
      capabilities: [
        { sensor: "ACCEL", available: true, sampling_effective_hz: 50 },
        { sensor: "GYRO", available: true, sampling_effective_hz: 50 },
      ],
      sampling_effective_hz: 50,
      quality: { state: "VALID", reasons: [] },
      kind: "POSSIBLE_IMPACT",
      features: {
        boot_id: "boot-ambient-e2e",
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
      provenance: { mode: "SYNTHETIC", ref: "fixture-e2e-ambient", hardware_verified: false },
    },
  });
  expect(phone.status()).toBe(201);
  const phoneAck = (await phone.json()) as { status: string; incident_id: string | null };
  expect(phoneAck.status).toBe("accepted");
  expect(phoneAck.incident_id).toBe(visionAck.incident_id);

  const incidentId = visionAck.incident_id!;
  const tl = (await (
    await request.get(`/v1/incidents/${incidentId}/timeline`, {
      headers: { Authorization: `Bearer ${s.caregiver_token}` },
    })
  ).json()) as { timeline: Array<{ type: string; v2_evidence?: { device_kind: string; device_id: string } | null }> };
  expect(tl.timeline.filter((e) => e.type === "V2_EVIDENCE").map((e) => e.v2_evidence?.device_kind).sort()).toEqual([
    "PHONE_ANDROID",
    "WEBCAM",
  ]);
  expect(tl.timeline.some((e) => e.type === "FUSION")).toBe(true);

  // Página do incidente: duas fontes, "Sensores deste incidente", FUSION como "Sinais combinados".
  await page.goto(`/incidents/${incidentId}`);
  await expect(page.getByTestId("incident-sensors")).toContainText("Câmera — Sala (WEBCAM, FULL_BODY)");
  await expect(page.getByTestId("incident-sensors")).toContainText("Celular (PHONE_ANDROID, POCKET)");
  const v2Items = page.locator('.fg-timeline li[data-type="V2_EVIDENCE"]');
  await expect(v2Items).toHaveCount(2);
  await expect(v2Items.filter({ hasText: "Câmera — Sala" })).toContainText("evidência v2");
  await expect(v2Items.filter({ hasText: "Câmera — Sala" })).toContainText("POSSIBLE_POSTURE_TRANSITION");
  await expect(v2Items.filter({ hasText: "Câmera — Sala" })).toContainText("SYNTHETIC");
  await expect(v2Items.filter({ hasText: "Câmera — Sala" })).toContainText("qualidade VALID");
  await expect(v2Items.filter({ hasText: "Celular" })).toContainText("POSSIBLE_IMPACT");
  for (let i = 0; i < 2; i++) {
    await expect(v2Items.nth(i)).not.toContainText("Transição ∅ →");
  }
  const fusion = page.locator('.fg-timeline li[data-type="FUSION"]').first();
  await expect(fusion).toContainText("Sinais combinados:");
  await expect(fusion).toContainText("Câmera — Sala");

  await cam.getByRole("button", { name: /Parar/ }).click();
  await camCtx.close();
});
