/**
 * RF28 (P1, experimental): fila de entrega pendente no cliente quando o backend cai.
 * Verifica persistência local, estado visível pendente/entregue, retentativa após o
 * retorno do backend, confirmação só depois da resposta e ausência de duplicata.
 * Não é o transporte relógio–celular real; é a fila local do navegador.
 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

const IMU_SAMPLE = process.env.FG_SAMPLE_IMU ?? resolve(import.meta.dirname, "../../data/samples/synthetic-imu-impact.csv");

test.beforeAll(() => {
  if (!existsSync(IMU_SAMPLE)) {
    throw new Error(`Fixture ausente: ${IMU_SAMPLE}. Rode \`npm run fixtures\` (testes não são pulados).`);
  }
});

test("outbox: backend fora deixa evidência pendente persistida e entrega sem duplicata quando volta", async ({
  page,
}) => {
  const s = await (await page.request.post("/v1/demo/sessions")).json();
  await page.addInitScript(
    ([k, v]) => {
      if (!localStorage.getItem(k)) localStorage.setItem(k, v);
    },
    ["fallguard.demoSession", JSON.stringify(s)] as const,
  );

  await page.route("**/v1/evidence", (r) => r.abort());
  await page.goto("/monitor");
  await page.getByTestId("imu-file").setInputFiles(IMU_SAMPLE);

  await expect(page.getByTestId("imu-delivery-state")).toContainText("FALHA NA ENTREGA", { timeout: 15_000 });
  const item = page.getByTestId("outbox-item").first();
  await expect(item.getByTestId("outbox-state")).toHaveText("PENDENTE");
  const eventId = (await item.getByTestId("outbox-event").innerText()).trim();
  await expect(page.getByTestId("outbox")).toContainText("Experimental");
  await expect(page.getByTestId("outbox-state").first()).not.toHaveText("ENTREGUE");
  // Confirmação não existe antes da resposta do servidor.
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("fallguard.outbox.v1") ?? "[]"));
  expect(stored).toHaveLength(1);
  expect(stored[0].state).toBe("pending");
  expect(stored[0].event_id).toBe(eventId);

  // Persistência local: recarregar mantém o item pendente (não some).
  await page.reload();
  await expect(page.getByTestId("outbox-state").first()).toHaveText("PENDENTE");

  // Backend volta: a fila retenta e confirma só depois da resposta.
  await page.unroute("**/v1/evidence");
  await expect(page.getByTestId("outbox-state").first()).toHaveText("ENTREGUE", { timeout: 25_000 });
  await expect(page.getByTestId("outbox-item").first()).toContainText("incidente inc-");
  await expect(page.getByTestId("outbox-item")).toHaveCount(1);

  // Servidor recebeu uma única vez (idempotência por session_id, event_id) e criou 1 incidente.
  const incidents = await (
    await page.request.get("/v1/incidents", { headers: { Authorization: `Bearer ${s.token}` } })
  ).json();
  expect(incidents).toHaveLength(1);
  const tl = await (
    await page.request.get(`/v1/incidents/${incidents[0].incident_id}/timeline`, {
      headers: { Authorization: `Bearer ${s.token}` },
    })
  ).json();
  const matching = tl.timeline.filter(
    (e: { type: string; evidence?: { event_id?: string } }) =>
      e.type === "EVIDENCE" && e.evidence?.event_id === eventId,
  );
  expect(matching).toHaveLength(1);
});
