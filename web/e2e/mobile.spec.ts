/**
 * Uso no celular (viewport 390x844, toque): sem rolagem horizontal, alvos >= 44 px,
 * botões de reconhecer/resolver alcançáveis em /care, /demo, /monitor, /incidents/{id}.
 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const SESSION_KEY = "fallguard.demoSession";
const IMU_SAMPLE = process.env.FG_SAMPLE_IMU ?? resolve(import.meta.dirname, "../../data/samples/synthetic-imu-impact.csv");

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test.beforeAll(() => {
  if (!existsSync(IMU_SAMPLE)) {
    throw new Error(`Fixture ausente: ${IMU_SAMPLE}. Rode \`npm run fixtures\` (testes não são pulados).`);
  }
});

async function useSession(page: Page, s: object) {
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(s)] as const);
}

async function expectNoHorizontalScroll(page: Page) {
  const dims = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(dims.scroll, `rolagem horizontal: ${dims.scroll} > ${dims.client}`).toBeLessThanOrEqual(dims.client + 1);
}

async function expectTouchTargets(page: Page) {
  const small = await page.evaluate(() =>
    [...document.querySelectorAll("button")]
      .filter((b) => {
        const r = b.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && (r.width < 44 || r.height < 44);
      })
      .map((b) => ({ text: (b.textContent ?? "").trim().slice(0, 40), r: b.getBoundingClientRect().toJSON() })),
  );
  expect(small, `botões com alvo < 44 px: ${JSON.stringify(small)}`).toEqual([]);
}

test("mobile /demo: sem rolagem horizontal, alvos >= 44 px e pedido manual por toque", async ({ page }) => {
  await page.goto("/demo");
  await expect(page.getByTestId("demo-session-id")).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectTouchTargets(page);
  const btn = page.getByTestId("demo-manual-help");
  const box = (await btn.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  await btn.tap();
  await expect(page.getByTestId("demo-manual-result")).toContainText("ALERT_SENT");
  await expectNoHorizontalScroll(page);
});

test("mobile /monitor: fixture IMU e layout sem rolagem horizontal", async ({ page }) => {
  const s = await (await page.request.post("/v1/demo/sessions")).json();
  await useSession(page, s);
  await page.goto("/monitor");
  await expectNoHorizontalScroll(page);
  await page.getByTestId("imu-file").setInputFiles(IMU_SAMPLE);
  await expect(page.getByTestId("imu-label")).toContainText("SYNTHETIC", { timeout: 15_000 });
  await expect(page.getByTestId("imu-delivery-state")).toContainText("Evidência aceita");
  await expectNoHorizontalScroll(page);
  await expectTouchTargets(page);
});

test("mobile /care: reconhecer e resolver alcançáveis por toque, sem rolagem horizontal", async ({ page }) => {
  const s = await (await page.request.post("/v1/demo/sessions")).json();
  await useSession(page, s);
  await page.goto("/care");
  await expect(page.getByTestId("conn-state")).toContainText("Painel conectado ao servidor");
  await expectNoHorizontalScroll(page);

  // Pedido manual → alerta de teste → recebido (confirmação técnica automática).
  await page.getByTestId("manual-help").tap();
  await expect(page.getByTestId("incident-status")).toHaveAttribute("data-status", "RECEIVED", { timeout: 10_000 });
  await expectNoHorizontalScroll(page);
  await expectTouchTargets(page);

  // Reconhecer: alcançável e clicável por toque.
  const ack = page.getByTestId("ack-button");
  await ack.scrollIntoViewIfNeeded();
  await expect(ack).toBeInViewport();
  const ackBox = (await ack.boundingBox())!;
  expect(ackBox.height).toBeGreaterThanOrEqual(44);
  await ack.tap();
  await expect(page.getByTestId("incident-status")).toHaveAttribute("data-status", "ACKNOWLEDGED");

  // Resolver: no painel v1.2 "Resolvido" abre o campo de motivo em linha própria; no /care v1.1
  // o campo já está visível e o próprio botão envia.
  const platform = (await page.getByTestId("platform-header").count()) > 0;
  if (platform) {
    const openBtn = page.getByTestId("resolve-button");
    await openBtn.scrollIntoViewIfNeeded();
    const openBox = (await openBtn.boundingBox())!;
    expect(openBox.height).toBeGreaterThanOrEqual(44);
    await openBtn.tap();
  }
  const reason = page.getByTestId("resolve-reason");
  await reason.scrollIntoViewIfNeeded();
  await expect(reason).toBeInViewport();
  const reasonBox = (await reason.boundingBox())!;
  expect(reasonBox.height).toBeGreaterThanOrEqual(44);
  await reason.fill("resolvido no celular");
  const confirmBtn = page.getByTestId(platform ? "resolve-confirm" : "resolve-button");
  await confirmBtn.scrollIntoViewIfNeeded();
  await expect(confirmBtn).toBeEnabled();
  const resolveBox = (await confirmBtn.boundingBox())!;
  expect(resolveBox.height).toBeGreaterThanOrEqual(44);
  await confirmBtn.tap();
  if ((await page.getByTestId("platform-header").count()) > 0) {
    await expect(page.getByTestId("diary-entry").first()).toContainText("Resolvido");
  } else {
    await expect(page.getByTestId("incident-status")).toHaveAttribute("data-status", "RESOLVED");
  }
  await expectNoHorizontalScroll(page);
});

test("mobile /incidents/{id}: timeline sem rolagem horizontal", async ({ page }) => {
  const s = await (await page.request.post("/v1/demo/sessions")).json();
  const headers = { Authorization: `Bearer ${s.token}` };
  const inc = await (await page.request.post("/v1/incidents/manual", { data: {}, headers })).json();
  await useSession(page, s);
  await page.goto(`/incidents/${inc.incident_id}`);
  await expect(page.getByTestId("incident-page-status")).toHaveAttribute("data-status", "ALERT_SENT");
  if ((await page.getByTestId("platform-header").count()) > 0) {
    await expect(page.getByTestId("incident-page-timeline")).toContainText("Alerta de teste enviado ao painel");
    await page.getByTestId("incident-tech-toggle").click();
    await page.getByTestId("incident-timeline-tech-toggle").click();
    await expect(page.getByTestId("incident-timeline-tech-body")).toContainText("alert-test-policy-v1");
  } else {
    await expect(page.getByTestId("incident-page-timeline")).toContainText("alert-test-policy-v1");
  }
  await expectNoHorizontalScroll(page);
});
