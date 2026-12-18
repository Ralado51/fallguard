/**
 * /monitor — sensores em MODO TESTE: replay IMU local (RF06/RF07) e cobertura.
 * O arquivo é identificado pelo manifesto (hash), nunca por escolha manual; o nome do
 * arquivo nunca sai do navegador. Só features são enviadas ao backend.
 */
import { useEffect, useRef, useState } from "react";
import { ensureSession, postEvidence, sendHeartbeat, type DemoSession, type EvidenceAck } from "../api";
import { SiteFooter } from "../ui/SiteFooter";
import { SiteHeader } from "../ui/SiteHeader";
import { useI18n } from "../i18n/useI18n";
import { InputModeBadge } from "../ui/InputModeBadge";
import { TechnicalDetails } from "../ui/TechnicalDetails";
import { OutboxPanel } from "../ui/OutboxPanel";
import { useOutbox } from "../ui/useOutbox";
import { loadManifest } from "../samples";
import type { SampleEntry } from "../samples";
import { replayImuFile } from "../imu/replay";
import type { ImuEvidence, ImuWindowAnalysis } from "../imu/imu";

export function MonitorPage() {
  const { t } = useI18n();
  const [session, setSession] = useState<DemoSession | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("Escolha um arquivo CSV de IMU (rotulado pelo manifesto) para replay local.");
  const [manifest, setManifest] = useState<SampleEntry[]>([]);
  const [analysis, setAnalysis] = useState<ImuWindowAnalysis | null>(null);
  const [evidence, setEvidence] = useState<ImuEvidence | null>(null);
  const [delivery, setDelivery] = useState<
    { state: "sending" } | { state: "accepted" | "duplicate"; ack: EvidenceAck } | { state: "failed"; reason: string } | null
  >(null);
  const [label, setLabel] = useState<string | null>(null);
  const [inputMode, setInputMode] = useState<"LIVE" | "REPLAY" | "SYNTHETIC">("REPLAY");
  const [verified, setVerified] = useState<boolean>(false);
  const seqRef = useRef(0);
  const streamIdRef = useRef(`imu-${crypto.randomUUID()}`);
  // RF28 (experimental): fila local para quando a rede/backend cai.
  const { items: outboxItems, enqueue } = useOutbox((item) => {
    if (!session) throw new Error("sem sessão de demo");
    return postEvidence(session, item.evidence);
  });

  useEffect(() => {
    ensureSession()
      .then(setSession)
      .catch((e) => setError(`Sessão indisponível: ${String((e as Error).message)}`));
    loadManifest()
      .then(setManifest)
      .catch(() => setManifest([]));
  }, []);

  const onFile = async (file: File) => {
    if (!session) return;
    setError(null);
    setDelivery(null);
    setStatus("Identificando entrada pelo manifesto…");
    try {
      const r = await replayImuFile(file, manifest, {
        sessionId: session.session_id,
        subjectRef: session.subject_ref,
        eventId: `evt-imu-${crypto.randomUUID()}`,
        sequence: ++seqRef.current,
      });
      setInputMode(r.identity.inputMode);
      setVerified(r.identity.verified);
      setLabel(
        `${r.identity.sourceId}${r.identity.verified ? "" : " (FONTE NÃO VERIFICADA)"} · proveniência ${r.identity.provenanceRef}`,
      );
      setAnalysis(r.analysis);
      setEvidence(r.evidence);
      // Heartbeat IMU: cobertura reflete a janela analisada (VALID → disponível; INVALID → degradada).
      await sendHeartbeat(session, {
        schema_version: "1.0",
        modality: "IMU",
        input_mode: r.identity.inputMode,
        source_id: r.identity.sourceId,
        stream_id: streamIdRef.current,
        sent_at: new Date().toISOString(),
        sequence: seqRef.current,
        active: true,
        quality:
          r.analysis.state === "VALID"
            ? { state: "VALID", reasons: [] }
            : { state: "DEGRADED", reasons: r.analysis.reasons.slice(0, 16) },
      }).catch(() => undefined);
      setDelivery({ state: "sending" });
      try {
        const ack = await postEvidence(session, r.evidence);
        setDelivery({ state: ack.status, ack });
        setStatus("Janela IMU processada localmente; só features foram enviadas.");
      } catch (e) {
        // RF22: backend indisponível → falha visível, nunca confirmação falsa.
        const reason = String((e as Error).message || e);
        setDelivery({ state: "failed", reason });
        // RF28 (experimental): guarda na fila local; confirmação só após resposta do servidor.
        enqueue(session.session_id, r.evidence as unknown as Record<string, unknown>);
        setStatus(
          "Falha ao entregar a evidência ao backend (nenhuma entrega confirmada); guardada na fila experimental (pendente).",
        );
      }
    } catch (e) {
      setStatus(`Falha no replay IMU: ${String((e as Error).message)}`);
    }
  };

  return (
    <>
      <a className="skip-link" href="#conteudo">Pular para o conteúdo</a>
      <SiteHeader />
      <main id="conteudo" tabIndex={-1} className="fg-page">
        <div role="status" className="fg-banner">
          MODO TESTE · protótipo experimental · sem validação clínica
        </div>
        <h1>Monitor de sensores (replay IMU)</h1>
        <p className="fg-state-hero neutral" data-testid="monitor-intro" style={{ fontSize: 17 }}>
          <span aria-hidden="true">▣</span>
          <span>{t("monitor.intro")}</span>
        </p>
        {error && (
          <p role="alert" className="fg-alert">
            <span aria-hidden="true">⚠</span> {error}
          </p>
        )}
        <p className="fg-muted" style={{ fontSize: 13 }}>
          Sessão: <code>{session?.session_id ?? "conectando…"}</code>
        </p>

        <section className="fg-section-card">
          <h2 className="fg-card-title">Replay IMU local</h2>
          <p className="fg-muted" style={{ fontSize: 13 }}>
            O arquivo é identificado pelo manifesto (hash); o nome do arquivo nunca sai do navegador. Só features são
            enviadas ao backend.
          </p>
          <label className="fg-btn fg-btn-primary fg-file-btn">
            Escolher CSV de IMU (replay local)
            <input
              data-testid="imu-file"
              type="file"
              accept=".csv,text/csv"
              style={{ display: "none" }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void onFile(f);
              }}
            />
          </label>
          <p data-testid="imu-status" role="status" style={{ marginTop: 12 }}>
            {status}
          </p>
        </section>

        {label && (
          <p data-testid="imu-label" className="fg-card" style={{ fontSize: 13, marginTop: 12 }}>
            Entrada <InputModeBadge mode={inputMode} verified={verified} /> · <strong>{label}</strong>
          </p>
        )}

        {analysis && (
          <section data-testid="imu-analysis" aria-label="Análise da janela IMU" className="fg-section-card" style={{ fontSize: 13, marginTop: 12 }}>
            <h2 className="fg-card-title">Janela analisada</h2>
            <p data-testid="imu-plain-result" style={{ fontWeight: 700 }}>
              {analysis.state !== "VALID"
                ? t("monitor.plain.invalid")
                : analysis.impact_detected
                  ? t("monitor.plain.impact")
                  : t("monitor.plain.noimpact")}
            </p>
            <p>{analysis.state === "VALID" ? t("monitor.plain.valid") : t("monitor.plain.invalid")}</p>
            <TechnicalDetails testId="imu-analysis-tech">
              <p>
                imu-rules-v1 · Estado: <strong>{analysis.state}</strong>
                {analysis.reasons.length > 0 && (
                  <>
                    {" "}· motivos: <code>{analysis.reasons.join(", ")}</code>
                  </>
                )}
              </p>
              <p>
                Taxa efetiva: {analysis.sampling_rate_hz ?? "—"} Hz · janela: {analysis.window_s ?? "—"} s · pico de
                aceleração: {analysis.magnitude_peak_ms2 ?? "—"} m/s² · pico angular:{" "}
                {analysis.angular_velocity_peak_rad_s ?? "—"} rad/s · recuperação: {analysis.recovery_s ?? "—"} s
              </p>
              <p>
                Classificação:{" "}
                <strong>
                  {analysis.state === "VALID"
                    ? analysis.impact_detected
                      ? "POSSIBLE_IMPACT_TRANSITION"
                      : "NO_IMPACT_OBSERVED"
                    : "janela inválida (não gera candidato)"}
                </strong>
              </p>
            </TechnicalDetails>
          </section>
        )}

        {evidence && (
          <section data-testid="imu-delivery" className="fg-section-card" style={{ fontSize: 13, marginTop: 12 }}>
            <h2 className="fg-card-title">Entrega ao backend</h2>
            <p
              data-testid="imu-delivery-state"
              role={delivery?.state === "failed" ? "alert" : undefined}
              className={delivery?.state === "failed" ? "fg-alert" : undefined}
              style={{ fontWeight: 600 }}
            >
              {delivery?.state === "failed" && <span aria-hidden="true">⚠ </span>}
              {!delivery
                ? "Enviando…"
                : delivery.state === "sending"
                  ? "Enviando…"
                  : delivery.state === "failed"
                    ? `FALHA NA ENTREGA: ${delivery.reason}`
                    : `${delivery.state === "accepted" ? "Evidência aceita" : "Evidência já recebida (duplicata, idempotente)"} (${evidence.event_id}) · incidente ${delivery.ack.incident_id ?? "nenhum (janela inválida/observação)"}`}
            </p>
            {evidence.quality.state !== "VALID" && (
              <p role="alert" className="fg-alert">
                <span aria-hidden="true">⚠</span> Janela inválida registrada com motivo; nenhum dado ausente foi tratado
                como normal (RF07).
              </p>
            )}
          </section>
        )}
        <OutboxPanel items={outboxItems} sessionId={session?.session_id} />
        <SiteFooter />
      </main>
    </>
  );
}
