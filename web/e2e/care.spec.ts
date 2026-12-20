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

function evidence(s: { session_id: string; subject_ref: string }, eventId: string, observedAt?: string) {
  return {
    schema_version: "1.0",
    event_id: eventId,
    session_id: s.session_id,
    subject_ref: s.subject_ref,
    source: "VISION",
    input_mode: "SYNTHETIC",
    source_id: "synthetic-walk-fall-v1",
    observed_at: observedAt ?? new Date().toISOString(),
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

test("sem sessão no navegador: /care cria sessão na v1.2; na v1.1 orienta a abrir a captura", async ({ page }) => {
  await page.goto("/care");
  if ((await page.getByTestId("platform-header").count()) > 0) {
    await expect(page.getByTestId("no-session")).toHaveCount(0);
    await expect
      .poll(async () => page.evaluate(() => {
        const raw = localStorage.getItem("fallguard.demoSession");
        return raw ? (JSON.parse(raw) as { session_id?: string }).session_id ?? null : null;
      }))
      .toContain("session-");
    await expect(page.getByTestId("platform-test-banner")).toContainText("MODO TESTE");
  } else {
    await expect(page.getByTestId("no-session")).toBeVisible();
    await expect(page.getByText("MODO TESTE")).toBeVisible();
  }
});

test("sessão sem incidentes: não afirma que a pessoa está segura", async ({ page }) => {
  await useSession(page, await newSession(page));
  await page.goto("/care");
  if ((await page.getByTestId("platform-header").count()) > 0) {
    await expect(page.getByTestId("diary-empty")).toBeVisible();
    await expect(page.getByTestId("care-state-sentence")).toContainText("NÃO significa que a pessoa está segura");
  } else {
    await expect(page.getByTestId("no-incidents")).toContainText("não significa que a pessoa está segura");
  }
});

test("evidência candidata → incidente CHECK_IN com timeline no /care", async ({ page }) => {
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
  const platform = (await page.getByTestId("platform-header").count()) > 0;
  await expect(page.getByTestId("incident")).toHaveCount(1);
  await expect(page.getByTestId("incident-status")).toHaveAttribute("data-status", "CHECK_IN");
  if (platform) {
    await expect(page.getByTestId("active-alert")).toContainText("Possível queda com Dona Cleusa (teste)");
    await page.getByTestId("incident-page-link").click();
    await expect(page).toHaveURL(/\/incidents\//);
  } else {
    await expect(page.getByTestId("incident")).toContainText("DESCONHECIDA");
    await expect(page.getByTestId("incident")).toContainText("nenhum alerta enviado");
    await page.getByRole("button", { name: /Ver timeline/ }).click();
  }
  if (platform) {
    await expect(page.getByTestId("incident-page-timeline")).toContainText("Sinal de Câmera recebido");
    await page.getByTestId("incident-tech-toggle").click();
    await page.getByTestId("incident-timeline-tech-toggle").click();
  }
  const tl = page.getByTestId(platform ? "incident-timeline-tech-body" : "timeline");
  await expect(tl).toContainText("POSSIBLE_POSTURE_TRANSITION");
  await expect(tl).toContainText("vision-rules-v1");
  await expect(tl).toContainText("→ CANDIDATE");
  await expect(tl).toContainText("hip_drop_torso");
  expect(off).toEqual([]);
});

test("backend indisponível: mostra falha de comunicação, nunca lista vazia", async ({ page }) => {
  await useSession(page, await newSession(page));
  await page.route("**/v1/events/stream", (r) => r.abort());
  await page.goto("/care");
  await expect(page.getByTestId("comm-error")).toContainText("Comunicação indisponível");
  await expect(page.getByTestId("no-incidents")).toHaveCount(0);
});

test("SSE: incidente aparece em tempo real, sem recarregar e sem polling", async ({ page }) => {
  const s = await newSession(page);
  const listCalls: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/v1/incidents") listCalls.push(r.url());
  });
  await useSession(page, s);
  await page.goto("/care");
  await expect(page.getByTestId("conn-state")).toContainText("Painel conectado ao servidor");
  if ((await page.getByTestId("platform-header").count()) > 0) await expect(page.getByTestId("diary-empty")).toBeVisible();
  else await expect(page.getByTestId("no-incidents")).toBeVisible();

  const r = await page.request.post("/v1/evidence", {
    data: evidence(s, `evt-sse-${Date.now()}`),
    headers: { Authorization: `Bearer ${s.token}` },
  });
  expect(r.status()).toBe(201);
  await expect(page.getByTestId("incident-status")).toHaveAttribute("data-status", "CHECK_IN", { timeout: 5_000 });
  expect(listCalls, "nenhum polling de /v1/incidents").toEqual([]);
});

test("SSE: após queda, reconecta e recupera incidente criado no intervalo (snapshot)", async ({ page }) => {
  const s = await newSession(page);
  await useSession(page, s);
  await page.goto("/care");
  await expect(page.getByTestId("conn-state")).toContainText("Painel conectado ao servidor");

  // Derruba a conexão atual e bloqueia reconexões.
  await page.route("**/v1/events/stream", (r) => r.abort());
  await page.context().setOffline(true);
  await expect(page.getByTestId("comm-error")).toBeVisible({ timeout: 10_000 });
  await page.context().setOffline(false);

  // Enquanto o painel está desconectado, nasce um incidente.
  const r = await page.request.post("/v1/evidence", {
    data: evidence(s, `evt-gap-${Date.now()}`),
    headers: { Authorization: `Bearer ${s.token}` },
  });
  expect(r.status()).toBe(201);

  await page.unroute("**/v1/events/stream");
  await expect(page.getByTestId("incident-status")).toHaveAttribute("data-status", "CHECK_IN", { timeout: 20_000 });
  await expect(page.getByTestId("conn-state")).toContainText("Painel conectado ao servidor");
});

test("SSE: sessão apagada em outro lugar encerra o painel com aviso", async ({ page }) => {
  const s = await newSession(page);
  await useSession(page, s);
  await page.goto("/care");
  await expect(page.getByTestId("conn-state")).toContainText("Painel conectado ao servidor");
  expect((await page.request.delete("/v1/demo/session", { headers: { Authorization: `Bearer ${s.token}` } })).status()).toBe(204);
  await expect(page.getByTestId("session-ended")).toBeVisible({ timeout: 20_000 });
});

test("outra sessão não vê o incidente (RF25)", async ({ page }) => {
  const a = await newSession(page);
  await page.request.post("/v1/evidence", {
    data: evidence(a, `evt-iso-${Date.now()}`),
    headers: { Authorization: `Bearer ${a.token}` },
  });
  await useSession(page, await newSession(page)); // sessão B
  await page.goto("/care");
  if ((await page.getByTestId("platform-header").count()) > 0) await expect(page.getByTestId("diary-empty")).toBeVisible();
  else await expect(page.getByTestId("no-incidents")).toBeVisible();
});

test("spike cria a sessão de demo no backend e a compartilha com /care", async ({ page }) => {
  await page.goto("/spike.html?delegate=cpu");
  await expect(page.getByTestId("session-info")).toContainText("session-", { timeout: 30_000 });
  const stored = await page.evaluate((k) => localStorage.getItem(k), SESSION_KEY);
  expect(JSON.parse(stored!).token).toBeTruthy();
  await page.goto("/care");
  if ((await page.getByTestId("platform-header").count()) > 0) await expect(page.getByTestId("diary-empty")).toBeVisible();
  else await expect(page.getByTestId("no-incidents")).toBeVisible();
});

test("RF24: reiniciar demo apaga a própria sessão no servidor e não afeta outra", async ({ page }) => {
  const a = await newSession(page);
  const b = await newSession(page);
  for (const s of [a, b]) {
    const r = await page.request.post("/v1/evidence", {
      data: evidence(s, `evt-rf24-${s.session_id}`),
      headers: { Authorization: `Bearer ${s.token}` },
    });
    expect(r.status()).toBe(201);
  }
  await useSession(page, a);
  await page.goto("/care");
  await expect(page.getByTestId("incident")).toHaveCount(1);

  page.once("dialog", (d) => d.accept());
  if ((await page.getByTestId("platform-header").count()) > 0) {
    await page.getByTestId("switch-session").click();
    await page.getByTestId("care-reset").click();
    await expect(page.getByTestId("diary-empty")).toBeVisible();
  } else {
    await page.getByRole("button", { name: "Reiniciar demo" }).click();
    await expect(page.getByTestId("no-incidents")).toBeVisible();
  }
  await expect(page.getByTestId("session-id")).not.toHaveText(a.session_id, { timeout: 15_000 });

  // Sessão A não existe mais no servidor; B intacta.
  expect((await page.request.get("/v1/incidents", { headers: { Authorization: `Bearer ${a.token}` } })).status()).toBe(401);
  const rb = await page.request.get("/v1/incidents", { headers: { Authorization: `Bearer ${b.token}` } });
  expect((await rb.json()).length).toBe(1);
});

test("RF24: falha de rede ao reiniciar não descarta a sessão local nem finge sucesso", async ({ page }) => {
  const a = await newSession(page);
  await useSession(page, a);
  await page.goto("/care");
  await page.route("**/v1/demo/session", (r) => r.abort());
  page.once("dialog", (d) => d.accept());
  if ((await page.getByTestId("platform-header").count()) > 0) {
    await page.getByTestId("switch-session").click();
    await page.getByTestId("care-reset").click();
  } else {
    await page.getByRole("button", { name: "Reiniciar demo" }).click();
  }
  await expect(page.getByTestId("comm-error")).toContainText("não foi possível reiniciar");
  await expect(page.getByTestId("session-id")).toHaveText(a.session_id);
  expect(JSON.parse((await page.evaluate(() => localStorage.getItem("fallguard.demoSession")))!).session_id).toBe(a.session_id);
});

async function policy(page: Page, s: { token: string }) {
  const r = await page.request.get("/v1/coverage", { headers: { Authorization: `Bearer ${s.token}` } });
  return (await r.json()).policy as { stale_after_s: number; unavailable_after_s: number };
}

function heartbeat(s: { session_id: string }, seq: number) {
  return {
    schema_version: "1.0",
    modality: "VISION",
    input_mode: "LIVE",
    source_id: "webcam",
    stream_id: `e2e-${s.session_id}`,
    sent_at: new Date().toISOString(),
    sequence: seq,
    active: true,
    quality: { state: "VALID", reasons: [] },
  };
}

test("RF11/RF12: sem sinal → DEGRADADA → INDISPONÍVEL → SEM COBERTURA; incidente continua aberto", async ({ page }) => {
  const s = await newSession(page);
  const headers = { Authorization: `Bearer ${s.token}` };
  const p = await policy(page, s);
  await useSession(page, s);
  await page.goto("/care");
  const platform = (await page.getByTestId("platform-header").count()) > 0;
  // Sessão nova: nada observado, desconhecido, sem cobertura.
  await expect(page.getByTestId("coverage-VISION-state")).toHaveText("DESCONHECIDA");
  await expect(page.getByTestId("coverage-IMU-state")).toHaveText("DESCONHECIDA");
  if (platform) await expect(page.getByTestId("care-state-sentence")).toContainText("Sem monitoramento");
  else await expect(page.getByTestId("no-coverage")).toBeVisible();

  expect((await page.request.post("/v1/coverage/heartbeat", { data: heartbeat(s, 1), headers })).status()).toBe(200);
  await expect(page.getByTestId("coverage-VISION-state")).toHaveText("DISPONÍVEL");
  await expect(page.getByTestId("no-coverage")).toHaveCount(0);
  expect((await page.request.post("/v1/evidence", { data: evidence(s, `evt-cov-${Date.now()}`), headers })).status()).toBe(201);
  await expect(page.getByTestId("incident-status")).toHaveAttribute("data-status", "CHECK_IN");

  // Sem novos heartbeats: o tempo degrada a cobertura, empurrado pelo SSE.
  await expect(page.getByTestId("coverage-VISION-state")).toHaveText("DEGRADADA", { timeout: (p.stale_after_s + 3) * 1000 });
  await expect(page.getByTestId("coverage-VISION-state")).toHaveText("INDISPONÍVEL", {
    timeout: (p.unavailable_after_s + 3) * 1000,
  });
  if (platform) await expect(page.getByTestId("no-coverage")).toHaveCount(1);
  else await expect(page.getByTestId("no-coverage")).toBeVisible();
  await expect(page.getByTestId("incident-status")).toHaveAttribute("data-status", "CHECK_IN"); // RF12
});

test("RF13/RF17/RF18/RF19: pedido manual → alerta de teste → recebido → reconhecido → resolvido", async ({ page }) => {
  const s = await newSession(page);
  await useSession(page, s);
  await page.goto("/care");
  await expect(page.getByTestId("conn-state")).toContainText("Painel conectado ao servidor");

  const platform = (await page.getByTestId("platform-header").count()) > 0;
  await page.getByTestId("manual-help").click();
  // Alerta de teste é enviado (ALERT_SENT) e o painel confirma recebimento técnico (RECEIVED).
  await expect(page.getByTestId("incident-status")).toHaveAttribute("data-status", "RECEIVED", { timeout: 10_000 });
  if (platform) await expect(page.getByTestId("active-alert")).toContainText("Dona Cleusa pediu ajuda (teste)");
  else await expect(page.getByTestId("incident")).toContainText("Recebido pelo painel".replace("Recebido","Recebido"));
  await page.getByTestId("ack-button").click();
  await expect(page.getByTestId("incident-status")).toHaveAttribute("data-status", "ACKNOWLEDGED");
  if (platform) await expect(page.getByTestId("active-alert")).toContainText("Alerta reconhecido");
  else await expect(page.getByTestId("incident")).toContainText("não significa atendimento");

  if (platform) {
    // "Resolvido" abre o campo de motivo em linha própria; confirmar envia a resolução.
    await page.getByTestId("resolve-button").click();
    await expect(page.getByTestId("resolve-confirm")).toBeDisabled();
    await page.getByTestId("resolve-reason").fill("falso alarme em teste");
    await page.getByTestId("resolve-confirm").click();
  } else {
    const resolveBtn = page.getByTestId("resolve-button");
    await expect(resolveBtn).toBeDisabled();
    await page.getByTestId("resolve-reason").fill("falso alarme em teste");
    await resolveBtn.click();
  }
  if (platform) {
    await expect(page.getByTestId("diary-entry").first()).toContainText("Resolvido");
    await page.getByTestId("diary-entry").first().getByRole("link").click();
    await expect(page.getByTestId("incident-page-summary")).toContainText("falso alarme em teste");
  } else {
    await expect(page.getByTestId("incident-status")).toHaveAttribute("data-status", "RESOLVED");
    await expect(page.getByTestId("resolution-reason")).toContainText("falso alarme em teste");
  }
});

test("RF14/RF16: check-in de teste — 'estou bem' registra relato e resolve", async ({ page }) => {
  const s = await newSession(page);
  const headers = { Authorization: `Bearer ${s.token}` };
  expect((await page.request.post("/v1/evidence", { data: evidence(s, `evt-chk-${Date.now()}`), headers })).status()).toBe(201);
  await useSession(page, s);
  await page.goto("/care");
  await expect(page.getByTestId("incident-status")).toHaveAttribute("data-status", "CHECK_IN");
  await page.getByTestId("checkin-ok").click();
  if ((await page.getByTestId("platform-header").count()) > 0) {
    await expect(page.getByTestId("diary-entry").first()).toContainText("Resolvido");
    await page.getByTestId("diary-entry").first().getByRole("link").click();
    await expect(page.getByTestId("incident-page-summary")).toContainText("user_reported_ok");
  } else {
    await expect(page.getByTestId("incident-status")).toHaveAttribute("data-status", "RESOLVED");
    await expect(page.getByTestId("resolution-reason")).toContainText("user_reported_ok");
  }
});

test("RF08/RF10: evidências de visão e IMU na mesma janela fundem em um incidente, com regras na timeline", async ({ page }) => {
  const s = await newSession(page);
  const headers = { Authorization: `Bearer ${s.token}` };
  const t = new Date().toISOString();
  const rv = await page.request.post("/v1/evidence", { data: evidence(s, `evt-vis-${Date.now()}`, t), headers });
  expect(rv.status()).toBe(201);
  const imu = {
    schema_version: "1.0",
    event_id: `evt-imu-${Date.now()}`,
    session_id: s.session_id,
    subject_ref: s.subject_ref,
    source: "IMU",
    input_mode: "SYNTHETIC",
    source_id: "synthetic-imu-impact-v1",
    observed_at: t,
    sequence: 1,
    quality: { state: "VALID", reasons: [] },
    kind: "POSSIBLE_IMPACT_TRANSITION",
    features: {
      unit_normalization: "SI",
      sampling_rate_hz: 50.0,
      window_s: 5.0,
      magnitude_peak_ms2: 42.3,
      angular_velocity_peak_rad_s: 6.5,
      energy: 980.0,
      recovery_s: 0.4,
      media_offset_s: 0.0,
    },
    detector_version: "imu-rules-v1",
    provenance_ref: "manifest:synthetic-imu-impact-v1@sha256:0123456789ab",
  };
  const ri = await page.request.post("/v1/evidence", { data: imu, headers });
  expect(ri.status()).toBe(201);
  expect((await ri.json()).incident_id).toBe((await rv.json()).incident_id);

  await useSession(page, s);
  await page.goto("/care");
  await expect(page.getByTestId("incident")).toHaveCount(1);
  const platform = (await page.getByTestId("platform-header").count()) > 0;
  if (platform) {
    await page.getByTestId("incident-page-link").click();
    await expect(page).toHaveURL(/\/incidents\//);
  } else {
    await page.getByRole("button", { name: /Ver timeline/ }).click();
  }
  if (platform) {
    await expect(page.getByTestId("incident-page-timeline")).toContainText("Sinais combinados:");
    await page.getByTestId("incident-tech-toggle").click();
    await page.getByTestId("incident-timeline-tech-toggle").click();
  }
  const tl = page.getByTestId(platform ? "incident-timeline-tech-body" : "timeline");
  await expect(tl).toContainText(platform ? "Sinais combinados:" : "fusão (regra");
  await expect(tl).toContainText("fusion:candidate_pair");
  await expect(tl).toContainText("imu-rules-v1");
});
