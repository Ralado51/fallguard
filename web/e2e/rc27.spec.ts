/**
 * rc27 — /benchmark no visual da plataforma v1.2, acesso pelo bloco "Conheça a tecnologia"
 * e fallback honesto de commit. Cenários SINTÉTICOS autorais; não mede desempenho clínico.
 */
import { expect, test } from "@playwright/test";

const V12 = process.env.FG_E2E_V12 !== "0";

test("rc27 /benchmark: layout da plataforma, selo SYNTHETIC e tabela com 3 detectores", async ({ page }) => {
  await page.goto("/benchmark");
  await expect(page.getByTestId("platform-header")).toBeVisible();
  await expect(page.getByTestId("platform-footer")).toBeVisible();
  if (V12) {
    await expect(page.getByTestId("platform-footer").getByRole("link", { name: "Monitor" })).toHaveCount(0);
    await expect(page.getByTestId("platform-footer").getByRole("link", { name: "Demonstração" })).toHaveCount(0);
  } else {
    // v1.1 (flags 0): PlatformFooter mantém os links antigos.
    await expect(page.getByTestId("platform-footer").getByRole("link", { name: "Monitor" })).toHaveAttribute("href", "/monitor");
    await expect(page.getByTestId("platform-footer").getByRole("link", { name: "Demonstração" })).toHaveAttribute("href", "/demo");
  }
  await expect(page.locator(".fg-site-header")).toHaveCount(0);
  await expect(page.getByText("Trocar sessão")).toHaveCount(0);
  await expect(page.getByTestId("benchmark-synthetic-banner")).toContainText("dados SINTÉTICOS");
  await expect(page.getByTestId("benchmark-intro")).toContainText("SYNTHETIC");
  await expect(page.getByTestId("benchmark-intro")).toContainText("dados inventados");
  await expect(page.getByTestId("benchmark-intro")).toContainText("Não mede desempenho clínico");
  const table = page.getByTestId("benchmark-table");
  for (const det of ["VISION", "IMU", "FUSION"]) await expect(table).toContainText(det);
  await expect(table.locator("tbody tr")).toHaveCount(3);
  await expect(page.getByTestId("benchmark-label")).toContainText("synthetic-benchmark-scenarios-v1");
  await expect(page.getByTestId("benchmark-label")).toContainText("SHA-256");
  await expect(page.getByTestId("benchmark-reproduce")).toContainText("uv run python -m app.benchmark");
  await expect(page.getByTestId("benchmark-reproduce")).toContainText("seed");
  await expect(page.getByTestId("benchmark-errors")).toContainText("syn-adl-02");
  await expect(page.getByTestId("benchmark-limitations")).toBeVisible();
  // Commit: SHA real do build ou o texto honesto de fallback — nunca valor inventado.
  await expect(page.getByTestId("benchmark-commit")).toHaveText(/^([0-9a-f]{7,40}|não registrado neste build)$/);
});

test("rc27 /benchmark: commit unknown vira 'não registrado neste build'", async ({ page }) => {
  await page.route("**/v1/benchmark", async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    body.reproduce = { ...body.reproduce, commit: "unknown" };
    await route.fulfill({ response: res, json: body });
  });
  await page.goto("/benchmark");
  await expect(page.getByTestId("benchmark-commit")).toHaveText("não registrado neste build");
  await expect(page.getByTestId("benchmark-commit")).not.toContainText("unknown");
});

test("rc27 home: link do benchmark dentro de 'Conheça a tecnologia' (PT e EN) e link do rodapé", async ({ page }) => {
  await page.goto("/");
  if (!V12) {
    // v1.1 (flags 0): home antiga intacta, com seus links para /demo e /monitor.
    await expect(page.getByRole("link", { name: /benchmark sintético/ }).first()).toHaveAttribute("href", "/benchmark");
    await expect(page.locator('a[href="/demo"]').first()).toBeVisible();
    await expect(page.locator('a[href="/monitor"]').first()).toBeVisible();
    return;
  }
  const faq = page.getByTestId("landing-faq");
  const btn = faq.locator("h3 button").filter({ hasText: "Conheça a tecnologia" });
  await expect(btn).toHaveAttribute("aria-expanded", "false");
  expect(await page.getByTestId("landing-faq-tech-benchmark").evaluate((el) => el.closest("[inert]") !== null)).toBe(true);
  await btn.click();
  const link = page.getByTestId("landing-faq-tech-benchmark");
  await expect(link).toBeVisible();
  await expect(link).toHaveText("Benchmark (dados sintéticos)");
  await expect(link).toHaveAttribute("href", "/benchmark");
  const monLink = page.getByTestId("landing-faq-tech-monitor");
  await expect(monLink).toBeVisible();
  await expect(monLink).toHaveText("Replay de sensor (ferramenta técnica)");
  await expect(monLink).toHaveAttribute("href", "/monitor");
  await link.click();
  await expect(page).toHaveURL(/\/benchmark$/);
  await expect(page.getByTestId("platform-header")).toBeVisible();
  await expect(page.getByTestId("benchmark-table")).toBeVisible();
  await expect(page.getByTestId("platform-footer").getByRole("link", { name: "Benchmark" })).toHaveAttribute("href", "/benchmark");

  await page.addInitScript(() => localStorage.setItem("fallguard.lang", "en"));
  await page.goto("/");
  const enBtn = page.getByTestId("landing-faq").locator("h3 button").filter({ hasText: "Meet the technology" });
  await enBtn.click();
  await expect(page.getByTestId("landing-faq-tech-benchmark")).toHaveText("Benchmark (synthetic data)");
  await expect(page.getByTestId("landing-faq-tech-benchmark")).toHaveAttribute("href", "/benchmark");
  await expect(page.getByTestId("landing-faq-tech-monitor")).toHaveText("Sensor replay (technical tool)");
  await expect(page.getByTestId("landing-faq-tech-monitor")).toHaveAttribute("href", "/monitor");
});

test("rc27 'Mais' do cabeçalho antigo continua abrindo o link do benchmark", async ({ page }) => {
  await page.goto("/monitor");
  const more = page.locator(".fg-nav-more summary");
  await expect(more).toBeVisible();
  await more.click();
  const link = page.getByTestId("nav-more-benchmark");
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", "/benchmark");
  await link.click();
  await expect(page).toHaveURL(/\/benchmark$/);
  await expect(page.getByTestId("platform-header")).toBeVisible();
});

test("rc27 fluxo v1.2 landing → /care → incidente: sem links visíveis para /demo ou /monitor; /care cria sessão", async ({ page, request }) => {
  await page.goto("/");
  const platform = (await page.getByTestId("landing-header").count()) > 0;
  if (!platform) {
    // v1.1 (flags 0) intacta: /care sem sessão continua orientando e com links antigos.
    await page.goto("/care");
    await expect(page.getByTestId("no-session")).toBeVisible();
    return;
  }
  const visibleDemoMonitor = () =>
    page.evaluate(() =>
      [...document.querySelectorAll<HTMLAnchorElement>('a[href="/demo"], a[href="/monitor"]')].filter((a) => {
        if (a.closest("[inert]")) return false;
        const r = a.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && getComputedStyle(a).visibility !== "hidden";
      }).length,
    );
  expect(await visibleDemoMonitor()).toBe(0);
  await page.getByTestId("landing-enter-hero").click();
  await expect(page).toHaveURL(/\/care$/);
  await expect(page.getByTestId("platform-header")).toBeVisible();
  await expect(page.getByTestId("no-session")).toHaveCount(0);
  const session = await expect
    .poll(async () => page.evaluate(() => {
      const raw = localStorage.getItem("fallguard.demoSession");
      return raw ? (JSON.parse(raw) as { token?: string }).token : null;
    }))
    .toBeTruthy()
    .then(() => page.evaluate(() => JSON.parse(localStorage.getItem("fallguard.demoSession")!) as { token: string; session_id: string }));
  expect(await visibleDemoMonitor()).toBe(0);
  const inc = await (await request.post("/v1/incidents/manual", { headers: { Authorization: `Bearer ${session.token}` }, data: {} })).json();
  await page.goto(`/incidents/${inc.incident_id}`);
  await expect(page.getByTestId("platform-header")).toBeVisible();
  await expect(page.getByTestId("incident-human-title")).toBeVisible();
  expect(await visibleDemoMonitor()).toBe(0);
  // Ferramentas técnicas continuam acessíveis por URL direta.
  await page.goto("/demo");
  await expect(page.getByText("MODO TESTE")).toBeVisible();
  await page.goto("/monitor");
  await expect(page.getByText("Monitor de sensores")).toBeVisible();
});
