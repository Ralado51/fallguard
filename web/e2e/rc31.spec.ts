/**
 * rc31 — camada técnica: seção "A inteligência por trás do cuidado", faixa "Construído para ser
 * verificável", rota /technology e links "Tecnologia" nos cabeçalhos. PT/EN.
 */
import { expect, test } from "@playwright/test";

const SESSION_KEY = "fallguard.demoSession";

test("rc31 home: seção 'A inteligência por trás do cuidado' com 5 cartões estáticos e CTA para /technology#decisao", async ({ page }) => {
  await page.goto("/");
  const sec = page.getByTestId("landing-intel");
  await expect(sec).toBeVisible();
  await expect(sec.getByRole("heading", { level: 2 })).toHaveText("A inteligência por trás do cuidado");
  await expect(sec).toContainText("Diferentes sensores. Uma decisão que pode ser explicada.");
  for (const [n, name] of [[1, "Visão"], [2, "Movimento"], [3, "Cobertura"], [4, "Fusão"], [5, "Mobilidade (experimental)"]] as const) {
    await expect(page.getByTestId(`landing-intel-card-${n}`)).toContainText(name);
    const anim = await page.getByTestId(`landing-intel-card-${n}`).evaluate((el) => getComputedStyle(el).animationName);
    expect(anim, `cartão ${n} sem animação`).toBe("none");
  }
  const cta = page.getByTestId("landing-intel-cta");
  await expect(cta).toHaveText("Veja como uma decisão acontece →");
  await expect(cta).toHaveAttribute("href", "/technology#decisao");
  // Ordem: depois de "Nenhum alerta. Mas está tudo bem?".
  const layers = await page.getByTestId("landing-layers").boundingBox();
  const intel = await sec.boundingBox();
  expect(intel!.y).toBeGreaterThan(layers!.y);
  await cta.click();
  await expect(page).toHaveURL(/\/technology#decisao$/);
  await expect(page.locator("#decisao")).toBeVisible();
});

test("rc31 home: faixa 'Construído para ser verificável' com números reais e botões", async ({ page }) => {
  await page.goto("/");
  const band = page.getByTestId("landing-verify");
  await expect(band).toBeVisible();
  await expect(band.getByRole("heading", { level: 2 })).toHaveText("Construído para ser verificável");
  await expect(page.getByTestId("landing-verify-item-1")).toContainText("351");
  await expect(page.getByTestId("landing-verify-item-1")).toContainText("testes de backend");
  await expect(page.getByTestId("landing-verify-item-2")).toContainText("20 → 1");
  await expect(page.getByTestId("landing-verify-item-2")).toContainText("um incidente");
  await expect(page.getByTestId("landing-verify-item-3")).toContainText("0");
  await expect(page.getByTestId("landing-verify-item-3")).toContainText("uploads de imagem");
  await expect(page.getByTestId("landing-verify-item-4")).toContainText("12");
  await expect(page.getByTestId("landing-verify-item-4")).toContainText("cenários sintéticos");
  await expect(page.getByTestId("landing-verify-note")).toHaveText("Resultados técnicos do protótipo; não representam validação clínica.");
  await expect(page.getByTestId("landing-verify-tech")).toHaveText("Explorar a tecnologia");
  await expect(page.getByTestId("landing-verify-tech")).toHaveAttribute("href", "/technology");
  await expect(page.getByTestId("landing-verify-github")).toHaveText("Ver no GitHub");
  await expect(page.getByTestId("landing-verify-github")).toHaveAttribute("href", "https://github.com/Ralado51/fallguard");
});

test("rc31 /technology: perguntas, #decisao, hardware, experimental, verificação e Fireworks/Fireworks Nexus (PT)", async ({ page }) => {
  await page.goto("/technology");
  await expect(page.getByTestId("platform-header")).toBeVisible();
  await expect(page.getByTestId("platform-footer")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tecnologia");
  for (const [id, q] of [
    ["bateria", "E se o celular ficar sem bateria?"],
    ["internet", "E se a internet cair?"],
    ["dois-sensores", "E se dois sensores identificarem a mesma queda?"],
    ["sem-resposta", "E se ninguém responder ao alerta?"],
    ["camera", "Minha mãe precisa ser filmada o tempo todo?"],
  ] as const) {
    const sec = page.getByTestId(`tech-${id}`);
    await expect(sec.getByRole("heading", { level: 2 })).toHaveText(q);
    await expect(sec).toContainText("Como funciona");
    await expect(page.getByTestId(`tech-${id}-status`)).toContainText("implementado e testado tecnicamente; sem validação clínica");
  }
  await expect(page.getByTestId("tech-bateria")).toContainText("sem cobertura nunca é “tudo bem”");
  await expect(page.getByTestId("tech-dois-sensores")).toContainText("20 envios simultâneos");
  await expect(page.getByTestId("tech-camera")).toContainText("0 uploads de imagem");
  // #decisao
  const dec = page.getByTestId("tech-decisao");
  await expect(dec).toContainText("Como uma decisão acontece");
  for (const n of [1, 2, 3, 4, 5]) await expect(page.getByTestId(`tech-decision-step-${n}`)).toBeVisible();
  await expect(page.getByTestId("tech-decision-link")).toHaveAttribute("href", "/care");
  // Hardware e experimental
  await expect(page.getByTestId("tech-hardware")).toContainText("ESP32-C3");
  await expect(page.getByTestId("tech-hardware")).toContainText("botões físicos");
  await expect(page.getByTestId("tech-experimental")).toContainText("Android e Wear OS");
  await expect(page.getByTestId("tech-experimental")).toContainText("sem aparelho físico");
  await expect(page.getByTestId("tech-experimental")).toContainText("provedor simulado");
  // Verificação e benchmark
  await expect(page.getByTestId("tech-verify")).toContainText("351 testes de backend");
  await expect(page.getByTestId("tech-verify-benchmark")).toHaveAttribute("href", "/benchmark");
  await expect(page.getByTestId("tech-build")).toContainText("Fireworks Nexus");
  // Não cita camada de IA/LLM nem nome de conta.
  const text = await page.locator("main").innerText();
  expect(text).not.toMatch(/\bLLM\b|inteligência artificial|camada de IA/i);
  expect(text).not.toMatch(/@[a-z0-9.-]+\.[a-z]{2,}/i);
});

test("rc31 /technology: link para um incidente existente e versão EN", async ({ page, request }) => {
  const s = await (await request.post("/v1/demo/sessions")).json();
  const inc = await (await request.post("/v1/incidents/manual", { headers: { Authorization: `Bearer ${s.token}` }, data: {} })).json();
  await page.addInitScript(([k, v]) => {
    localStorage.setItem(k, v);
    localStorage.setItem("fallguard.lang", "en");
  }, [SESSION_KEY, JSON.stringify(s)] as const);
  await page.goto("/technology");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Technology");
  await expect(page.getByTestId("tech-bateria").getByRole("heading", { level: 2 })).toHaveText("What if the phone runs out of battery?");
  await expect(page.getByTestId("tech-camera")).toContainText("0 image uploads");
  await expect(page.getByTestId("tech-decisao")).toContainText("How a decision happens");
  await expect(page.getByTestId("tech-hardware")).toContainText("FallGuard Edge hardware");
  await expect(page.getByTestId("tech-experimental")).toContainText("Implemented and turned off / experimental");
  await expect(page.getByTestId("tech-build")).toContainText("Development with Fireworks Nexus");
  await expect(page.getByTestId("tech-decision-link")).toHaveText("Open a sample incident");
  await expect(page.getByTestId("tech-decision-link")).toHaveAttribute("href", `/incidents/${inc.incident_id}`);
});

test("rc31 cabeçalhos: link 'Tecnologia'/'Technology' → /technology na landing e na plataforma", async ({ page }) => {
  await page.goto("/");
  const navLink = page.getByTestId("landing-anchor-tech");
  await expect(navLink).toBeVisible();
  await expect(navLink).toHaveText("Tecnologia");
  await expect(navLink).toHaveAttribute("href", "/technology");
  await navLink.click();
  await expect(page).toHaveURL(/\/technology$/);
  const pLink = page.getByTestId("platform-link-technology");
  await expect(pLink).toBeVisible();
  await expect(pLink).toHaveText("Tecnologia");
  await expect(pLink).toHaveAttribute("href", "/technology");
  // EN
  await page.addInitScript(() => localStorage.setItem("fallguard.lang", "en"));
  await page.goto("/");
  await expect(page.getByTestId("landing-anchor-tech")).toHaveText("Technology");
  await page.goto("/technology");
  await expect(page.getByTestId("platform-link-technology")).toHaveText("Technology");
});
