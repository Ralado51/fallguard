/**
 * rc23: port da plataforma (Diário + Insights). Dados SINTÉTICOS/LIVE/REPLAY de contrato; sem LLM.
 */
import { expect, test, type APIRequestContext } from "@playwright/test";

const SESSION_KEY = "fallguard.demoSession";
const DAY = new Date().toLocaleDateString("sv-SE");

async function newSession(request: APIRequestContext) {
  const r = await request.post("/v1/demo/sessions");
  expect(r.status()).toBe(201);
  return (await r.json()) as { session_id: string; subject_ref: string; token: string; caregiver_token: string };
}

async function postVision(request: APIRequestContext, s: { session_id: string; subject_ref: string; token: string }, mode: "LIVE" | "SYNTHETIC" | "REPLAY", seq: number) {
  const ev = {
    schema_version: "1.0",
    event_id: `evt-rc23-${mode}-${seq}-${Date.now()}`,
    session_id: s.session_id,
    subject_ref: s.subject_ref,
    source: "VISION",
    input_mode: mode,
    source_id: `synthetic-rc23-${mode}-${seq}`,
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
    provenance_ref: mode === "LIVE" ? "live-webcam" : `manifest:synthetic-rc23-${mode}@sha256:0123456789ab`,
  };
  const r = await request.post("/v1/evidence", { headers: { Authorization: `Bearer ${s.token}` }, data: ev });
  expect(r.status()).toBe(201);
}

test("rc23 navegação Diário/Insights, cabeçalho largo sem agente; linha dos agentes nos Insights", async ({ page, request }) => {
  const s = await newSession(request);
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(s)] as const);
  await page.goto("/care");
  const header = page.getByTestId("platform-header");
  await expect(header).toBeVisible();
  await expect(header.getByTestId("platform-tab-panel")).toHaveText("Diário");
  await expect(header.getByTestId("platform-tab-insights")).toHaveText("Insights");
  await expect(header.getByTestId("platform-tab-panel")).toHaveAttribute("aria-current", "page");
  await expect(header.getByTestId("sensor-modal-open")).toContainText("Sensores");
  await expect(header.getByTestId("switch-session")).toContainText("Cuidadora (fictícia)");
  await expect(header.getByTestId("switch-session")).toContainText("filha da Dona Cleusa");
  // Decisão rc30: o cabeçalho continua sem "agente"; a palavra passa a ser permitida nos blocos dos agentes.
  await expect(header).not.toContainText(/conversar|agente/i);
  await header.getByTestId("switch-session").click();
  await expect(page.getByTestId("switch-session-panel")).toContainText("Trocar sessão");
  await expect(page.getByTestId("switch-session-panel")).toContainText("Pedir ajuda (teste)");
  await expect(page.getByTestId("session-valid-until")).toContainText("Válida até");
  await header.getByTestId("switch-session").click();

  // Diário → Insights → Diário
  await header.getByTestId("platform-tab-insights").click();
  await expect(page).toHaveURL(/\/insights$/);
  await expect(page.getByRole("heading", { name: "Insights da Dona Cleusa" })).toBeVisible();
  await expect(page.getByTestId("platform-tab-insights")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("insights-agents-line")).toContainText("O que os agentes fizeram nesta semana");
  await page.getByTestId("platform-tab-panel").click();
  await expect(page).toHaveURL(/\/care$/);
  await expect(page.getByRole("heading", { name: "Diário da Dona Cleusa" })).toBeVisible();
  await expect(page.getByTestId("care-simulate-phone")).toBeVisible();
});

test("rc23 /care: chips com contagem real, semana agregada, Hoje e mobilidade", async ({ page, request }) => {
  const s = await newSession(request);
  await postVision(request, s, "LIVE", 1);
  await postVision(request, s, "SYNTHETIC", 2);
  const help = await request.post("/v1/incidents/manual", { headers: { Authorization: `Bearer ${s.token}` }, data: { reason: "rc23" } });
  expect(help.status()).toBe(201);
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(s)] as const);
  await page.goto("/care");
  await expect(page.getByTestId("diary-filter-all")).toContainText("3");
  await expect(page.getByTestId("diary-filter-alerts")).toContainText("2");
  await expect(page.getByTestId("diary-filter-help")).toContainText("1");
  await expect(page.getByTestId("diary-filter-nocov")).toBeVisible();
  await expect(page.getByTestId("diary-filter-mobility")).toContainText("Mobilidade (experimental)");
  const dayCard = page.getByTestId(`diary-day-${DAY}`);
  await expect(dayCard).toContainText("3");
  await expect(dayCard).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("diary-week-range")).toContainText("de");
  await expect(page.getByTestId("diary-week-caption")).toContainText(/3 alertas/);
  await expect(page.getByTestId("diary-day-title")).toContainText(/Hoje,/);
  await expect(page.getByTestId("care-state-sentence")).toContainText(/Sem monitoramento|Sensores ativos|Atenção/);
  await page.getByTestId("diary-filter-help").click();
  await expect(page.getByTestId("diary-entry")).toHaveCount(1);
  await expect(page.getByTestId("diary-entry")).toContainText("Pedido de ajuda");
  await page.getByTestId("diary-view-timeline").click();
  await expect(page.getByTestId("diary-entries")).toBeVisible();
  // Semana anterior navega e volta
  await page.getByTestId("diary-week-prev").click();
  await expect(page.getByTestId("diary-week-next")).toBeEnabled();
  await page.getByTestId("diary-week-next").click();
  await expect(page.getByTestId(`diary-day-${DAY}`)).toBeVisible();
});

test("rc23 Insights: separação LIVE/SYNTHETIC/REPLAY, recorrência, atenção, registros e SSE", async ({ page, request }) => {
  const s = await newSession(request);
  await postVision(request, s, "LIVE", 1);
  await postVision(request, s, "SYNTHETIC", 2);
  await postVision(request, s, "REPLAY", 3);
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(s)] as const);
  await page.goto("/insights");
  await expect(page.getByTestId("insights-page")).toBeVisible();
  await expect(page.getByTestId("insights-cat-alerts")).toContainText("3");
  await page.getByTestId("insights-cat-alerts").click();
  const bar = page.getByTestId(`insights-bar-${DAY}`);
  await expect(bar).toHaveAttribute("data-live", "1");
  await expect(bar).toHaveAttribute("data-synthetic", "1");
  await expect(bar).toHaveAttribute("data-replay", "1");
  await expect(page.getByTestId("insights-summary")).toContainText("3");
  await expect(page.getByTestId("insights-summary-modes")).toContainText("1 LIVE · 1 SYNTHETIC · 1 REPLAY");
  // Recorrência só com dados suficientes: 3 quedas da mesma fonte/modo? mesma fonte câmera → repete.
  await expect(page.getByTestId("insights-repeats")).toContainText("3×");
  await expect(page.getByTestId("insights-attention")).toContainText("Possível queda às");
  await expect(page.getByTestId("insights-attention")).toContainText("Abrir incidente");
  await expect(page.getByTestId("insights-attention")).not.toContainText(/inc-[a-f0-9]/);
  const records = page.getByTestId("insights-record");
  await expect(records).toHaveCount(3);
  await expect(page.getByTestId("insights-records")).toContainText("LIVE");
  await expect(page.getByTestId("insights-records")).toContainText("SYNTHETIC");
  await expect(page.getByTestId("insights-records")).toContainText("REPLAY");
  await expect(page.getByTestId("insights-records")).toContainText("Câmera");

  // SSE: novo pedido de ajuda aparece sem recarregar.
  const r = await request.post("/v1/incidents/manual", { headers: { Authorization: `Bearer ${s.token}` }, data: { reason: "sse" } });
  expect(r.status()).toBe(201);
  await expect(page.getByTestId("insights-cat-help")).toContainText("1", { timeout: 10_000 });
  await page.getByTestId("insights-cat-help").click();
  await expect(page.getByTestId("insights-records")).toContainText("Pedido de ajuda");
});

test("rc23 Insights sem dados: mensagens honestas, sem afirmações de risco", async ({ page, request }) => {
  const s = await newSession(request);
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(s)] as const);
  await page.goto("/insights");
  await expect(page.getByTestId("insights-cat-mobility")).toContainText("0");
  await expect(page.getByTestId("insights-summary-text")).toContainText("Nenhuma janela de mobilidade candidata");
  await expect(page.getByTestId("insights-repeats")).toContainText("Ainda não há dados suficientes");
  await expect(page.getByTestId("insights-records")).toContainText("Nenhum registro");
  await expect(page.getByTestId("insights-attention")).toContainText("Nada merece atenção");
  const text = await page.locator("body").innerText();
  expect(text).not.toMatch(/risco de queda|previsão de|garantid|melhorou|piorou/i);
});

test("rc23 responsividade 390/768/1280/1920/2560 e semana rolável no mobile", async ({ page, request }) => {
  const s = await newSession(request);
  await postVision(request, s, "SYNTHETIC", 1);
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(s)] as const);
  for (const width of [390, 768, 1280, 1920, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/care");
    await expect(page.getByTestId("diary-week-range")).toBeVisible();
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over, `overflow /care ${width}`).toBeLessThanOrEqual(1);
    if (width === 390) {
      const scrollable = await page.evaluate(() => {
        const el = document.querySelector('[data-testid^="diary-day-"]')?.parentElement as HTMLElement | null;
        return el ? el.scrollWidth > el.clientWidth : false;
      });
      expect(scrollable, "semana rolável no mobile").toBe(true);
    }
    await page.goto("/insights");
    await expect(page.getByTestId("insights-page")).toBeVisible();
    const overI = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overI, `overflow /insights ${width}`).toBeLessThanOrEqual(1);
  }
});

test("rc23 acessibilidade: teclado nas abas, botões nomeados e prefers-reduced-motion", async ({ page, request }) => {
  const s = await newSession(request);
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(s)] as const);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/insights");
  await expect(page.getByTestId("platform-tab-insights")).toHaveAttribute("aria-current", "page");
  await page.getByTestId("platform-tab-panel").focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/care$/);
  const unnamed = await page.evaluate(
    () => [...document.querySelectorAll("button")].filter((b) => !(b.textContent ?? "").trim() && !b.getAttribute("aria-label")).length,
  );
  expect(unnamed).toBe(0);
  await page.getByTestId("platform-tab-insights").focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/insights$/);
  const unnamed2 = await page.evaluate(
    () => [...document.querySelectorAll("button")].filter((b) => !(b.textContent ?? "").trim() && !b.getAttribute("aria-label")).length,
  );
  expect(unnamed2).toBe(0);
});
