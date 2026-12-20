/**
 * rc36 — chip de Sensores do PlatformHeader agrupado por TIPO, ativo/inativo legível,
 * mesma altura/fonte das abas, breakpoints 1440/390 e cartão da cuidadora em no máximo 2 linhas.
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
  opts: { device_id: string; device_kind: string; body_position: string; active: boolean; sequence?: number },
) {
  const sensors =
    opts.device_kind === "WEBCAM"
      ? [{ sensor: "POSE", available: true, sampling_effective_hz: 30 }]
      : [
          { sensor: "ACCEL", available: true, sampling_effective_hz: 50 },
          { sensor: "BARO", available: false, sampling_effective_hz: null },
        ];
  const r = await request.post("/v1/v2/coverage/heartbeat", {
    headers: { Authorization: `Bearer ${s.token}` },
    data: {
      schema_version: "2.0",
      session_id: s.session_id,
      device_id: opts.device_id,
      device_kind: opts.device_kind,
      body_position: opts.body_position,
      sensors,
      clock_state: "SYNCED",
      sent_at: new Date().toISOString(),
      sequence: opts.sequence ?? 1,
      active: opts.active,
      quality: { state: "VALID", reasons: [] },
    },
  });
  expect(r.status()).toBe(200);
}

/** Dois celulares (um ativo, um inativo), relógio inativo e câmera ativa. */
async function seedRc36(request: APIRequestContext, s: Session) {
  await heartbeat(request, s, { device_id: "phone-rc36-on", device_kind: "PHONE_ANDROID", body_position: "POCKET", active: true });
  await heartbeat(request, s, { device_id: "phone-rc36-off", device_kind: "PHONE_ANDROID", body_position: "POCKET", active: false });
  await heartbeat(request, s, { device_id: "watch-rc36-off", device_kind: "WEAR_OS", body_position: "WRIST", active: false });
  await heartbeat(request, s, { device_id: "camera-rc36-on", device_kind: "WEBCAM", body_position: "FULL_BODY", active: true });
}

async function openCare(page: Page, s: Session) {
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(s)] as const);
  await page.goto("/care");
  await expect(page.getByTestId("platform-header")).toBeVisible();
  await expect(page.getByTestId("conn-state")).toContainText("Painel conectado ao servidor");
}

function parseRgb(rgb: string): [number, number, number] {
  const m = rgb.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!m) throw new Error(`cor inesperada: ${rgb}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}
function luminance(rgb: string): number {
  const [r, g, b] = parseRgb(rgb).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
function contrastRatio(fg: string, bg: string): number {
  const a = luminance(fg);
  const b = luminance(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

test("rc36 agrupamento por tipo: Celular ×2 (um ativo, um inativo), Relógio inativo, Câmera ativa; tooltip e SensorModal", async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const s = await newSession(request);
  await seedRc36(request, s);
  await openCare(page, s);
  const header = page.getByTestId("platform-header");

  // No máximo um item por tipo: 3 tipos presentes, sem Placa.
  await expect(header.locator('[data-testid^="sensors-chip-"][data-active]')).toHaveCount(3);
  await expect(header.getByTestId("sensors-chip-ESP32_C3_MPU6050")).toHaveCount(0);

  const phone = header.getByTestId("sensors-chip-PHONE_ANDROID");
  await expect(phone).toHaveAttribute("data-active", "true");
  await expect(phone).toHaveAttribute("data-count", "2");
  expect(((await phone.getAttribute("data-device-ids")) ?? "").split(",").sort()).toEqual([
    "phone-rc36-off",
    "phone-rc36-on",
  ]);
  await expect(header.getByTestId("sensors-chip-name-PHONE_ANDROID")).toHaveText("Celular ×2");
  const phoneTitle = (await phone.getAttribute("title")) ?? "";
  expect(phoneTitle).toContain("phone-rc36-on: ativo");
  expect(phoneTitle).toMatch(/phone-rc36-off: sem sinal há \d+ min/);

  const watch = header.getByTestId("sensors-chip-WEAR_OS");
  await expect(watch).toHaveAttribute("data-active", "false");
  await expect(header.getByTestId("sensors-chip-name-WEAR_OS")).toHaveText("Relógio");
  await expect(watch).toHaveAttribute("title", /sem sinal há \d+ min/);

  const camera = header.getByTestId("sensors-chip-WEBCAM");
  await expect(camera).toHaveAttribute("data-active", "true");
  await expect(header.getByTestId("sensors-chip-name-WEBCAM")).toHaveText("Câmera");
  await expect(camera).toHaveAttribute("title", "ativo");

  // SensorModal lista cada aparelho do tipo com seu estado.
  await header.getByTestId("sensor-modal-open").click();
  const devices = page.getByTestId("sensor-modal-dialog").getByTestId("sensor-modal-devices");
  await expect(devices).toContainText("phone-rc36-on");
  await expect(devices).toContainText("phone-rc36-off");
  await expect(devices).toContainText("watch-rc36-off");
  await expect(devices).toContainText("camera-rc36-on");
  await expect(devices).toContainText("Disponível");
  await expect(devices).toContainText("Indisponível");
  await page.keyboard.press("Escape");
});

test("rc36 contraste AA, ponto de 10 px vazado/verde, altura e fonte iguais às abas e breakpoints 1440/1280/390", async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const s = await newSession(request);
  await seedRc36(request, s);
  await openCare(page, s);
  const header = page.getByTestId("platform-header");

  // Altura e fonte iguais às abas (Diário/Insights).
  const tabBox = await header.getByTestId("platform-tab-panel").boundingBox();
  const chipBtn = header.getByTestId("sensor-modal-open");
  const chipBox = await chipBtn.boundingBox();
  expect(Math.abs(chipBox!.height - tabBox!.height)).toBeLessThanOrEqual(1);
  const chipFont = await chipBtn.evaluate((el) => getComputedStyle(el).fontSize);
  const tabFont = await header.getByTestId("platform-tab-panel").evaluate((el) => getComputedStyle(el).fontSize);
  expect(chipFont).toBe("15px");
  expect(chipFont).toBe(tabFont);

  // Pontos de 10 px; ativo verde forte, inativo vazado cinza.
  for (const kind of ["PHONE_ANDROID", "WEAR_OS", "WEBCAM"]) {
    const dot = header.getByTestId(`sensors-chip-dot-${kind}`);
    const box = await dot.boundingBox();
    expect(Math.round(box!.width)).toBe(10);
    expect(Math.round(box!.height)).toBe(10);
  }
  const activeDot = await header.getByTestId("sensors-chip-dot-PHONE_ANDROID").evaluate((el) => {
    const cs = getComputedStyle(el);
    return { bg: cs.backgroundColor, border: cs.borderTopWidth };
  });
  expect(activeDot.bg).toBe("rgb(27, 107, 74)");
  const inactiveDot = await header.getByTestId("sensors-chip-dot-WEAR_OS").evaluate((el) => {
    const cs = getComputedStyle(el);
    return { bg: cs.backgroundColor, borderColor: cs.borderTopColor, borderWidth: parseFloat(cs.borderTopWidth) };
  });
  expect(inactiveDot.bg).toBe("rgba(0, 0, 0, 0)");
  expect(inactiveDot.borderColor).toBe("rgb(69, 89, 94)");
  expect(inactiveDot.borderWidth).toBeGreaterThan(0);

  // Contraste AA do nome ativo (texto normal) e do nome inativo (cinza claro).
  const activeNameColor = await header.getByTestId("sensors-chip-name-PHONE_ANDROID").evaluate((el) => getComputedStyle(el).color);
  const inactiveNameColor = await header.getByTestId("sensors-chip-name-WEAR_OS").evaluate((el) => getComputedStyle(el).color);
  expect(activeNameColor).toBe("rgb(5, 43, 46)");
  expect(contrastRatio(activeNameColor, "rgb(255, 255, 255)")).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(inactiveNameColor, "rgb(255, 255, 255)")).toBeGreaterThanOrEqual(4.5);

  // >=1440: nome visível; <1440: só ícone + ponto; 390: só os pontos.
  await expect(header.getByTestId("sensors-chip-name-PHONE_ANDROID")).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(header.getByTestId("sensors-chip-name-PHONE_ANDROID")).toBeHidden();
  await expect(header.getByTestId("sensors-chip-PHONE_ANDROID").getByTestId("sensors-icon-phone")).toBeVisible();
  await expect(header.getByTestId("sensors-chip-dot-PHONE_ANDROID")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(header.getByTestId("sensors-chip-name-PHONE_ANDROID")).toBeHidden();
  await expect(header.getByTestId("sensors-chip-PHONE_ANDROID").getByTestId("sensors-icon-phone")).toBeHidden();
  await expect(header.getByTestId("sensors-chip-dot-PHONE_ANDROID")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});

test("rc36 cartão da cuidadora: no máximo 2 linhas, truncate com title e sem estouro em 1280/1024", async ({ page, request }) => {
  const s = await newSession(request);
  await seedRc36(request, s);
  await heartbeat(request, s, { device_id: "board-rc36-on", device_kind: "ESP32_C3_MPU6050", body_position: "TRUNK", active: true });
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(s)] as const);
  await page.goto("/care");
  await expect(page.getByTestId("platform-header")).toBeVisible();

  for (const width of [1280, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    const btn = page.getByTestId("switch-session");
    const name = page.getByTestId("switch-session-name");
    const relation = page.getByTestId("switch-session-relation");
    await expect(name).toHaveAttribute("title", "Cuidadora (fictícia)");
    await expect(relation).toHaveAttribute("title", "filha da Dona Cleusa");
    for (const line of [name, relation]) {
      const style = await line.evaluate((el) => {
        const cs = getComputedStyle(el);
        return {
          whiteSpace: cs.whiteSpace,
          overflow: cs.overflow,
          textOverflow: cs.textOverflow,
          height: el.getBoundingClientRect().height,
          lineHeight: parseFloat(cs.lineHeight),
        };
      });
      expect(style.whiteSpace).toBe("nowrap");
      expect(style.overflow).toBe("hidden");
      expect(style.textOverflow).toBe("ellipsis");
      expect(style.height).toBeLessThanOrEqual(style.lineHeight + 1);
    }
    expect(await btn.evaluate((el) => getComputedStyle(el).minWidth)).toBe("0px");
    const box = await btn.boundingBox();
    // 2 linhas no máximo (avatar 34 + padding 9 + borda 2 = 47 px no root de 18 px).
    expect(box!.height).toBeLessThanOrEqual(48);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  }
});
