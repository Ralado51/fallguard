/**
 * rc37 — manual do usuário visual em /manual (PT/EN), links para o manual com flags 1 e
 * ausentes com flags 0, imagens WebP com alt e sem #pair=.
 */
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const SESSION_KEY = "fallguard.demoSession";

async function session(request: APIRequestContext) {
  const r = await request.post("/v1/demo/sessions");
  expect(r.status()).toBe(201);
  return (await r.json()) as { session_id: string; token: string; caregiver_token: string };
}
async function useSession(page: Page, s: unknown, lang?: "en") {
  await page.addInitScript(([k, v, l]) => {
    localStorage.setItem(k, v);
    if (l) localStorage.setItem("fallguard.lang", l);
  }, [SESSION_KEY, JSON.stringify(s), lang ?? null] as const);
}

const PT_SECTIONS = [
  "O que é o FallGuard",
  "Começar",
  "Conectar aparelhos",
  "Ler o painel",
  "Quando acontece um incidente",
  "Pedir ajuda e “Estou bem”",
  "Avisos por e-mail e WhatsApp",
  "Privacidade e limitações",
  "Problemas comuns",
  "Detalhes para avaliadores",
];
const EN_SECTIONS = [
  "What FallGuard is",
  "Getting started",
  "Connecting devices",
  "Reading the dashboard",
  "When an incident happens",
  "Asking for help and “I am fine”",
  "Email and WhatsApp notices",
  "Privacy and limitations",
  "Common problems",
  "Details for evaluators",
];
const IDS = ["what-is", "start", "connect", "panel", "incident", "help", "alerts", "privacy", "troubleshooting", "evaluators"];

async function checkManualImages(page: Page, request: APIRequestContext) {
  const imgs = page.locator('[data-testid="manual-page"] figure img');
  await expect(imgs).toHaveCount(7);
  for (let i = 0; i < 7; i++) {
    const img = imgs.nth(i);
    await expect(img).toBeVisible();
    await img.scrollIntoViewIfNeeded();
    await expect.poll(async () => img.evaluate((el) => (el as HTMLImageElement).naturalWidth), { timeout: 10_000 }).toBeGreaterThan(0);
    const alt = (await img.getAttribute("alt")) ?? "";
    const src = (await img.getAttribute("src")) ?? "";
    expect(alt.trim().length).toBeGreaterThan(20);
    expect(src).toMatch(/^\/manual\/.+\.webp$/);
    expect(src).not.toContain("#pair=");
    expect(alt).not.toContain("#pair=");
    const body = await (await request.get(src)).body();
    expect(body.includes(Buffer.from("#pair="))).toBe(false);
  }
}

test("rc37 /manual PT: índice com âncoras, seções, diagramas, imagens com alt e sem #pair=", async ({ page, request }) => {
  const s = await session(request);
  await useSession(page, s);
  await page.goto("/care");
  const v12 = (await page.getByTestId("platform-header").count()) > 0;
  if (!v12) {
    // Flags 0: a v1.1 não tem a rota /manual nem links para o manual.
    await page.goto("/manual");
    await expect(page.getByTestId("manual-page")).toHaveCount(0);
    await expect(page.getByTestId("site-footer-manual")).toHaveCount(0);
    return;
  }
  await page.goto("/manual");
  await expect(page.getByTestId("manual-page")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Manual do usuário — FallGuard");
  await expect(page.getByTestId("manual-warning")).toContainText("Protótipo experimental");
  await expect(page.getByTestId("manual-warning")).toContainText("não previne quedas");
  await expect(page.getByTestId("manual-warning")).toContainText("não aciona emergência");

  const toc = page.getByTestId("manual-toc");
  for (let i = 0; i < IDS.length; i++) {
    await expect(toc.getByRole("link", { name: PT_SECTIONS[i] })).toHaveAttribute("href", `#${IDS[i]}`);
    await expect(page.locator(`#${IDS[i]}`)).toBeVisible();
    await expect(page.locator(`#${IDS[i]}`)).toContainText(PT_SECTIONS[i]!);
  }
  await expect(page.getByTestId("manual-diagram-connect")).toContainText("/care");
  await expect(page.getByTestId("manual-diagram-connect")).toContainText("QR");
  await expect(page.getByTestId("manual-diagram-incident")).toContainText("possível queda");
  await expect(page.getByTestId("manual-diagram-incident")).toContainText("Vi o alerta");
  await expect(page.getByTestId("manual-diagram-incident")).toContainText("Resolvido");
  await expect(page.getByTestId("manual-section-connect")).toContainText("Ler QR do painel");
  await expect(page.getByTestId("manual-section-connect")).toContainText("Enviar ao relógio");
  await expect(page.getByTestId("manual-section-panel")).toContainText("Sem cobertura nunca significa");
  await expect(page.getByTestId("manual-section-alerts")).toContainText("200 mensagens");
  await expect(page.getByTestId("manual-section-privacy")).toContainText("não alimentam a mobilidade");
  await expect(page.getByTestId("manual-section-troubleshooting")).toContainText("Play Protect");
  await expect(page.getByTestId("manual-section-evaluators").getByRole("link", { name: /TRACEABILITY/ })).toHaveAttribute(
    "href",
    "https://github.com/Ralado51/fallguard/blob/main/docs/TRACEABILITY.md",
  );
  await checkManualImages(page, request);
  // Nenhum token da sessão no manual.
  expect(await page.locator("body").innerText()).not.toContain(s.token);
  expect(await page.locator("body").innerText()).not.toContain("#pair=");
  // Anotações SVG em PT.
  await expect(page.getByTestId("manual-annotation-sensors-chip-1")).toContainText("Ponto verde cheio = ativo");
  await expect(page.getByTestId("manual-figure-sensors-chip").locator(".manual-notes")).toContainText("Ponto vazado = sem sinal");
});

test("rc37 /manual EN: mesmo manual sem PT vazando, alt e anotações em inglês", async ({ page, request }) => {
  const s = await session(request);
  await useSession(page, s, "en");
  await page.goto("/care");
  if ((await page.getByTestId("platform-header").count()) === 0) {
    await page.goto("/manual");
    await expect(page.getByTestId("manual-page")).toHaveCount(0);
    return;
  }
  await page.goto("/manual");
  await expect(page.getByTestId("manual-page")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("User manual — FallGuard");
  const toc = page.getByTestId("manual-toc");
  for (let i = 0; i < IDS.length; i++) {
    await expect(toc.getByRole("link", { name: EN_SECTIONS[i] })).toHaveAttribute("href", `#${IDS[i]}`);
    await expect(page.locator(`#${IDS[i]}`)).toContainText(EN_SECTIONS[i]!);
  }
  const text = await page.getByTestId("manual-page").innerText();
  for (const pt of ["Manual do usuário", "O que é o FallGuard", "Começar", "Conectar aparelhos", "Ler o painel", "Quando acontece um incidente", "Problemas comuns", "Detalhes para avaliadores", "Ponto verde cheio"]) {
    expect(text, `PT vazou no EN: ${pt}`).not.toContain(pt);
  }
  await expect(page.getByTestId("manual-annotation-sensors-chip-1")).toContainText("Filled green dot = active");
  await expect(page.getByTestId("manual-figure-sensors-chip").locator(".manual-notes")).toContainText("Hollow dot = no signal");
  await expect(page.getByTestId("manual-figure-android-app")).toContainText("Illustration");
  await checkManualImages(page, request);
});

test("rc37 links para o manual: presentes com flags 1 e ausentes com flags 0", async ({ page, request }) => {
  const s = await session(request);
  await useSession(page, s);
  await page.goto("/care");
  const v12 = (await page.getByTestId("platform-header").count()) > 0;
  if (v12) {
    await expect(page.getByTestId("platform-link-manual")).toHaveAttribute("href", "/manual");
    await expect(page.getByTestId("platform-footer-manual")).toHaveAttribute("href", "/manual");
    await page.getByTestId("sensor-modal-open").click();
    await expect(page.getByTestId("sensor-modal-manual-link")).toHaveAttribute("href", "/manual");
    await expect(page.getByTestId("sensor-modal-manual-link")).toHaveText("Como usar");
    await page.keyboard.press("Escape");
    await page.goto("/");
    await expect(page.getByTestId("landing-footer-manual")).toHaveAttribute("href", "/manual");
    await expect(page.getByTestId("site-footer-manual")).toHaveAttribute("href", "/manual");
  } else {
    // v1.1 (flags 0): o SensorModal nem aparece no /care antigo; nenhum link de manual.
    await expect(page.getByTestId("sensor-modal-open")).toHaveCount(0);
    await expect(page.getByTestId("sensor-modal-manual-link")).toHaveCount(0);
    await page.goto("/");
    await expect(page.getByTestId("site-footer-manual")).toHaveCount(0);
    await expect(page.getByTestId("landing-footer-manual")).toHaveCount(0);
    await page.goto("/manual");
    await expect(page.getByTestId("manual-page")).toHaveCount(0);
  }
});

test("rc37 /manual 390 px: sem rolagem horizontal e lista numerada abaixo do print", async ({ page, request }) => {
  const s = await session(request);
  await useSession(page, s);
  await page.goto("/care");
  if ((await page.getByTestId("platform-header").count()) === 0) {
    await page.goto("/manual");
    await expect(page.getByTestId("manual-page")).toHaveCount(0);
    return;
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/manual");
  await expect(page.getByTestId("manual-page")).toBeVisible();
  await expect(page.getByTestId("manual-figure-sensors-chip").locator(".manual-notes")).toBeVisible();
  await expect(page.getByTestId("manual-figure-sensors-chip").locator(".manual-annotation-label").first()).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});
