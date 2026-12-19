/**
 * Modo avaliação v1.2 (VITE_V12_UX=1): um toque cria sessão isolada; testes rápidos;
 * parear celular por QR/link com o token só no fragmento, apagado antes de qualquer envio;
 * opções avançadas recolhidas. pt-BR e en, mobile sem overflow.
 */
import { expect, test } from "@playwright/test";

const SESSION_KEY = "fallguard.demoSession";

test("um toque entra como cuidador com sessão isolada (Home e /demo) e não expõe token na URL", async ({ page }) => {
  await page.goto("/");
  const btn = page.getByTestId("landing-enter");
  await expect(btn).toHaveText("Experimentar a demonstração");
  await btn.click();
  await expect(page).toHaveURL(/\/care$/);
  await expect(page.getByTestId("session-id")).toContainText("session-");
  const first = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || "{}"), SESSION_KEY);
  expect(first.session_id).toMatch(/^session-/);
  expect(page.url()).not.toContain(first.token);
  expect(page.url()).not.toContain(first.session_id);

  // /demo com sessão existente pergunta "Continuar a atual" ou "Criar uma nova".
  await page.goto("/demo");
  await expect(page.getByTestId("quick-tests")).toBeVisible();
  for (const id of ["synthetic", "camera", "phone", "motion", "benchmark"]) {
    await expect(page.getByTestId(`quick-test-${id}`)).toBeVisible();
  }
  await expect(page.getByTestId("quick-test-camera")).toContainText("LIVE");
  await expect(page.getByTestId("quick-test-synthetic")).toContainText("SYNTHETIC");
  await expect(page.getByTestId("eval-enter-caregiver")).toBeVisible();
  await page.getByTestId("eval-enter-caregiver").click();
  await expect(page.getByTestId("demo-session-choice")).toContainText("Continuar a atual");
  await page.getByTestId("demo-new-session").click();
  await expect(page).toHaveURL(/\/care$/);
  const second = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || "{}"), SESSION_KEY);
  expect(second.session_id).toMatch(/^session-/);
  expect(second.session_id).not.toBe(first.session_id);
  expect(page.url()).not.toContain(second.token);
  // Cabeçalho fixo mostra a sessão atual e "Trocar sessão".
  await expect(page.getByTestId("header-session")).toContainText("Sessão atual:");
  await expect(page.getByTestId("switch-session")).toBeVisible();
});

test("Parear celular: QR/link abre /capture.html preenchida sem token persistente na URL", async ({ page, context }) => {
  await page.goto("/");
  await page.getByTestId("landing-enter").click();
  await expect(page).toHaveURL(/\/care$/);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByTestId("sensor-modal-open").click();
  const panel = page.getByTestId("sensor-modal-dialog");
  await expect(panel).toBeVisible();
  await expect(page.getByTestId("sensor-modal-qr").locator("svg")).toBeVisible();
  await expect(panel).not.toContainText("#pair=");
  await page.getByTestId("sensor-modal-copy").click();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toBeTruthy();
  expect(link!).toContain("/capture.html#pair=");
  expect(link!).not.toContain("?");
  const session = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || "{}"), SESSION_KEY);
  expect(link!).not.toContain(session.session_id); // sessão vai codificada no fragmento

  const phone = await context.newPage();
  const urls: string[] = [];
  phone.on("request", (r) => urls.push(r.url()));
  await phone.goto(link!);
  await expect(phone.getByTestId("capture-paired-title")).toContainText("Toque para iniciar, segure o celular, veja o resultado no painel.");
  // Fragmento apagado antes de qualquer envio; token nunca aparece em URL/rede.
  await expect.poll(() => phone.url()).not.toContain("#pair=");
  expect(phone.url()).not.toContain(session.token);
  expect(urls.some((u) => u.includes(session.token))).toBe(false);
  // Opções avançadas fechadas por padrão; formulário técnico não visível.
  const adv = phone.getByTestId("capture-advanced-toggle");
  await expect(adv).toHaveAttribute("aria-expanded", "false");
  await expect(phone.getByTestId("capture-session-id")).toBeHidden();
  // Nenhuma chave nova de storage gravada pela página de captura.
  const keysBefore = await page.evaluate(() => Object.keys(localStorage).sort());
  const keysAfter = await phone.evaluate(() => Object.keys(localStorage).sort());
  expect(keysAfter).toEqual(keysBefore);
  // Abrindo as opções avançadas, os campos estão preenchidos e o token só em memória.
  await adv.click();
  await expect(adv).toHaveAttribute("aria-expanded", "true");
  await expect(phone.getByTestId("capture-session-id")).toHaveValue(session.session_id);
  await expect(phone.getByTestId("capture-subject-ref")).toHaveValue(session.subject_ref);
  await expect(phone.getByTestId("capture-token")).toHaveValue(session.token);
  expect(phone.url()).not.toContain(session.token);
  await phone.close();
});

test("modo avaliação em en e mobile sem rolagem horizontal", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem("fallguard.lang", "en"));
  await page.goto("/");
  await expect(page.getByTestId("landing-enter")).toHaveText("Try the demo");
  const overHome = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overHome).toBeLessThanOrEqual(1);
  await page.getByTestId("landing-enter").click();
  await expect(page).toHaveURL(/\/care$/);
  await page.getByTestId("sensor-modal-open").click();
  await expect(page.getByTestId("sensor-modal-dialog")).toBeVisible();
  await expect(page.getByTestId("sensor-modal-dialog")).toContainText("No sensor nearby? Simulate on your phone");
  const overCare = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overCare).toBeLessThanOrEqual(1);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByTestId("sensor-modal-copy").click();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  const phone = await page.context().newPage();
  await phone.setViewportSize({ width: 390, height: 844 });
  await phone.addInitScript(() => localStorage.setItem("fallguard.lang", "en"));
  await phone.goto(link!);
  await expect(phone.getByTestId("capture-paired-title")).toContainText("Tap to start, hold the phone, see the result on the dashboard.");
  await expect(phone.getByTestId("capture-advanced-toggle")).toHaveText("View technical details");
  const overCapture = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overCapture).toBeLessThanOrEqual(1);
  await phone.close();
});
