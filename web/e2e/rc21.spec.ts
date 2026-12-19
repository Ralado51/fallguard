/**
 * rc21: landing com conteúdo visível por padrão (sem reveal escondido), âncoras fora do menu
 * fixo e "Como funciona" sempre em sincronia (passo ativo ↔ imagem), em 1280/1920/2560/390.
 */
import { expect, test, type Page } from "@playwright/test";

const IMAGES = 'img[data-testid^="landing-image-"]';

async function waitAllImages(page: Page) {
  await expect
    .poll(
      async () =>
        page.evaluate(
          (sel) =>
            [...document.querySelectorAll(sel)].filter(
              (i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 0,
            ).length,
          IMAGES,
        ),
      { timeout: 30_000 },
    )
    .toBe(10);
}

async function scrollSlow(page: Page) {
  await page.evaluate(async () => {
    const step = Math.max(180, Math.floor(window.innerHeight / 2));
    for (let y = 0; y <= document.body.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 25));
    }
  });
}

async function scrollFast(page: Page) {
  await page.evaluate(async () => {
    const h = document.body.scrollHeight;
    for (const y of [0, h * 0.75, h * 0.2, h, 0]) {
      window.scrollTo(0, y);
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    }
  });
}

async function sectionsVisible(page: Page) {
  const sections = await page.evaluate(() =>
    [...document.querySelectorAll("main > section, main > footer, main > div > section")].map((el) => {
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return {
        id: el.id || el.getAttribute("data-testid") || el.tagName,
        opacity: cs.opacity,
        display: cs.display,
        visibility: cs.visibility,
        w: Math.round(r.width),
        h: Math.round(r.height),
      };
    }),
  );
  expect(sections.length).toBeGreaterThanOrEqual(7);
  for (const s of sections) {
    expect(s.opacity, `${s.id} opacity`).toBe("1");
    expect(s.display, `${s.id} display`).not.toBe("none");
    expect(s.visibility, `${s.id} visibility`).not.toBe("hidden");
    expect(s.w, `${s.id} width`).toBeGreaterThan(100);
    expect(s.h, `${s.id} height`).toBeGreaterThan(100);
  }
}

async function nonHowImagesVisible(page: Page) {
  const imgs = await page.evaluate(
    (sel) =>
      [...document.querySelectorAll(sel)]
        .filter((img) => !img.closest('[data-testid^="how-frame-"]'))
        .map((img) => {
          const el = img as HTMLImageElement;
          let opacity = 1;
          let cur: Element | null = el;
          while (cur && cur !== document.documentElement) {
            opacity *= Number.parseFloat(getComputedStyle(cur).opacity || "1");
            cur = cur.parentElement;
          }
          return { testid: el.getAttribute("data-testid"), naturalWidth: el.naturalWidth, opacity };
        }),
    IMAGES,
  );
  expect(imgs).toHaveLength(6);
  for (const i of imgs) {
    expect(i.naturalWidth, `${i.testid} naturalWidth`).toBeGreaterThan(0);
    expect(i.opacity, `${i.testid} opacity`).toBeCloseTo(1, 2);
  }
}

async function howState(page: Page) {
  return page.evaluate(() => {
    const steps = [...document.querySelectorAll('[data-testid^="landing-step-"]')];
    const activeSteps = steps.filter((s) => s.getAttribute("data-active") === "true").map((s) => s.getAttribute("data-testid"));
    const frames = [...document.querySelectorAll('[data-testid^="how-frame-"]')].map((f) => ({
      id: f.getAttribute("data-testid"),
      active: f.getAttribute("data-active") === "true",
      opacity: Number.parseFloat(getComputedStyle(f).opacity),
      imgW: (f.querySelector("img") as HTMLImageElement | null)?.naturalWidth ?? 0,
    }));
    const visibleFrames = frames.filter((f) => f.opacity > 0.99).map((f) => f.id);
    return { activeSteps, visibleFrames, frames };
  });
}

async function expectHowSync(page: Page, i: number) {
  await expect
    .poll(async () => {
      const s = await howState(page);
      return { steps: s.activeSteps, frames: s.visibleFrames, active: s.frames.filter((f) => f.active).map((f) => f.id) };
    }, { timeout: 10_000 })
    .toEqual({ steps: [`landing-step-${i + 1}`], frames: [`how-frame-${i + 1}`], active: [`how-frame-${i + 1}`] });
  const s = await howState(page);
  expect(s.frames[i]!.imgW).toBeGreaterThan(0);
}

async function scrollToStep(page: Page, i: number) {
  await page.evaluate((idx) => {
    const el = document.getElementById("como-funciona")!;
    const top = el.getBoundingClientRect().top + window.scrollY;
    const scrollable = Math.max(0, el.offsetHeight - window.innerHeight);
    const prog = Math.min(1, Math.max(0, (idx + 0.5) / 4));
    window.scrollTo(0, top + prog * scrollable);
  }, i);
}

for (const width of [1280, 1920, 2560, 390]) {
  test(`rc21 ${width}px: seções/imagens visíveis ao rolar devagar e rápido; Como funciona em sincronia`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.goto("/");

    // Rolar devagar: todas as seções visíveis (opacity 1) e imagens fora do carrossel opacity 1.
    await scrollSlow(page);
    await waitAllImages(page);
    await sectionsVisible(page);
    await nonHowImagesVisible(page);
    await waitAllImages(page);

    // Rolar rápido (pulos grandes): nada fica invisível.
    await scrollFast(page);
    await sectionsVisible(page);
    await nonHowImagesVisible(page);

    // "Como funciona": cada posição de rolagem mantém passo ativo == imagem exibida.
    for (const i of [0, 1, 2, 3]) {
      await scrollToStep(page, i);
      await expectHowSync(page, i);
    }
    // Rolagem rápida para o passo 4 e de volta ao 1 sem esperar a animação.
    await scrollToStep(page, 3);
    await scrollToStep(page, 0);
    await expectHowSync(page, 0);
    await scrollToStep(page, 3);
    await expectHowSync(page, 3);

    // Clique no passo também ativa o passo e a imagem correspondente.
    await scrollToStep(page, 0);
    await expectHowSync(page, 0);
    await page.getByTestId("landing-step-3").locator("button").click();
    await expectHowSync(page, 2);

    // Âncoras do menu não ficam sob o menu fixo (links do menu ficam ocultos em <768 px).
    if (width >= 768) for (const [anchor, id] of [
      ["landing-anchor-how", "como-funciona"],
      ["landing-anchor-cases", "casos"],
      ["landing-anchor-care", "familia"],
      ["landing-anchor-faq", "duvidas"],
    ] as const) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.getByTestId(anchor).click();
      await expect
        .poll(async () =>
          page.evaluate((sid) => {
            const target = document.getElementById(sid)!.getBoundingClientRect();
            const header = document.querySelector('[data-testid="landing-header"]')!.getBoundingClientRect();
            return Math.round(target.top - header.bottom);
          }, id),
        )
        .toBeGreaterThanOrEqual(-2);
    }
  });
}

test("rc21: prefers-reduced-motion e sem IntersectionObserver deixam tudo visível", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    // Simula ambiente sem IntersectionObserver (reveals não podem esconder conteúdo).
    // @ts-expect-error teste de robustez
    window.IntersectionObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    };
  });
  await page.goto("/");
  await scrollSlow(page);
  await waitAllImages(page);
  await sectionsVisible(page);
  await nonHowImagesVisible(page);
  const s = await howState(page);
  expect(s.frames).toHaveLength(4);
  for (const f of s.frames) {
    expect(f.opacity, `${f.id} reduced-motion opacity`).toBeCloseTo(1, 2);
    expect(f.imgW, `${f.id} reduced-motion naturalWidth`).toBeGreaterThan(0);
  }
  await expect(page.getByTestId("how1-experimental")).toBeVisible();
  await expect(page.getByTestId("landing-step-4")).toBeVisible();
});
