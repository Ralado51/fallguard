/**
 * rc28 — auditoria v1.2: carregamento explícito no /care, consistência dos Insights,
 * "Preciso de ajuda", primeira simulação do /spike sem duplicata e textos humanos.
 */
import { expect, test, type APIRequestContext } from "@playwright/test";

const SESSION_KEY = "fallguard.demoSession";

async function newSession(request: APIRequestContext) {
  const r = await request.post("/v1/demo/sessions");
  expect(r.status()).toBe(201);
  return (await r.json()) as { session_id: string; subject_ref: string; token: string; caregiver_token: string };
}

async function postVision(request: APIRequestContext, s: { session_id: string; subject_ref: string; token: string }, mode: "LIVE" | "SYNTHETIC" | "REPLAY", seq: number) {
  const ev = {
    schema_version: "1.0",
    event_id: `evt-rc28-${mode}-${seq}-${Date.now()}`,
    session_id: s.session_id,
    subject_ref: s.subject_ref,
    source: "VISION",
    input_mode: mode,
    source_id: `synthetic-rc28-${mode}-${seq}`,
    observed_at: new Date().toISOString().replace("+00:00", "Z"),
    sequence: seq,
    quality: { state: "VALID", reasons: [] },
    kind: "POSSIBLE_POSTURE_TRANSITION",
    features: {
      trunk_orientation: "near_horizontal", tracking_state: "adequate", trunk_inclination_deg: 84.2,
      hip_drop_torso: 1.07, transition_s: 0.6, hold_s: 1.0, quality_rules: "quality-v1",
      ...(mode === "LIVE" ? {} : { media_offset_s: 4.1 }),
    },
    detector_version: "vision-rules-v1",
    provenance_ref: mode === "LIVE" ? "live-webcam" : `manifest:synthetic-rc28-${mode}@sha256:0123456789ab`,
  };
  const r = await request.post("/v1/evidence", { headers: { Authorization: `Bearer ${s.token}` }, data: ev });
  expect(r.status()).toBe(201);
  return (await r.json()) as { incident_id: string | null };
}

test("rc28 P0 /care: carregamento explícito antes da primeira resposta (PT e EN), sem zero", async ({ page, request }) => {
  const s = await newSession(request);
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await page.route("**/v1/events/stream*", async (route) => {
    await gate;
    await route.continue();
  });
  await page.addInitScript(([k, v]) => window.localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(s)] as const);
  await page.goto("/care");
  await expect(page.getByTestId("care-loading")).toHaveText("Carregando…");
  await expect(page.getByTestId("diary-empty")).toHaveCount(0);
  await expect(page.getByTestId("diary-filter-count-all")).toHaveCount(0);
  const textLoading = await page.locator("main").innerText();
  expect(textLoading).not.toMatch(/\b0 alertas?\b|Sem alerta|Nada registrado hoje/);
  expect(textLoading).not.toContain("0");
  // EN durante o mesmo carregamento.
  await page.addInitScript(() => window.localStorage.setItem("fallguard.lang", "en"));
  await page.reload();
  await expect(page.getByTestId("care-loading")).toHaveText("Loading…");
  expect(await page.locator("main").innerText()).not.toMatch(/No alert|Nothing recorded today/);
  release();
  await expect(page.getByTestId("diary")).toBeVisible();
  await expect(page.getByTestId("diary-empty")).toBeVisible();
});

test("rc28 P0 /care: erro de carregamento mostra 'Não foi possível carregar', nunca zero", async ({ page, request }) => {
  const s = await newSession(request);
  await page.route("**/v1/events/stream*", (route) => route.abort());
  await page.addInitScript(([k, v]) => window.localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(s)] as const);
  await page.goto("/care");
  await expect(page.getByTestId("care-load-error")).toContainText("Não foi possível carregar");
  await expect(page.getByTestId("diary-empty")).toHaveCount(0);
  await expect(page.getByTestId("diary-filter-count-all")).toHaveCount(0);
});

test("rc28 P1 Insights: total da categoria, origem e gráfico saem da mesma fonte e janela", async ({ page, request }) => {
  const s = await newSession(request);
  await postVision(request, s, "LIVE", 1);
  await postVision(request, s, "SYNTHETIC", 2);
  await postVision(request, s, "REPLAY", 3);
  const help = await request.post("/v1/incidents/manual", { headers: { Authorization: `Bearer ${s.token}` }, data: { reason: "rc28" } });
  expect(help.status()).toBe(201);
  await page.addInitScript(([k, v]) => window.localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(s)] as const);
  await page.goto("/insights");
  await expect(page.getByTestId("insights-page")).toBeVisible();
  for (const cat of ["alerts", "help", "coverage"] as const) {
    await page.getByTestId(`insights-cat-${cat}`).click();
    const count = Number((await page.getByTestId(`insights-cat-count-${cat}`).innerText()).trim());
    const modes = await page.getByTestId("insights-summary-modes").innerText();
    const nums = [...modes.matchAll(/(\d+)\s+(LIVE|SYNTHETIC|REPLAY)/g)].map((m) => Number(m[1]));
    expect(nums.reduce((a, b) => a + b, 0), `origem soma o total em ${cat}`).toBe(count);
    const bars = await page.locator('[data-testid^="insights-bar-"]').evaluateAll((els) => els.map((e) => Number(e.getAttribute("data-total") ?? 0)));
    expect(bars.reduce((a, b) => a + b, 0), `gráfico soma o total em ${cat}`).toBe(count);
    const summary = await page.getByTestId("insights-summary-text").innerText();
    if (count === 0) expect(summary).toMatch(/Nenhum|Nenhuma/);
    else expect(summary).toContain(String(count));
  }
  // Valores conhecidos: 3 quedas (1 LIVE, 1 SYNTHETIC, 1 REPLAY) e 1 pedido de ajuda.
  await expect(page.getByTestId("insights-cat-count-alerts")).toHaveText("3");
  await expect(page.getByTestId("insights-cat-count-help")).toHaveText("1");
  await page.getByTestId("insights-cat-alerts").click();
  await expect(page.getByTestId("insights-summary-modes")).toContainText("1 LIVE · 1 SYNTHETIC · 1 REPLAY");
});

test("rc28 item 3 /care: 'Preciso de ajuda' entra na linha do tempo e libera os botões do alerta", async ({ page, request }) => {
  const s = await newSession(request);
  const ack = await postVision(request, s, "SYNTHETIC", 1);
  expect(ack.incident_id).toBeTruthy();
  await page.addInitScript(([k, v]) => window.localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(s)] as const);
  await page.goto("/care");
  await expect(page.getByTestId("incident-status")).toHaveAttribute("data-status", "CHECK_IN", { timeout: 10_000 });
  await page.getByTestId("checkin-help").click();
  await expect(page.getByTestId("incident-status")).toHaveAttribute("data-status", "RECEIVED", { timeout: 10_000 });
  await expect(page.getByTestId("ack-button")).toBeVisible();
  await expect(page.getByTestId("resolve-button")).toBeVisible();
  await expect(page.getByTestId("diary-entry").first()).toBeVisible();
  await expect(page.getByTestId("diary-entry").first()).toContainText(/Possível queda|Pedido de ajuda/);
  // E na página do incidente, a linha do tempo registra a transição.
  await page.goto(`/incidents/${ack.incident_id}`);
  await expect(page.getByTestId("incident-page-timeline")).toContainText(/Alerta de teste enviado|pediu ajuda|Preciso de ajuda/i);
});

test("rc28 item 4 /spike: primeira simulação após recarregar não vira duplicata", async ({ page }) => {
  await page.goto("/spike.html?delegate=cpu");
  await expect(page.getByTestId("session-info")).toContainText("session-", { timeout: 20_000 });
  await page.getByTestId("spike-tech-toggle").click();
  await page.getByTestId("spike-test-evidence").click();
  await expect(page.getByTestId("delivery").first()).toContainText("recebida pelo servidor", { timeout: 10_000 });
  await page.reload();
  await expect(page.getByTestId("session-info")).toContainText("session-", { timeout: 20_000 });
  await page.getByTestId("spike-tech-toggle").click();
  await page.getByTestId("spike-test-evidence").click();
  await expect(page.getByTestId("delivery").first()).toContainText("recebida pelo servidor", { timeout: 10_000 });
  await expect(page.getByTestId("delivery").first()).not.toContainText("duplicata");
});

test("rc28 item 5 /benchmark em EN sem PT vazando e decimais com vírgula em PT", async ({ page }) => {
  await page.goto("/benchmark");
  await expect(page.getByTestId("benchmark-table")).toBeVisible();
  const ptCell = await page.getByTestId("benchmark-table").locator("tbody tr").first().locator("td").nth(5).innerText();
  expect(ptCell).toMatch(/^\d,\d{4}$/);
  await page.addInitScript(() => window.localStorage.setItem("fallguard.lang", "en"));
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Benchmark (synthetic scenarios)");
  await expect(page.getByTestId("benchmark-synthetic-banner")).toContainText("SYNTHETIC data");
  await expect(page.getByTestId("benchmark-errors-section")).toContainText("Errors by scenario");
  await expect(page.getByTestId("benchmark-limitations")).toContainText("Limitations");
  const enCell = await page.getByTestId("benchmark-table").locator("tbody tr").first().locator("td").nth(5).innerText();
  expect(enCell).toMatch(/^\d\.\d{4}$/);
  const text = await page.locator("main").innerText();
  expect(text).not.toMatch(/Erros por cenário|Limitações|Denominadores|Reproduzir|Fusão|Entrada:/);
});
