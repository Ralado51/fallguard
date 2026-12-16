/**
 * RF03 — webcam processada localmente e liberada ao parar.
 * Câmera FAKE do Chromium (padrão gerado, sem pessoa): prova comportamento técnico, NÃO é
 * validação humana (HV-02).
 */
import { expect, test } from "@playwright/test";
import { expectNoFrameUploads, inferences, instrument, loadSpike, requireFixture } from "./helpers";

requireFixture();
test.use({
  launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
  permissions: ["camera"],
});

test("RF03: processa localmente, não envia frames e libera a câmera ao parar", async ({ page }) => {
  const { offOrigin, uploads } = await instrument(page);
  await loadSpike(page);
  await page.getByRole("button", { name: "Habilitar webcam" }).click();
  await expect(page.getByText("LIVE · webcam")).toBeVisible();
  await expect.poll(() => inferences(page), { timeout: 60_000 }).toBeGreaterThanOrEqual(5);

  await page.getByRole("button", { name: /Parar/ }).click();
  const tracks = await page.evaluate(() =>
    ((window as any).__streams as MediaStream[]).flatMap((s) => s.getTracks().map((t) => `${t.kind}:${t.readyState}`)),
  );
  console.log("tracks after stop:", JSON.stringify(tracks));
  expect(tracks.length).toBeGreaterThan(0);
  expect(tracks.every((t) => t.endsWith(":ended")), "todas as trilhas encerradas").toBe(true);
  expect(tracks.some((t) => t.startsWith("audio")), "áudio nunca é solicitado").toBe(false);
  expect(await page.evaluate(() => document.querySelector("video")!.srcObject)).toBeNull();
  expect(offOrigin).toEqual([]);
  expectNoFrameUploads(uploads);
});
