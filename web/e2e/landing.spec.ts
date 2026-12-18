/** Landing v1.2 (VITE_V12_UX=1): menu/âncoras, Entrar → /care pronto, modal Sensor (QR). */
import { expect, test } from "@playwright/test";

const SESSION_KEY = "fallguard.demoSession";

test("landing: menu curto, âncoras, casos rotulados, FAQ e menu técnico só no rodapé", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("landing-header")).toBeVisible();
  await expect(page.getByTestId("landing-badge")).toHaveText("Protótipo experimental · modo teste · sem validação clínica");
  // Novo posicionamento: problema da lacuna no hero + seção "Por que mais um?".
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Detectores de queda falham em silêncio.");
  await expect(page.getByText("Quando ficam na gaveta, sem bateria ou sem sinal, ninguém avisa.")).toBeVisible();
  await expect(page.getByText("Para quem cuida de uma pessoa idosa que passa o dia sozinha.")).toBeVisible();
  const why = page.getByTestId("landing-why");
  await expect(why).toContainText("Por que mais um?");
  await expect(why).toContainText("Mostra quando não está vigiando");
  await expect(why).toContainText("Usa o que já existe em casa");
  await expect(why).toContainText("Fecha o ciclo com uma pessoa");
  await expect(why).toContainText("Recebido ≠ reconhecido ≠ resolvido");
  await expect(page.getByTestId("landing-anchor-how")).toHaveAttribute("href", "#como-funciona");
  await expect(page.getByTestId("landing-anchor-cases")).toHaveAttribute("href", "#casos-de-uso");
  await expect(page.getByTestId("landing-anchor-care")).toHaveAttribute("href", "#para-o-cuidador");
  await expect(page.getByTestId("landing-anchor-faq")).toHaveAttribute("href", "#duvidas");
  await expect(page.getByTestId("landing-enter")).toHaveText("Entrar na plataforma");
  // Menu técnico NÃO fica no cabeçalho; só no rodapé.
  const header = page.getByTestId("landing-header");
  await expect(header.getByRole("link", { name: "Monitor" })).toHaveCount(0);
  await expect(header.getByRole("link", { name: "Benchmark" })).toHaveCount(0);
  await expect(page.getByTestId("landing-tech-footer").getByRole("link", { name: "Monitor" })).toBeVisible();
  await expect(page.getByTestId("landing-tech-footer").getByRole("link", { name: "Benchmark" })).toBeVisible();
  // 4 passos com troca de estado da ilustração (SVGs próprios e distintos).
  await expect(page.locator(".fg-landing-step")).toHaveCount(4);
  await expect(page.getByTestId("how-illu-1")).toBeVisible();
  await page.getByTestId("landing-step-2").click();
  await expect(page.getByTestId("landing-illustration")).toContainText("Possível impacto");
  await expect(page.getByTestId("how-illu-2")).toBeVisible();
  await page.getByTestId("landing-step-3").click();
  await expect(page.getByTestId("landing-illustration")).toContainText("sem sinal");
  await expect(page.getByTestId("how-illu-3")).toBeVisible();
  await page.getByTestId("landing-step-4").click();
  await expect(page.getByTestId("how-illu-4")).toBeVisible();
  await expect(page.getByTestId("how-illu-4")).toContainText("recebido");
  await expect(page.getByTestId("how-illu-4")).toContainText("reconhecido");
  await expect(page.getByTestId("how-illu-4")).toContainText("resolvido");
  // 5 casos com rótulos LIVE/REPLAY/SYNTHETIC.
  for (const i of [1, 2, 3, 4, 5]) {
    await expect(page.getByTestId(`landing-case-${i}`)).toBeVisible();
  }
  await expect(page.getByTestId("landing-case-1")).toContainText("LIVE");
  await expect(page.getByTestId("landing-case-4")).toContainText("SYNTHETIC");
  await expect(page.getByTestId("landing-case-5")).toContainText("LIVE");
  await expect(page.getByTestId("landing-case-5")).not.toContainText("REPLAY");
  await expect(page.getByTestId("landing-case-5")).toContainText("sinal ao vivo; cobertura experimental");
  // CTA do hero é o botão primário mais forte.
  await expect(page.getByTestId("landing-enter-hero")).toHaveClass(/fg-btn-primary/);
  // Para o cuidador: estado em uma frase e ciclo do alerta.
  const mock = page.getByTestId("landing-care-mock");
  await expect(mock).toContainText("NÃO significa que a pessoa está segura");
  await expect(mock).toContainText("Recebido");
  await expect(mock).toContainText("Reconhecido");
  await expect(mock).toContainText("Resolvido");
  // FAQ: 9 perguntas, incluindo 192, 24 h, sem cadastro e "Por que este?" com DOIs.
  await expect(page.getByTestId("landing-faq").locator("details")).toHaveCount(9);
  const faq = page.getByTestId("landing-faq");
  await expect(faq).toContainText("não substitui o 192");
  await expect(faq).toContainText("24 h");
  await expect(faq).toContainText("sem nome, telefone ou conta");
  await expect(faq).toContainText("não promete detectar tudo");
  const whyFaq = page.getByTestId("landing-faq-why");
  await whyFaq.locator("summary").click();
  await expect(whyFaq).toContainText("Já existem detectores de queda. Por que este?");
  await expect(whyFaq).toContainText("descrevem o problema");
  await expect(whyFaq).toContainText("não foi validado clinicamente");
  await expect(whyFaq).toContainText("80%");
  await expect(whyFaq).toContainText("30%");
  await expect(whyFaq).toContainText("6% de 3.091");
  const refs = page.getByTestId("landing-faq-refs");
  await expect(refs.getByRole("link", { name: /10.1136\/bmj\.a2227/ })).toHaveAttribute("href", "https://doi.org/10.1136/bmj.a2227");
  await expect(refs.getByRole("link", { name: /10\.1017\/S0144686X12000803/ })).toHaveAttribute("href", "https://doi.org/10.1017/S0144686X12000803");
});

test("Entrar na plataforma cria/reaproveita sessão isolada e abre /care pronto com nomes fictícios", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("landing-enter-hero").click();
  await expect(page).toHaveURL(/\/care$/);
  await expect(page.getByTestId("session-id")).toContainText("session-");
  await expect(page.getByText("Pessoa monitorada (fictícia)")).toBeVisible();
  await expect(page.getByText("Cuidador (fictício)")).toBeVisible();
  await expect(page.getByTestId("sensor-modal-open")).toBeVisible();
  const first = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || "{}"), SESSION_KEY);
  expect(first.session_id).toMatch(/^session-/);
  // Voltar à landing e entrar de novo reaproveita a sessão válida (não cria outra).
  await page.goto("/");
  await page.getByTestId("landing-enter").click();
  await expect(page).toHaveURL(/\/care$/);
  const second = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || "{}"), SESSION_KEY);
  expect(second.session_id).toBe(first.session_id);
});

test("modal Sensor: abre com foco, QR/link, Esc fecha e devolve o foco", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("landing-enter-hero").click();
  await expect(page).toHaveURL(/\/care$/);
  const opener = page.getByTestId("sensor-modal-open");
  await expect(opener).toHaveText("Sensor");
  await opener.click();
  const dialog = page.getByTestId("sensor-modal-dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute("aria-modal", "true");
  await expect(dialog).toContainText("Sem sensor por perto? Simule no celular");
  await expect(page.getByTestId("sensor-modal-steps").locator("li")).toHaveCount(3);
  await expect(dialog).toContainText("Aponte a câmera do celular para o QR.");
  await expect(dialog).toContainText("Toque em Iniciar e deixe a tela ligada");
  await expect(dialog).toContainText("até 24 h");
  await expect(page.getByTestId("sensor-modal-qr").locator("svg")).toBeVisible();
  // A URL de pareamento não aparece em texto; só via botão "Copiar link".
  await expect(dialog).not.toContainText("#pair=");
  await expect(dialog).not.toContainText("capture.html");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByTestId("sensor-modal-copy").click();
  await expect(page.getByTestId("sensor-modal-copy")).toHaveText("Link copiado");
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain("/capture.html#pair=");
  // Foco vai para dentro do modal.
  const focusedInDialog = await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'));
  expect(focusedInDialog).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  const focusBack = await page.evaluate(() => document.activeElement?.getAttribute("data-testid"));
  expect(focusBack).toBe("sensor-modal-open");
});

test("landing en + mobile 390px sem overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem("fallguard.lang", "en"));
  await page.goto("/");
  await expect(page.getByTestId("landing-enter")).toHaveText("Enter the platform");
  await expect(page.getByTestId("landing-anchor-faq")).toHaveText("FAQ");
  await expect(page.getByTestId("landing-faq")).toContainText("Is it a medical device?");
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(over).toBeLessThanOrEqual(1);
  await page.getByTestId("landing-enter").click();
  await expect(page).toHaveURL(/\/care$/);
  await page.getByTestId("sensor-modal-open").click();
  await expect(page.getByTestId("sensor-modal-dialog")).toContainText("No sensor nearby? Simulate on your phone");
  await expect(page.getByTestId("sensor-modal-copy")).toHaveText("Copy link");
  const overModal = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overModal).toBeLessThanOrEqual(1);
});
