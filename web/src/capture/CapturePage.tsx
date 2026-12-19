/**
 * Página de captura web v1.2 (LIVE/SYNTHETIC) — protótipo, não é dispositivo médico.
 *
 * - Lê DeviceMotionEvent ou Generic Sensor API (Accelerometer) do celular, monta o
 *   envelope v2 (contracts/v1.2/evidence-envelope.v2.json), envia com heartbeat v2 e
 *   fila idempotente local (chave fallguard.capture.outbox.v1).
 * - Botão de simulação SYNTHETIC (rótulo explícito; hardware_verified=false) para demo/E2E.
 * - Funciona SOMENTE com a página aberta em primeiro plano; sem garantia de segundo plano.
 * - Sem dados pessoais, sem vídeo/áudio, sem localização, sem requisições externas.
 */
import { useEffect, useRef, useState } from "react";
import { loadSession } from "../api";
import { Brand } from "../ui/Brand";
import { useI18n } from "../i18n/useI18n";
import { consumePairingFromLocation } from "../ui/pairing";
import { InputModeBadge } from "../ui/InputModeBadge";
import { TechnicalDetails } from "../ui/TechnicalDetails";
import { LiveChart, type MagPoint } from "./LiveChart";
import {
  CaptureApiError,
  getCoverageV2,
  postEvidenceV2,
  postHeartbeatV2,
  postMobilityAnalyze,
  type CoverageV2Response,
  type HeartbeatV2Body,
  type MobilityCapability,
} from "./captureApi";
import {
  BODY_POSITIONS,
  buildEnvelopeV2,
  effectiveHz,
  type BodyPosition,
  type MotionSample,
} from "./envelope";
import {
  CAPTURE_QUEUE_BACKOFF_BASE_MS,
  CAPTURE_QUEUE_BACKOFF_MAX_MS,
  CaptureQueue,
  type CaptureQueueItem,
} from "./queue";
import {
  MOBILITY_MAX_REFS,
  MOBILITY_WINDOW_MS,
  buildMobilityRequest,
  buildMobilitySamples,
  pickMobilityRefs,
  trimMobilitySamples,
  type MobilityRef,
} from "./mobility";
import {
  createSyntheticSource,
  detectLiveSensorKind,
  startLiveSensor,
  type LiveSensorHandle,
} from "./sensors";

const WINDOW_MS = 1500;
const HEARTBEAT_MS = 2000;
const COVERAGE_POLL_MS = 2000;
const FLUSH_MS = 1000;
const DISPLAY_MS = 500;
const ID_PATTERN = /^[A-Za-z0-9._:-]{1,80}$/;

function makeBootId(): string {
  const rand = Math.floor(Math.random() * 0xffffff).toString(36);
  return `web${Date.now().toString(36)}${rand}`;
}

export function CapturePage() {
  const { t } = useI18n();
  const [sessionId, setSessionId] = useState("");
  const [subjectRef, setSubjectRef] = useState("subject-demo");
  const [token, setToken] = useState("");
  const [deviceId, setDeviceId] = useState("web-capture-phone");
  const [bodyPosition, setBodyPosition] = useState<BodyPosition>("POCKET");
  const [gatewayBase, setGatewayBase] = useState("");
  const [paired, setPaired] = useState(false);
  const [pairingMissing, setPairingMissing] = useState(false);
  const [advanced, setAdvanced] = useState(false);

  const [running, setRunning] = useState(false);
  const [mode, setMode] = useState<"LIVE" | "SYNTHETIC" | null>(null);
  const [sourceLabel, setSourceLabel] = useState("—");
  const [sensorError, setSensorError] = useState<string | null>(null);
  const [sampleCount, setSampleCount] = useState(0);
  const [hz, setHz] = useState(0);
  const [sentCount, setSentCount] = useState(0);
  const [queueItems, setQueueItems] = useState<CaptureQueueItem[]>([]);
  const [coverage, setCoverage] = useState<CoverageV2Response | null>(null);
  const [coverageError, setCoverageError] = useState<string | null>(null);
  const [heartbeatError, setHeartbeatError] = useState<string | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [sessionMsg, setSessionMsg] = useState<string | null>(null);
  const [lastIncidentId, setLastIncidentId] = useState<string | null>(null);
  const [impactCount, setImpactCount] = useState(0);
  const [lastImpactAt, setLastImpactAt] = useState<number | null>(null);
  const [showImpactAlert, setShowImpactAlert] = useState(false);
  const [mobilitySent, setMobilitySent] = useState(0);
  const [mobilityLast, setMobilityLast] = useState<string | null>(null);
  const [mobilityError, setMobilityError] = useState<string | null>(null);
  const [tab, setTab] = useState<"main" | "live">("main");
  const [nowTick, setNowTick] = useState(() => Date.now());
  const magRef = useRef<MagPoint[]>([]);
  const alertTimerRef = useRef<number | null>(null);

  const bootIdRef = useRef(makeBootId());
  const samplesRef = useRef<MotionSample[]>([]);
  const recentTsRef = useRef<number[]>([]);
  const totalSamplesRef = useRef(0);
  const sequenceRef = useRef(0);
  const hbSeqRef = useRef(0);
  const hzRef = useRef(0);
  const tokenRef = useRef("");
  const baseRef = useRef("");
  const sessionRef = useRef("");
  const subjectRefRef = useRef("");
  const deviceRef = useRef("");
  const positionRef = useRef<BodyPosition>("POCKET");
  const modeRef = useRef<"LIVE" | "SYNTHETIC" | null>(null);
  const sensorStopRef = useRef<(() => void) | null>(null);
  const timersRef = useRef<number[]>([]);
  const queueRef = useRef<CaptureQueue | null>(null);
  const mobilitySamplesRef = useRef<MotionSample[]>([]);
  const mobilityRefsRef = useRef<MobilityRef[]>([]);
  const mobilityInFlightRef = useRef<Promise<void> | null>(null);
  const mobilityFailuresRef = useRef(0);
  const mobilityNextAtRef = useRef(0);

  useEffect(() => {
    const payload = consumePairingFromLocation();
    if (payload) {
      setSessionId(payload.session_id);
      setSubjectRef(payload.subject_ref);
      setToken(payload.token);
      setDeviceId(payload.device_id);
      setBodyPosition(payload.body_position as BodyPosition);
      setPaired(true);
    } else if (location.hash.startsWith("#pair=")) {
      setPairingMissing(true);
    }
  }, []);

  useEffect(() => {
    const q = new CaptureQueue({
      send: (item) => postEvidenceV2(baseRef.current, tokenRef.current, item.envelope),
      onChange: (items) => setQueueItems(items),
    });
    queueRef.current = q;
    setQueueItems(q.list());
  }, []);

  const clearTimers = () => {
    for (const id of timersRef.current) window.clearInterval(id);
    timersRef.current = [];
  };

  const heartbeatSensors = (): MobilityCapability[] => [
    { sensor: "ACCEL", available: true, sampling_effective_hz: hzRef.current > 0 ? hzRef.current : null },
    { sensor: "GYRO", available: false },
    { sensor: "BARO", available: false },
  ];

  const sendHeartbeat = async (active: boolean) => {
    if (!tokenRef.current || !sessionRef.current) return;
    const seq = hbSeqRef.current++;
    const body: HeartbeatV2Body = {
      schema_version: "2.0",
      session_id: sessionRef.current,
      device_id: deviceRef.current,
      device_kind: "PHONE_ANDROID",
      body_position: positionRef.current,
      sensors: heartbeatSensors(),
      clock_state: "UNSYNCED",
      sent_at: new Date().toISOString(),
      sequence: seq,
      active,
      quality: {
        state: hzRef.current > 0 && hzRef.current < 10 ? "DEGRADED" : "VALID",
        reasons: hzRef.current > 0 && hzRef.current < 10 ? ["taxa_amostragem_baixa"] : [],
      },
    };
    try {
      await postHeartbeatV2(baseRef.current, tokenRef.current, body);
      setHeartbeatError(null);
    } catch (e) {
      setHeartbeatError(e instanceof CaptureApiError ? `heartbeat ${e.status}: ${e.message}` : String(e));
    }
  };

  const pollCoverage = async () => {
    if (!tokenRef.current) return;
    try {
      const c = await getCoverageV2(baseRef.current, tokenRef.current);
      setCoverage(c);
      setCoverageError(null);
    } catch (e) {
      setCoverageError(
        e instanceof CaptureApiError
          ? `cobertura v2 indisponível (${e.status}${e.status === 404 ? " — FG_V12_AGENTS desligada?" : ""}): ${e.message}`
          : String(e),
      );
    }
  };

  const sendMobilityWindow = async (inputModeOverride?: "LIVE" | "SYNTHETIC") => {
    if (mobilityInFlightRef.current) {
      if (!inputModeOverride) return;
      await mobilityInFlightRef.current;
    }
    const mode = inputModeOverride ?? modeRef.current;
    if (!mode || !tokenRef.current || !sessionRef.current) return;
    const nowMs = Date.now();
    if (nowMs < mobilityNextAtRef.current) return;
    const sampleSnapshot = [...mobilitySamplesRef.current];
    const refsSnapshot = [...mobilityRefsRef.current];
    const samples = buildMobilitySamples(sampleSnapshot);
    const refs = pickMobilityRefs(refsSnapshot, nowMs);
    const body = buildMobilityRequest({
      sessionId: sessionRef.current,
      deviceId: deviceRef.current,
      bodyPosition: positionRef.current,
      inputMode: mode === "SYNTHETIC" ? "SYNTHETIC" : "LIVE",
      capabilities: heartbeatSensors(),
      samples,
      refs,
      observedAt: new Date(nowMs).toISOString(),
    });
    if (!body) return;
    const sentLastT = sampleSnapshot.length > 0 ? Math.max(...sampleSnapshot.map((x) => x.t_ms)) : -Infinity;
    const sentRefs = new Set(refs);
    const run = (async () => {
      try {
        const res = await postMobilityAnalyze(baseRef.current, tokenRef.current, body);
        setMobilityError(null);
        setMobilitySent((n) => n + 1);
        setMobilityLast(`${res.rule_version} · ${res.events.length} evento(s)`);
        mobilitySamplesRef.current = mobilitySamplesRef.current.filter((x) => x.t_ms > sentLastT);
        mobilityRefsRef.current = mobilityRefsRef.current.filter((r) => !sentRefs.has(r.event_id));
        mobilityFailuresRef.current = 0;
        mobilityNextAtRef.current = 0;
      } catch (e) {
        const status = (e as { status?: number } | null)?.status;
        const retryable = typeof status !== "number" || status === 0 || status === 429 || status >= 500;
        if (retryable) {
          const failures = mobilityFailuresRef.current + 1;
          mobilityFailuresRef.current = failures;
          mobilityNextAtRef.current =
            Date.now() + Math.min(CAPTURE_QUEUE_BACKOFF_MAX_MS, CAPTURE_QUEUE_BACKOFF_BASE_MS * 2 ** (failures - 1));
        } else {
          mobilitySamplesRef.current = [];
          mobilityRefsRef.current = [];
          mobilityFailuresRef.current = 0;
          mobilityNextAtRef.current = 0;
        }
        setMobilityError(e instanceof CaptureApiError ? `mobilidade ${e.status}: ${e.message}` : String(e));
      } finally {
        mobilityInFlightRef.current = null;
      }
    })();
    mobilityInFlightRef.current = run;
    await run;
  };

  const closeWindow = () => {
    const samples = samplesRef.current;
    samplesRef.current = [];
    if (samples.length < 5 || modeRef.current === null) return;
    const seq = sequenceRef.current++;
    const simulated = modeRef.current === "SYNTHETIC";
    const env = buildEnvelopeV2({
      session_id: sessionRef.current,
      subject_ref: subjectRefRef.current,
      device_id: deviceRef.current,
      body_position: positionRef.current,
      input_mode: simulated ? "SYNTHETIC" : "LIVE",
      simulated,
      sequence: seq,
      samples,
      boot_id: bootIdRef.current,
    });
    setSentCount(seq + 1);
    mobilityRefsRef.current = [
      ...mobilityRefsRef.current,
      { event_id: env.event_id, at: Date.now() },
    ].slice(-MOBILITY_MAX_REFS * 2);
    if (env.kind === "POSSIBLE_IMPACT") {
      setImpactCount((n) => n + 1);
      setLastImpactAt(Date.now());
      setShowImpactAlert(true);
      if (alertTimerRef.current !== null) window.clearTimeout(alertTimerRef.current);
      alertTimerRef.current = window.setTimeout(() => setShowImpactAlert(false), 5000);
    }
    if (env.sampling_effective_hz !== null) {
      hzRef.current = env.sampling_effective_hz;
      setHz(env.sampling_effective_hz);
    }
    queueRef.current?.enqueue(env.session_id, env as unknown as Record<string, unknown>);
    void queueRef.current?.flush().then((items) => {
      const done = items.find((i) => i.event_id === env.event_id);
      if (done?.ack?.incident_id) setLastIncidentId(done.ack.incident_id);
    });
  };

  const onSample = (s: MotionSample) => {
    samplesRef.current.push(s);
    mobilitySamplesRef.current = trimMobilitySamples([...mobilitySamplesRef.current, s], s.t_ms);
    const mag = Math.sqrt(s.ax * s.ax + s.ay * s.ay + s.az * s.az);
    magRef.current.push({ t: s.t_ms, mag });
    const cut = s.t_ms - 8000;
    while (magRef.current.length > 0 && magRef.current[0].t < cut) magRef.current.shift();
    recentTsRef.current.push(s.t_ms);
    totalSamplesRef.current += 1;
    const cutoff = s.t_ms - 1000;
    while (recentTsRef.current.length > 0 && recentTsRef.current[0] < cutoff) recentTsRef.current.shift();
  };

  const stopCapture = () => {
    clearTimers();
    if (alertTimerRef.current !== null) {
      window.clearTimeout(alertTimerRef.current);
      alertTimerRef.current = null;
    }
    setShowImpactAlert(false);
    sensorStopRef.current?.();
    sensorStopRef.current = null;
    const wasRunning = modeRef.current !== null;
    const lastMode = modeRef.current;
    modeRef.current = null;
    setRunning(false);
    if (wasRunning) {
      // A análise de mobilidade também atualiza a cobertura (capabilities do envelope
      // derivado); por isso o heartbeat inativo é enviado depois que ela termina.
      void (async () => {
        await sendMobilityWindow(lastMode ?? undefined);
        await sendHeartbeat(false);
      })();
    }
  };

  const beginTimers = () => {
    const windowTimer = window.setInterval(closeWindow, WINDOW_MS);
    const mobilityTimer = window.setInterval(() => void sendMobilityWindow(), MOBILITY_WINDOW_MS);
    const hbTimer = window.setInterval(() => void sendHeartbeat(true), HEARTBEAT_MS);
    const covTimer = window.setInterval(() => void pollCoverage(), COVERAGE_POLL_MS);
    const flushTimer = window.setInterval(() => void queueRef.current?.flush(), FLUSH_MS);
    const displayTimer = window.setInterval(() => {
      setNowTick(Date.now());
      setSampleCount(totalSamplesRef.current);
      const liveHz = effectiveHz(recentTsRef.current.map((t_ms) => ({ t_ms })));
      if (liveHz > 0) {
        hzRef.current = liveHz;
        setHz(liveHz);
      }
    }, DISPLAY_MS);
    timersRef.current = [windowTimer, mobilityTimer, hbTimer, covTimer, flushTimer, displayTimer];
    void sendHeartbeat(true);
    void pollCoverage();
  };

  const validate = (): string | null => {
    if (!ID_PATTERN.test(sessionId)) return "session_id inválido (1–80 caracteres: letras, números, . _ : -).";
    if (!ID_PATTERN.test(subjectRef)) return "subject_ref inválido (1–80 caracteres: letras, números, . _ : -).";
    if (!token.trim()) return "Informe o token da sessão (papel SUBJECT).";
    if (!deviceId.trim() || deviceId.length > 80) return "device_id inválido (1–80 caracteres).";
    return null;
  };

  const prepare = () => {
    tokenRef.current = token.trim();
    baseRef.current = gatewayBase.trim();
    sessionRef.current = sessionId;
    subjectRefRef.current = subjectRef;
    deviceRef.current = deviceId.trim();
    positionRef.current = bodyPosition;
    samplesRef.current = [];
    recentTsRef.current = [];
    totalSamplesRef.current = 0;
    setSampleCount(0);
    setHz(0);
    hzRef.current = 0;
    setLastError(null);
    setSensorError(null);
    setHeartbeatError(null);
    magRef.current = [];
    setImpactCount(0);
    setLastImpactAt(null);
    setShowImpactAlert(false);
    mobilitySamplesRef.current = [];
    mobilityRefsRef.current = [];
    mobilityFailuresRef.current = 0;
    mobilityNextAtRef.current = 0;
    setMobilitySent(0);
    setMobilityLast(null);
    setMobilityError(null);
  };

  const startLive = async () => {
    if (running) return;
    const err = validate();
    if (err) {
      setLastError(err);
      return;
    }
    const kind = detectLiveSensorKind();
    if (kind === "NONE") {
      setSensorError(
        "Sensores de movimento indisponíveis neste navegador/dispositivo (DeviceMotionEvent / Generic Sensor API). Use a captura simulada SYNTHETIC para demo.",
      );
      return;
    }
    prepare();
    const handle: LiveSensorHandle | null = await startLiveSensor(
      onSample,
      (msg) => setSensorError(`Erro no sensor: ${msg}`),
    );
    if (!handle) {
      setSensorError("Não foi possível iniciar o sensor real (permissão negada ou API indisponível). Use a captura simulada SYNTHETIC.");
      return;
    }
    sensorStopRef.current = handle.stop;
    modeRef.current = "LIVE";
    setMode("LIVE");
    setSourceLabel(
      kind === "GENERIC_SENSOR"
        ? "Generic Sensor API — Accelerometer"
        : "DeviceMotionEvent — accelerationIncludingGravity",
    );
    beginTimers();
    setRunning(true);
    window.setTimeout(() => {
      if (modeRef.current === "LIVE" && totalSamplesRef.current === 0) {
        setSensorError(
          "Sensor real sem amostras (indisponível ou permissão negada). Em celulares pode ser necessário HTTPS e permissão de movimento.",
        );
        stopCapture();
      }
    }, 2500);
  };

  const startSynthetic = () => {
    if (running) return;
    const err = validate();
    if (err) {
      setLastError(err);
      return;
    }
    prepare();
    modeRef.current = "SYNTHETIC";
    setMode("SYNTHETIC");
    setSourceLabel("Simulador SYNTHETIC interno (sem sensor real; hardware_verified=false)");
    sensorStopRef.current = createSyntheticSource(onSample).stop;
    beginTimers();
    setRunning(true);
  };

  const useDemoSession = () => {
    const s = loadSession();
    if (!s) {
      setSessionMsg("Nenhuma sessão /demo válida neste navegador. Abra /demo ou preencha manualmente.");
      return;
    }
    setSessionId(s.session_id);
    setSubjectRef(s.subject_ref);
    setToken(s.token);
    setSessionMsg("Sessão do /demo carregada em memória (o token não é salvo por esta página).");
  };

  useEffect(() => () => {
    clearTimers();
    sensorStopRef.current?.();
  }, []);

  const counts = {
    pending: queueItems.filter((i) => i.state === "pending").length,
    delivered: queueItems.filter((i) => i.state === "delivered").length,
    failed: queueItems.filter((i) => i.state === "failed").length,
  };

  return (
    <div className="fg-home">
      <header className="fg-site-header">
        <div className="fg-site-header-inner">
          <Brand tone="light" subtitle="Captura web v1.2 · protótipo experimental · não é dispositivo médico" />
        </div>
      </header>
      <main id="conteudo" tabIndex={-1} className="fg-page fg-capture">
        <h1>Captura LIVE v1.2 (celular)</h1>
        <p className="fg-state-hero neutral" data-testid="capture-intro" style={{ fontSize: 17 }}>
          {t("capture.intro")}
        </p>
        <p data-testid="capture-steps"><strong>{t("capture.steps")}</strong></p>
        <p className="fg-muted" style={{ fontSize: 12 }}>{t("mode.explain")}</p>
        <p className="fg-muted">
          Live capture from phone motion sensors (prototype / TEST mode, not a medical device).
        </p>

        <div className="fg-warning-card" data-testid="capture-warnings">
          <p>
            <strong>Modo TESTE — protótipo.</strong> Não é dispositivo médico e não substitui avaliação
            profissional. Nenhum dado pessoal, vídeo, áudio ou localização é coletado.
          </p>
          <p>
            <strong>Captura apenas com a página aberta em primeiro plano; sem garantia de segundo plano.</strong>{" "}
            (Foreground only; no background capture guarantee.)
          </p>
        </div>

        <div className="fg-capture-tabs" role="tablist" aria-label="Captura" style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <button type="button" role="tab" aria-selected={tab === "main"} data-testid="capture-tab-main" className={tab === "main" ? "fg-btn fg-btn-primary" : "fg-btn fg-btn-secondary"} onClick={() => setTab("main")}>
            {t("capture.tab.main")}
          </button>
          <button type="button" role="tab" aria-selected={tab === "live"} data-testid="capture-tab-live" className={tab === "live" ? "fg-btn fg-btn-primary" : "fg-btn fg-btn-secondary"} onClick={() => setTab("live")}>
            {t("capture.tab.live")}
          </button>
        </div>

        {tab === "main" && (
          <section
            className={`fg-state-hero ${!running ? "neutral" : showImpactAlert ? "alert" : "ok"}`}
            data-testid="capture-state-card"
            aria-live="polite"
            role="status"
            style={{ flexDirection: "column", gap: 4 }}
          >
            <div>
              <span aria-hidden="true">{!running ? "○" : showImpactAlert ? "⚠" : "●"}</span>{" "}
              <span>
                {!running
                  ? t("capture.state.stopped")
                  : showImpactAlert
                    ? t("capture.state.impact")
                    : t("capture.state.monitoring")}
              </span>
            </div>
            {running && (
              <div style={{ fontSize: 13, fontWeight: 400 }}>
                {showImpactAlert ? t("capture.state.impact.sub") : t("capture.state.monitoring.sub")}
              </div>
            )}
          </section>
        )}

        {tab === "live" && (
          <section className="fg-section-card" data-testid="capture-live-panel" style={{ marginTop: 12 }}>
            <h2 className="fg-card-title">{t("capture.live.chart")}</h2>
            <LiveChart pointsRef={magRef} />
            <p data-testid="capture-live-stats" style={{ fontWeight: 600 }}>
              {t("capture.live.hz")}: {hz} · {t("capture.live.impacts", { n: impactCount })} ·{" "}
              {lastImpactAt ? t("capture.live.last_impact", { s: Math.max(0, Math.round((nowTick - lastImpactAt) / 1000)) }) : t("capture.live.no_impact")}
            </p>
            <p data-testid="capture-live-wait">
              {t("capture.live.wait", { value: t("capture.live.no") })} ·{" "}
              {t("capture.live.send", {
                sent: queueItems.filter((i) => i.state === "delivered").length,
                pending: queueItems.filter((i) => i.state === "pending").length,
                failed: queueItems.filter((i) => i.state === "failed").length,
              })}
            </p>
            <TechnicalDetails testId="capture-live-tech">
              <p>{t("capture.live.tech_note")}</p>
              <p>Hz: {hz} · amostras: {sampleCount} · janela: {WINDOW_MS} ms · envios: {sentCount}</p>
              <p>último incidente: {lastIncidentId ?? "—"}</p>
            </TechnicalDetails>
          </section>
        )}

        {paired && (
          <section className="fg-section-card fg-capture-section" data-testid="capture-paired" style={{ marginTop: 12 }}>
            <p className="fg-state-hero ok" data-testid="capture-paired-title" style={{ fontSize: 18 }}>
              <span aria-hidden="true">●</span>
              <span>{t("capture.paired.title")}</span>
            </p>
            <p className="fg-muted">{t("capture.paired.ready")}</p>
            <div className="fg-capture-actions">
              <button type="button" className="fg-btn fg-btn-primary" onClick={() => void startLive()} disabled={running} data-testid="capture-start-live">
                {t("capture.start.simple")}
              </button>
              <button type="button" className="fg-btn fg-btn-danger" onClick={stopCapture} disabled={!running} data-testid="capture-stop">
                Parar
              </button>
            </div>
            {lastError ? <p className="fg-alert" role="alert" data-testid="capture-error">{lastError}</p> : null}
            {sensorError ? <p className="fg-alert" role="alert" data-testid="capture-sensor-error">{sensorError}</p> : null}
          </section>
        )}
        {pairingMissing && (
          <p className="fg-alert" role="alert" data-testid="capture-pairing-missing">{t("capture.paired.missing")}</p>
        )}
        <div style={{ marginTop: 12 }}>
          <button
            type="button"
            className="fg-btn fg-btn-secondary"
            data-testid="capture-advanced-toggle"
            aria-expanded={advanced}
            onClick={() => setAdvanced((v) => !v)}
          >
            {advanced ? t("capture.advanced.hide") : t("capture.advanced.show")}
          </button>
        </div>
        {advanced && (
        <section className="fg-section-card fg-capture-section" aria-labelledby="capture-session-title">
          <h2 id="capture-session-title" className="fg-card-title">
            Sessão e dispositivo
          </h2>
          <div className="fg-capture-grid">
            <label>
              session_id
              <input
                data-testid="capture-session-id"
                value={sessionId}
                onChange={(e) => setSessionId(e.target.value)}
                placeholder="session-..."
                autoComplete="off"
                disabled={running}
              />
            </label>
            <label>
              subject_ref
              <input
                data-testid="capture-subject-ref"
                value={subjectRef}
                onChange={(e) => setSubjectRef(e.target.value)}
                autoComplete="off"
                disabled={running}
              />
            </label>
            <label>
              Token da sessão (SUBJECT) — só em memória
              <input
                data-testid="capture-token"
                type="password"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                autoComplete="off"
                disabled={running}
              />
            </label>
            <label>
              device_id
              <input
                data-testid="capture-device-id"
                value={deviceId}
                onChange={(e) => setDeviceId(e.target.value)}
                autoComplete="off"
                disabled={running}
              />
            </label>
            <label>
              body_position
              <select
                data-testid="capture-body-position"
                value={bodyPosition}
                onChange={(e) => setBodyPosition(e.target.value as BodyPosition)}
                disabled={running}
              >
                {BODY_POSITIONS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Gateway (vazio = mesma origem)
              <input
                data-testid="capture-gateway-base"
                value={gatewayBase}
                onChange={(e) => setGatewayBase(e.target.value)}
                placeholder="mesma origem (CSP connect-src 'self')"
                autoComplete="off"
                disabled={running}
              />
            </label>
          </div>
          <div className="fg-capture-actions">
            <button type="button" className="fg-btn fg-btn-secondary" onClick={useDemoSession} disabled={running} data-testid="capture-use-demo-session">
              Usar sessão do /demo
            </button>
            {!paired && (
              <button type="button" className="fg-btn fg-btn-primary" onClick={() => void startLive()} disabled={running} data-testid="capture-start-live">
                Iniciar captura LIVE (sensores)
              </button>
            )}
            <button type="button" className="fg-btn fg-btn-secondary" onClick={startSynthetic} disabled={running} data-testid="capture-simulate">
              Iniciar simulação SYNTHETIC
            </button>
            {!paired && (
              <button type="button" className="fg-btn fg-btn-danger" onClick={stopCapture} disabled={!running} data-testid="capture-stop">
                Parar
              </button>
            )}
          </div>
          {sessionMsg ? <p className="fg-muted" data-testid="capture-session-msg">{sessionMsg}</p> : null}
          {lastError ? <p className="fg-alert" role="alert" data-testid="capture-error">{lastError}</p> : null}
          {sensorError ? <p className="fg-alert" role="alert" data-testid="capture-sensor-error">{sensorError}</p> : null}
        </section>
        )}

        <section className="fg-section-card fg-capture-section" aria-labelledby="capture-state-title">
          <h2 id="capture-state-title" className="fg-card-title">
            Estado da captura
          </h2>
          <p className="fg-capture-mode" data-testid="capture-mode-badge">
            {mode ? <InputModeBadge mode={mode} verified={false} /> : <span className="fg-chip">PARADO</span>}
            {mode === "SYNTHETIC" ? (
              <span className="fg-muted"> SYNTHETIC — dados simulados, não são de uma pessoa real.</span>
            ) : null}
            {mode === "LIVE" ? (
              <span className="fg-muted"> LIVE — sensores reais do navegador; hardware_verified=false; apenas primeiro plano.</span>
            ) : null}
          </p>
          <dl className="fg-capture-stats">
            <div>
              <dt>Fonte de sensor</dt>
              <dd data-testid="capture-sensor-source">{sourceLabel}</dd>
            </div>
            <div>
              <dt>Taxa efetiva (última janela)</dt>
              <dd>
                <span data-testid="capture-hz">{hz.toFixed(1)}</span> Hz
              </dd>
            </div>
            <div>
              <dt>Amostras recebidas</dt>
              <dd data-testid="capture-samples">{sampleCount}</dd>
            </div>
            <div>
              <dt>Envelopes gerados</dt>
              <dd data-testid="capture-sent">{sentCount}</dd>
            </div>
            <div>
              <dt>Último incident_id (ack)</dt>
              <dd data-testid="capture-incident-id">{lastIncidentId ?? "—"}</dd>
            </div>
            <div>
              <dt>Mobilidade (janelas enviadas)</dt>
              <dd data-testid="capture-mobility-sent">{mobilitySent}</dd>
            </div>
            <div>
              <dt>Última resposta de mobilidade</dt>
              <dd data-testid="capture-mobility-last">{mobilityLast ?? "—"}</dd>
            </div>
          </dl>
          {heartbeatError ? <p className="fg-alert" data-testid="capture-heartbeat-error">{heartbeatError}</p> : null}
          {mobilityError ? <p className="fg-alert" role="alert" data-testid="capture-mobility-error">{mobilityError}</p> : null}
        </section>

        <section className="fg-section-card fg-capture-section" aria-labelledby="capture-queue-title">
          <h2 id="capture-queue-title" className="fg-card-title">
            Fila idempotente (local)
          </h2>
          <p className="fg-muted">
            Idempotência por (session_id, event_id); confirmação só após resposta do servidor. Chave local:
            <code>fallguard.capture.outbox.v1</code>.
          </p>
          <p data-testid="capture-queue-counts">
            entregues: {counts.delivered} · pendentes: {counts.pending} · falhas: {counts.failed}
          </p>
          <ul className="fg-capture-list">
            {queueItems.slice(-8).reverse().map((it) => (
              <li key={`${it.session_id}|${it.event_id}`} data-testid="capture-queue-item">
                <code>{it.event_id}</code> — <strong>{it.state}</strong> · tentativas: {it.attempts}
                {it.ack?.incident_id ? ` · incidente: ${it.ack.incident_id}` : ""}
                {it.reason ? ` · motivo: ${it.reason}` : ""}
                {it.last_error ? ` · erro: ${it.last_error}` : ""}
              </li>
            ))}
          </ul>
        </section>

        <section className="fg-section-card fg-capture-section" aria-labelledby="capture-coverage-title">
          <h2 id="capture-coverage-title" className="fg-card-title">
            Cobertura v2 (por dispositivo / sensor / posição)
          </h2>
          <p>
            Estado agregado:{" "}
            <strong data-testid="capture-coverage-aggregate">{coverage ? coverage.aggregate : "—"}</strong>
            {coverage ? (
              <span className="fg-muted">
                {" "}
                · regra {coverage.rule_version} · avaliado em {coverage.evaluated_at}
              </span>
            ) : null}
          </p>
          {coverageError ? <p className="fg-alert" data-testid="capture-coverage-error">{coverageError}</p> : null}
          {coverage && coverage.coverage.length > 0 ? (
            <div className="fg-table-wrap">
              <table className="fg-table">
                <thead>
                  <tr>
                    <th>device_id</th>
                    <th>sensor</th>
                    <th>posição</th>
                    <th>estado</th>
                    <th>idade (s)</th>
                  </tr>
                </thead>
                <tbody>
                  {coverage.coverage.map((c) => (
                    <tr key={`${c.device_id}|${c.sensor}|${c.body_position}`} data-testid="capture-coverage-row">
                      <td>{c.device_id}</td>
                      <td>{c.sensor}</td>
                      <td>{c.body_position}</td>
                      <td>{c.state}</td>
                      <td>{c.age_s == null ? "—" : c.age_s.toFixed(1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="fg-muted" data-testid="capture-coverage-empty">
              Sem entradas de cobertura ainda.
            </p>
          )}
        </section>
      </main>
    </div>
  );
}
