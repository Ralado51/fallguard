/**
 * Acessibilidade em /care e /demo (PRD §10): teclado, foco visível, contraste e aria-live
 * nos alertas. Não substitui auditoria humana com leitor de tela (HV pendente).
 */
import { expect, test, type Page } from "@playwright/test";

const SESSION_KEY = "fallguard.demoSession";

async function useSession(page: Page, s: object) {
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(s)] as const);
}

async function contrastRatio(page: Page, selector: string): Promise<number> {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel) as HTMLElement | null;
    if (!el) return 0;
    const parse = (c: string) => (c.match(/\d+/g) ?? []).slice(0, 3).map(Number);
    const lum = (rgb: number[]) => {
      const [r, g, b] = rgb.map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const style = getComputedStyle(el);
    const fg = parse(style.color);
    let bgEl: HTMLElement | null = el;
    let bg = "rgba(0, 0, 0, 0)";
    while (bgEl && /rgba\(0, 0, 0, 0\)|transparent/.test(bg)) {
      bg = getComputedStyle(bgEl).backgroundColor;
      bgEl = bgEl.parentElement;
    }
    const bgRgb = parse(bg);
    const l1 = lum(fg);
    const l2 = lum(bgRgb);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }, selector);
}

test("/demo: link de pulo, foco visível por teclado, aria-live e contraste", async ({ page }) => {
  await page.goto("/demo");
  await expect(page.getByTestId("demo-session-id")).toBeVisible();

  // Primeiro Tab alcança o link de pulo e ele fica visível.
  await page.keyboard.press("Tab");
  const active = await page.evaluate(() => ({
    text: document.activeElement?.textContent,
    cls: document.activeElement?.className,
    outline: getComputedStyle(document.activeElement!).outlineStyle,
  }));
  expect(active.cls).toContain("skip-link");
  expect(active.outline).toBe("solid");

  // Todos os botões têm nome acessível; alerta tem role=alert + aria-live.
  const unnamed = await page.evaluate(() =>
    [...document.querySelectorAll("button")].filter((b) => !(b.textContent ?? "").trim() && !b.getAttribute("aria-label")).length,
  );
  expect(unnamed).toBe(0);
  const banner = page.locator('[role="status"]').first();
  await expect(banner).toHaveAttribute("aria-live", "polite");
  expect(await contrastRatio(page, '[role="status"]')).toBeGreaterThanOrEqual(4.5);

  // Ativação por teclado do pedido manual.
  await page.getByTestId("demo-manual-help").focus();
  await page.keyboard.press("Enter");
  const result = page.getByTestId("demo-manual-result");
  await expect(result).toBeVisible();
  await expect(result).toHaveAttribute("aria-live", "polite");
});

test("/demo: erro de backend fora é anunciado (role=alert, aria-live=assertive)", async ({ page }) => {
  await page.route("**/v1/demo/sessions", (r) => r.abort());
  await page.goto("/demo");
  const err = page.getByTestId("demo-error");
  await expect(err).toBeVisible();
  await expect(err).toHaveAttribute("role", "alert");
  await expect(err).toHaveAttribute("aria-live", "assertive");
});

test("/care: teclado, foco visível, alertas aria-live e contraste", async ({ page }) => {
  const s = await (await page.request.post("/v1/demo/sessions")).json();
  await useSession(page, s);
  await page.goto("/care");
  await expect(page.getByTestId("conn-state")).toContainText("Painel conectado ao servidor");

  // Alerta de sem cobertura (sessão nova sem heartbeat) é anunciado (ou a frase de estado na plataforma).
  if ((await page.getByTestId("platform-header").count()) > 0) {
    const state = page.getByTestId("care-state-sentence");
    await expect(state).toBeVisible();
    await expect(state).toHaveAttribute("role", "status");
    await expect(state).toHaveAttribute("aria-live", "polite");
    expect(await contrastRatio(page, '[data-testid="care-state-sentence"]')).toBeGreaterThanOrEqual(4.5);
  } else {
    const noCov = page.getByTestId("no-coverage");
    await expect(noCov).toBeVisible();
    await expect(noCov).toHaveAttribute("role", "alert");
    await expect(noCov).toHaveAttribute("aria-live", "assertive");
    expect(await contrastRatio(page, '[data-testid="no-coverage"]')).toBeGreaterThanOrEqual(4.5);
  }

  // Banner e cobertura com contraste adequado.
  expect(await contrastRatio(page, '[role="status"]')).toBeGreaterThanOrEqual(4.5);

  // Foco visível ao navegar por teclado: skip link → navegação do cabeçalho → botão.
  await page.keyboard.press("Tab"); // skip link
  const skipFocus = await page.evaluate(() => ({
    cls: document.activeElement?.className,
    outline: getComputedStyle(document.activeElement!).outlineStyle,
  }));
  expect(skipFocus.cls).toContain("skip-link");
  expect(skipFocus.outline).toBe("solid");
  // Foco visível no primeiro controle do cabeçalho (plataforma v1.2 ou cabeçalho antigo).
  await page.keyboard.press("Tab");
  const firstFocus = await page.evaluate(() => ({
    tag: document.activeElement?.tagName ?? "",
    cls: document.activeElement?.className ?? "",
    outline: getComputedStyle(document.activeElement!).outlineStyle,
  }));
  expect(["A", "BUTTON"]).toContain(firstFocus.tag);
  expect(firstFocus.outline).toBe("solid");
  if ((await page.getByTestId("platform-header").count()) === 0) {
    let navFocus = { tag: "", cls: "", outline: "" };
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press("Tab");
      navFocus = await page.evaluate(() => ({
        tag: document.activeElement?.tagName ?? "",
        cls: document.activeElement?.className ?? "",
        outline: getComputedStyle(document.activeElement!).outlineStyle,
      }));
      if (navFocus.tag === "A" && navFocus.cls.includes("fg-nav-link")) break;
    }
    expect(navFocus.tag).toBe("A");
    expect(navFocus.cls).toContain("fg-nav-link");
    expect(navFocus.outline).toBe("solid");
  }
  await page.getByRole("button", { name: "Reiniciar demo" }).focus();
  const focus = await page.evaluate(() => ({
    tag: document.activeElement?.tagName,
    outline: getComputedStyle(document.activeElement!).outlineStyle,
  }));
  expect(focus.tag).toBe("BUTTON");
  expect(focus.outline).toBe("solid");

  // Botões com nome acessível.
  const unnamed = await page.evaluate(() =>
    [...document.querySelectorAll("button")].filter((b) => !(b.textContent ?? "").trim() && !b.getAttribute("aria-label")).length,
  );
  expect(unnamed).toBe(0);

  // Fluxo completo por teclado: pedido manual → reconhecer → resolver.
  await page.getByTestId("manual-help").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("incident-status")).toHaveAttribute("data-status", "RECEIVED", { timeout: 10_000 });
  await page.getByTestId("ack-button").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("incident-status")).toHaveAttribute("data-status", "ACKNOWLEDGED");
  const platform = (await page.getByTestId("platform-header").count()) > 0;
  if (platform) {
    // "Resolvido" abre o campo de motivo em linha própria; confirmar envia.
    await page.getByTestId("resolve-button").focus();
    await page.keyboard.press("Enter");
  }
  const reason = page.getByTestId("resolve-reason");
  await reason.focus();
  await page.keyboard.type("teste por teclado");
  await page.getByTestId(platform ? "resolve-confirm" : "resolve-button").focus();
  await page.keyboard.press("Enter");
  if ((await page.getByTestId("platform-header").count()) > 0) {
    await expect(page.getByTestId("diary-entry").first()).toContainText("Resolvido");
  } else {
    await expect(page.getByTestId("incident-status")).toHaveAttribute("data-status", "RESOLVED");
  }
});
