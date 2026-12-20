/**
 * rc35 — chip de aparelhos no botão Sensores do PlatformHeader: ícone + nome curto + ponto
 * verde/cinza, selo âmbar "Sem cobertura"/"No coverage", SSE, PT/EN e 390 px.
 */
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const SESSION_KEY = "fallguard.demoSession";
type Session = { session_id: string; subject_ref: string; token: string; caregiver_token: string };

async function newSession(request: APIRequestContext): Promise<Session> {
  const r = await request.post("/v1/demo/sessions");
  expect(r.status()).toBe(201);
  return (await r.json()) as Session;
}

async function heartbeat(
  request: APIRequestContext,
  s: Session,
  opts: { device_id?: string; device_kind?: string; body_position?: string; active: boolean; sequence: number },
) {
  const r = await request.post("/v1/v2/coverage/heartbeat", {
    headers: { Authorization: `Bearer ${s.token}` },
    data: {
      schema_version: "2.0",
      session_id: s.session_id,
      device_id: opts.device_id ?? "phone-rc35",
      device_kind: opts.device_kind ?? "PHONE_ANDROID",
      body_position: opts.body_position ?? "POCKET",
      sensors: [
        { sensor: "ACCEL", available: true, sampling_effective_hz: 50 },
        { sensor: "BARO", available: false, sampling_effective_hz: null },
      ],
      clock_state: "SYNCED",
      sent_at: new Date().toISOString(),
      sequence: opts.sequence,
      active: opts.active,
      quality: { state: "VALID", reasons: [] },
    },
  });
  expect(r.status()).toBe(200);
}

async function openCare(page: Page, s: Session, lang?: "en") {
  await page.addInitScript(
    ([k, v, l]) => {
      localStorage.setItem(k, v);
      if (l) localStorage.setItem("fallguard.lang", l);
    },
    [SESSION_KEY, JSON.stringify(s), lang ?? null] as const,
  );
  await page.goto("/care");
  await expect(page.getByTestId("platform-header")).toBeVisible();
  await expect(page.getByTestId("conn-state")).toContainText(
    lang === "en" ? "Dashboard connected to the server" : "Painel conectado ao servidor",
  );
}

test("rc35 header: aparelho ativo mostra ícone, nome curto e ponto verde; clique abre o SensorModal", async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const s = await newSession(request);
  await heartbeat(request, s, { active: true, sequence: 1 });
  await openCare(page, s);
  const header = page.getByTestId("platform-header");
  const chip = header.getByTestId("sensors-chip-PHONE_ANDROID");
  await expect(chip).toBeVisible();
  await expect(chip).toHaveAttribute("data-active", "true");
  await expect(header.getByTestId("sensors-chip-name-PHONE_ANDROID")).toBeVisible();
  await expect(header.getByTestId("sensors-chip-name-PHONE_ANDROID")).toHaveText("Celular");
  await expect(chip.getByTestId("sensors-icon-phone")).toBeVisible();
  await expect(header.getByTestId("sensors-chip-dot-PHONE_ANDROID")).toBeVisible();
  const dotColor = await header
    .getByTestId("sensors-chip-dot-PHONE_ANDROID")
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(dotColor).toBe("rgb(27, 107, 74)");
  await expect(header.getByTestId("sensors-chip-no-coverage")).toHaveCount(0);
  // Clique continua abrindo o modal com os dados da cobertura.
  await header.getByTestId("sensor-modal-open").click();
  const dialog = page.getByTestId("sensor-modal-dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId("sensor-modal-devices")).toContainText("Celular");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("rc35 header: aparelho para (SSE) → ponto cinza e selo âmbar Sem cobertura / No coverage", async ({ page, request }) => {
  const s = await newSession(request);
  await openCare(page, s);
  const header = page.getByTestId("platform-header");
  await heartbeat(request, s, { active: true, sequence: 1 });
  const chip = header.getByTestId("sensors-chip-PHONE_ANDROID");
  await expect(chip).toHaveAttribute("data-active", "true", { timeout: 10_000 });
  await expect(header.getByTestId("sensors-chip-no-coverage")).toHaveCount(0);

  await heartbeat(request, s, { active: false, sequence: 2 });
  await expect(chip).toHaveAttribute("data-active", "false", { timeout: 10_000 });
  const dotStyle = await header
    .getByTestId("sensors-chip-dot-PHONE_ANDROID")
    .evaluate((el) => {
      const cs = getComputedStyle(el);
      return { background: cs.backgroundColor, border: cs.borderTopColor };
    });
  expect(dotStyle.background).toBe("rgba(0, 0, 0, 0)");
  expect(dotStyle.border).toBe("rgb(69, 89, 94)");
  const badge = header.getByTestId("sensors-chip-no-coverage");
  await expect(badge).toBeVisible();
  await expect(badge).toHaveText("Sem cobertura");

  // EN
  await page.getByTestId("language-switcher").selectOption("en");
  await expect(header.getByTestId("sensors-chip-name-PHONE_ANDROID")).toHaveText("Phone");
  await expect(badge).toHaveText("No coverage");
});

test("rc35 header: nenhum aparelho na sessão → sem chips e selo âmbar Sem cobertura", async ({ page, request }) => {
  const s = await newSession(request);
  await openCare(page, s);
  const header = page.getByTestId("platform-header");
  await expect(header.locator('[data-testid^="sensors-chip-"][data-active]')).toHaveCount(0);
  const badge = header.getByTestId("sensors-chip-no-coverage");
  await expect(badge).toBeVisible();
  await expect(badge).toHaveText("Sem cobertura");
  await expect(header).not.toContainText(/tudo bem|está tudo bem/i);
  await header.getByTestId("sensor-modal-open").click();
  await expect(page.getByTestId("sensor-modal-dialog")).toBeVisible();
  await page.keyboard.press("Escape");
});

test("rc35 header 390 px: só os pontos, sem rolagem horizontal", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const s = await newSession(request);
  await heartbeat(request, s, { active: true, sequence: 1 });
  await heartbeat(request, s, {
    device_id: "watch-rc35",
    device_kind: "WEAR_OS",
    body_position: "WRIST",
    active: true,
    sequence: 1,
  });
  await openCare(page, s);
  const header = page.getByTestId("platform-header");
  for (const [kind, icon] of [
    ["PHONE_ANDROID", "sensors-icon-phone"],
    ["WEAR_OS", "sensors-icon-watch"],
  ] as const) {
    const chip = header.getByTestId(`sensors-chip-${kind}`);
    await expect(chip).toBeVisible();
    await expect(chip).toHaveAttribute("data-active", "true");
    await expect(chip.getByTestId(icon)).toBeHidden();
    await expect(header.getByTestId(`sensors-chip-dot-${kind}`)).toBeVisible();
    await expect(header.getByTestId(`sensors-chip-name-${kind}`)).toBeHidden();
  }
  await expect(header.getByTestId("sensors-chip-no-coverage")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});
