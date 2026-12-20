/** Landing v1.2 (VITE_V12_UX=1): menu/âncoras, Entrar → /care pronto, modal Sensor (QR). */
import { expect, test } from "@playwright/test";

const SESSION_KEY = "fallguard.demoSession";

test("landing: história, diferencial, como funciona, demonstração, privacidade, encerramento e FAQ", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("landing-header")).toBeVisible();
  await expect(page.getByTestId("landing-badge")).toHaveText("Protótipo experimental · modo teste · sem validação clínica");
  // Hero: história antes da tecnologia.
  await expect(page.getByText("Detecção de quedas e acompanhamento da mobilidade")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Cleusa tem 73 anos. Mora sozinha. E se ela cair?");
  await expect(page.getByText("O FallGuard identifica sinais de possíveis quedas e alerta quem cuida, mesmo à distância. E mostra quando o monitoramento deixa de funcionar.")).toBeVisible();
  await expect(page.getByTestId("landing-enter-hero")).toContainText("Experimentar o FallGuard");
  await expect(page.getByTestId("landing-enter-hero")).toContainText("→");
  await expect(page.getByText("Protótipo em desenvolvimento · Demonstração com dados de teste · Sem envio de vídeo")).toBeVisible();
  // A história (seção de texto reaproveitada).
  const story = page.getByTestId("landing-why");
  await expect(story).toContainText("A história");
  await expect(story).toContainText("Tudo começou dentro de casa.");
  await expect(story).toContainText("Cleusa é mãe da Raquel. Aos 73 anos, ela mora sozinha.");
  await expect(story).toContainText("se ela cair e não conseguir alcançar o celular, como vamos saber?");
  await expect(page.getByTestId("landing-story-note")).toContainText("História real, contada com autorização. A demonstração leva o nome da Cleusa; os registros exibidos vêm de testes feitos pela equipe.");
  // Diferencial (4 pontos, sem estados técnicos).
  const layers = page.getByTestId("landing-layers");
  await expect(layers).toBeVisible();
  await expect(layers).toContainText("Nenhum alerta. Mas está tudo bem?");
  await expect(layers).toContainText("Existe diferença entre não detectar uma queda e não conseguir detectar.");
  await expect(layers).toContainText("O celular ficou sobre a mesa, a câmera perdeu a conexão");
  for (const n of [1, 2, 3, 4]) await expect(page.getByTestId(`landing-layer-${n}`)).toBeVisible();
  await expect(layers).toContainText("Possível queda");
  await expect(layers).toContainText("Sem cobertura");
  await expect(layers).toContainText("Pedido de ajuda");
  await expect(layers).toContainText("Acompanhamento");
  await expect(layers).toContainText("Quem viu o alerta e se ele foi resolvido");
  await expect(layers).not.toContainText("LIVE");
  await expect(layers).not.toContainText("ESP32-C3");
  await expect(page.getByTestId("landing-anchor-how")).toHaveAttribute("href", "#como-funciona");
  await expect(page.getByTestId("landing-anchor-cases")).toHaveAttribute("href", "#casos");
  await expect(page.getByTestId("landing-anchor-care")).toHaveAttribute("href", "#familia");
  await expect(page.getByTestId("landing-anchor-faq")).toHaveAttribute("href", "#duvidas");
  await expect(page.getByTestId("landing-enter")).toHaveText("Experimentar a demonstração");
  // Menu técnico NÃO fica no cabeçalho; só no rodapé.
  const header = page.getByTestId("landing-header");
  await expect(header.getByRole("link", { name: "Monitor" })).toHaveCount(0);
  await expect(header.getByRole("link", { name: "Benchmark" })).toHaveCount(0);
  await expect(page.getByTestId("landing-tech-footer").getByRole("link", { name: "Monitor" })).toHaveCount(0);
  await expect(page.getByTestId("landing-tech-footer").getByRole("link", { name: "Demonstração" })).toHaveCount(0);
  await expect(page.getByTestId("landing-tech-footer").getByRole("link", { name: "Benchmark" })).toBeVisible();
  // Como funciona: 4 passos + 4 imagens (ilustração das 4 camadas).
  await expect(page.locator("#como-funciona")).toContainText("Da rotina da Cleusa até quem cuida dela.");
  for (const step of ["Acompanhar", "Identificar", "Compreender", "Agir"]) {
    await expect(page.locator("#como-funciona")).toContainText(step);
  }
  await expect(page.getByTestId("landing-step-1")).toBeVisible();
  await expect(page.getByTestId("landing-step-4")).toBeVisible();
  await expect(page.locator('[data-testid^="how-frame-"]')).toHaveCount(4);
  await expect(page.locator('[data-testid="image-placeholder"]')).toHaveCount(0);
  await expect(page.getByText(/^imagem:/)).toHaveCount(0);
  await page.locator("#como-funciona").scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, 700));
  await expect(page.getByTestId("how-chip")).toBeVisible();
  // Demonstração: timeline ilustrativa 14:32:05 → 14:38:12 (6 eventos) + aviso + botão.
  const demo = page.getByTestId("landing-demo");
  await expect(demo).toContainText("O que acontece depois de uma possível queda?");
  await expect(page.getByTestId("landing-demo-warning")).toHaveText("Simulação ilustrativa, não representa tempos de resposta medidos.");
  for (const i of [1, 2, 3, 4, 5, 6]) await expect(page.getByTestId(`landing-case-${i}`)).toBeVisible();
  await expect(demo).toContainText("14:32:05");
  await expect(demo).toContainText("14:38:12");
  await expect(demo).toContainText("Possível queda detectada");
  await expect(demo).toContainText("Aviso enviado ao cuidador");
  await expect(demo).toContainText("Cuidadora vê o alerta");
  await expect(demo).toContainText("Caso resolvido");
  await expect(page.getByTestId("landing-demo-simulate")).toHaveText("Simular uma possível queda →");
  // Privacidade: título + 2 parágrafos.
  const priv = page.getByTestId("landing-privacy");
  await expect(priv).toContainText("Acompanhar sem invadir.");
  await expect(priv).toContainText("A câmera analisa os movimentos diretamente no aparelho. As imagens não são enviadas ao servidor.");
  await expect(priv).toContainText("O cuidador acompanha informações sobre acontecimentos, não uma transmissão da vida privada de alguém.");
  await expect(priv).not.toContainText(/efêmera|apagada a qualquer momento|sem nome, telefone ou localização/i);
  // Encerramento.
  await expect(page.getByTestId("landing-care-enter")).toContainText("Conheça a demonstração →");
  await expect(page.locator("#familia")).toContainText("A autonomia é dela. O cuidado é compartilhado.");
  await expect(page.locator("#familia")).toContainText("Protótipo experimental, sem validação clínica. Não previne quedas, não substitui supervisão humana nem aciona serviços de emergência.");
  await expect(page.locator("#familia")).not.toContainText("Quem cuida vê a lacuna e o ciclo.");
  // FAQ: 10 perguntas em acordeão, incluindo "Conheça a tecnologia" recolhido com os detalhes técnicos.
  const faq = page.getByTestId("landing-faq");
  await expect(faq).toContainText("Dúvidas frequentes");
  await expect(faq.locator("h3 button")).toHaveCount(10);
  await expect(faq).toContainText("não substitui o 192");
  await expect(faq).toContainText("validade limitada");
  await expect(faq).toContainText("sem nome, telefone ou conta");
  await expect(faq).toContainText("não promete detectar tudo");
  const whyFaq = page.getByTestId("landing-faq-why");
  await whyFaq.locator("h3 button").click();
  await expect(whyFaq).toContainText("Já existem detectores de queda. Por que este?");
  await expect(whyFaq).toContainText("80%");
  await expect(whyFaq).toContainText("6% de 3.091");
  const refs = page.getByTestId("landing-faq-refs");
  await expect(refs.getByRole("link", { name: /10.1136\/bmj\.a2227/ })).toHaveAttribute("href", "https://doi.org/10.1136/bmj.a2227");
  await expect(refs.getByRole("link", { name: /10\.1017\/S0144686X12000803/ })).toHaveAttribute("href", "https://doi.org/10.1017/S0144686X12000803");
  // "Conheça a tecnologia": recolhido por padrão; contém ESP32-C3 + GY-521, cobertura v2 · ACCEL/GYRO e estados técnicos.
  const techBtn = faq.locator("h3 button").filter({ hasText: "Conheça a tecnologia" });
  await expect(techBtn).toHaveAttribute("aria-expanded", "false");
  await techBtn.click();
  await expect(faq).toContainText("ESP32-C3 + GY-521");
  await expect(faq).toContainText("Cobertura v2 · ACCEL/GYRO");
  await expect(faq).toContainText("LIVE, em teste, experimental e sintético");
  const techBench = page.getByTestId("landing-faq-tech-benchmark");
  await expect(techBench).toHaveText("Benchmark (dados sintéticos)");
  await expect(techBench).toHaveAttribute("href", "/benchmark");
  const techMon = page.getByTestId("landing-faq-tech-monitor");
  await expect(techMon).toHaveText("Replay de sensor (ferramenta técnica)");
  await expect(techMon).toHaveAttribute("href", "/monitor");
});

test("Entrar na plataforma cria/reaproveita sessão isolada e abre /care pronto com nomes fictícios", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("landing-enter-hero").click();
  await expect(page).toHaveURL(/\/care$/);
  await expect(page.getByTestId("session-id")).toContainText("session-");
  if ((await page.getByTestId("platform-header").count()) > 0) {
    await expect(page.getByRole("heading", { name: "Diário da Dona Cleusa" })).toBeVisible();
  } else {
    await expect(page.getByText("Pessoa monitorada (fictícia)")).toBeVisible();
  }
  await expect(page.getByText("Cuidadora (fictícia)").first()).toBeVisible();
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
  await expect(opener).toContainText(/Sensor/);
  await opener.click();
  const dialog = page.getByTestId("sensor-modal-dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute("aria-modal", "true");
  await expect(dialog).toContainText("Sem sensor por perto? Simule no celular");
  await expect(page.getByTestId("sensor-modal-steps").locator("li")).toHaveCount(3);
  await expect(dialog).toContainText("Aponte a câmera do celular para o QR.");
  await expect(dialog).toContainText("Toque em Iniciar e deixe a tela ligada");
  await expect(dialog.getByTestId("sensor-modal-valid-until")).toContainText("Válida até");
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
  await expect(page.getByTestId("landing-enter")).toHaveText("Try the demo");
  await expect(page.getByTestId("landing-anchor-faq")).toHaveText("FAQ");
  await expect(page.getByTestId("landing-faq")).toContainText("Is it a medical device?");
  await expect(page.getByTestId("landing-faq")).toContainText("Frequently asked questions");
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(over).toBeLessThanOrEqual(1);
  await page.getByTestId("landing-enter").click();
  await expect(page).toHaveURL(/\/care$/);
  await page.getByTestId("sensor-modal-open").click();
  await expect(page.getByTestId("sensor-modal-dialog")).toContainText("No sensor nearby? Simulate on your phone");
  await expect(page.getByTestId("sensor-modal-valid-until")).toContainText("Valid until");
  await expect(page.getByTestId("sensor-modal-copy")).toHaveText("Copy link");
  const overModal = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overModal).toBeLessThanOrEqual(1);
});


test("rc20: imagens ilustrativas de IA carregam em AVIF/WebP com alt, sem placeholder e selos", async ({ page }) => {
  await page.goto("/");
  const imgs = page.locator('img[data-testid^="landing-image-"]');
  await expect(imgs).toHaveCount(11);
  await expect(page.getByTestId("image-placeholder")).toHaveCount(0);
  await expect(page.getByText(/^imagem:/)).toHaveCount(0);

  // Hero: eager + fetchpriority=high; demais lazy + decoding=async.
  const hero = page.getByTestId("landing-image-hero");
  await expect(hero).toHaveAttribute("loading", "eager");
  await expect(hero).toHaveAttribute("fetchpriority", "high");
  await expect(hero).toHaveAttribute("decoding", "async");
  const lazy = page.getByTestId("landing-image-case5");
  await expect(lazy).toHaveAttribute("loading", "lazy");
  await expect(lazy).toHaveAttribute("decoding", "async");

  // <picture> com AVIF + WebP e srcset com -sm e normal; mesma origem (sem CDN).
  await expect(page.locator('picture source[type="image/avif"]')).toHaveCount(11);
  await expect(page.locator('picture source[type="image/webp"]')).toHaveCount(11);
  const srcsets = await page.locator('picture source[type="image/avif"]').evaluateAll((els) => els.map((e) => e.getAttribute("srcset") ?? ""));
  for (const srcset of srcsets) {
    expect(srcset).toMatch(/-sm\.avif 716w/);
    expect(srcset).toMatch(/\.avif \d+w/);
    expect(srcset).not.toMatch(/https?:\/\//);
  }
  const srcs = await imgs.evaluateAll((els) => els.map((e) => (e as HTMLImageElement).src));
  for (const src of srcs) expect(src).toContain("/images/landing/");

  // Todas as imagens carregam (naturalWidth > 0) e têm alt descritivo + aviso de IA.
  for (const el of await imgs.all()) await el.scrollIntoViewIfNeeded();
  await expect
    .poll(
      async () =>
        page.evaluate(
          () =>
            [...document.querySelectorAll('img[data-testid^="landing-image-"]')].filter(
              (i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 0,
            ).length,
        ),
      { timeout: 30_000 },
    )
    .toBe(11);
  const alts = await imgs.evaluateAll((els) => els.map((e) => (e as HTMLImageElement).alt));
  for (const alt of alts) {
    expect(alt.length).toBeGreaterThan(20);
    expect(alt).toMatch(/imagem ilustrativa gerada por IA/i);
  }

  // how1 mantém visível o selo "experimental"; caso 3 (relógio fora do pulso) indica "Relógio inteligente em teste".
  await expect(page.getByTestId("how1-experimental")).toHaveText("experimental");
  await page.getByTestId("landing-case-3").scrollIntoViewIfNeeded();
  await expect(page.getByTestId("case3-watch-test")).toHaveText("Relógio inteligente em teste");
  await expect(page.getByTestId("case3-watch-test")).toBeVisible();
});
