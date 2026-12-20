/**
 * Spike G0 — vídeo/webcam → MediaPipe Pose Landmarker no navegador.
 *
 * - Processamento 100% local: nenhum frame sai do cliente (ADR-0001, H05).
 * - Entradas: arquivo de vídeo local (replay) OU webcam mediante ação
 *   explícita; a câmera é liberada ao parar (RF03).
 * - Qualidade de tracking insuficiente vira estado DEGRADED, nunca
 *   "normal" (RF05).
 * - Evidências candidatas (só features, sem imagem) vão ao backend da
 *   sessão de demo; o estado de entrega é mostrado sem otimismo (RF22).
 * - Página em MODO TESTE: nenhum alerta/contato real.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { DrawingUtils, FilesetResolver, PoseLandmarker } from "@mediapipe/tasks-vision";
import { POSE_MODEL_URL, POSE_MODEL_VERSION, WASM_BASE_URL, WASM_VERSION } from "./config";
import { assessPoseQuality, QUALITY_RULES_VERSION, type QualityResult } from "../pose/quality";
import { buildVisionEvidence, VisualFallDetector, type EvidenceV1, type InputMode } from "../pose/detector";
import { ensureSession, postEvidence, sendHeartbeat, type DemoSession } from "../api";
import { postEvidenceV2, postHeartbeatV2 } from "../capture/captureApi";
import { consumePairingFromLocation } from "../ui/pairing";
import { visionHeartbeatQuality } from "../pose/heartbeat";
import { cameraErrorMessage } from "./cameraError";
import { identify, loadManifest, sha256Hex, type SampleEntry, type SourceIdentity } from "../samples";
import { InputModeBadge } from "../ui/InputModeBadge";
import { OutboxPanel } from "../ui/OutboxPanel";
import { useOutbox } from "../ui/useOutbox";
import { TechnicalDetails } from "../ui/TechnicalDetails";
import { PlatformFooter } from "../platform/PlatformFooter";
import { PlatformHeader } from "../platform/PlatformHeader";
import "../platform/platform.css";
import { useI18n } from "../i18n/useI18n";

type SourceMode = "none" | "replay" | "webcam";

/** PRD §8.2: heartbeat a cada 2 s (valor de engenharia). */
const HEARTBEAT_MS = 2000;

/** Sem sessão (backend fora): a evidência é gerada localmente e marcada como não enviada. */
const NO_SESSION = "no-session";
const NO_SUBJECT = "no-subject";
/** v1.2 rc17: câmera ambiente emite heartbeat/envelope v2 só com VITE_V12_UX=1. */
const V12_UX = import.meta.env.VITE_V12_UX === "1";


type Delivery = { state: "sending" } | { state: "accepted" | "duplicate"; incidentId: string | null } | { state: "failed"; reason: string };

export function SpikePosePage() {
  const { t, lang } = useI18n();
  const en = lang === "en";
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const landmarkerRef = useRef<PoseLandmarker | null>(null);
  const drawingRef = useRef<DrawingUtils | null>(null);
  const rafRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const facingRef = useRef<"environment" | "user">("environment");
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const objectUrlRef = useRef<string | null>(null);
  const lastVideoTimeRef = useRef(-1);
  const [delegate, setDelegate] = useState<"GPU" | "CPU" | null>(null);
  const [inferences, setInferences] = useState(0);
  const [framesWithPose, setFramesWithPose] = useState(0);

  const [mode, setMode] = useState<SourceMode>("none");
  const [quality, setQuality] = useState<QualityResult | null>(null);
  const [status, setStatus] = useState("Carregando modelo… (assets fixados e versionados)");
  const [sourceLabel, setSourceLabel] = useState<string>("");
  const detectorRef = useRef(new VisualFallDetector());
  const lastDetT = useRef<number | null>(null);
  const seqRef = useRef(0);
  // rc28: sequência persistida por sessão para a primeira simulação após recarregar não colidir (idempotência mantida).
  const seqKeyRef = useRef<string>("fallguard.spike.seq.anon");
  const loadSeq = useCallback((sessionId: string) => {
    seqKeyRef.current = `fallguard.spike.seq.${sessionId}`;
    try {
      const stored = Number(localStorage.getItem(seqKeyRef.current) ?? "0");
      seqRef.current = Number.isFinite(stored) && stored > 0 ? stored : 0;
    } catch {
      seqRef.current = 0;
    }
  }, []);
  const bumpSeq = useCallback(() => {
    seqRef.current += 1;
    try {
      localStorage.setItem(seqKeyRef.current, String(seqRef.current));
    } catch {
      /* sem localStorage: sequência só em memória */
    }
    return seqRef.current;
  }, []);
  const sourceRef = useRef<{ inputMode: InputMode; sourceId: string; provenanceRef: string }>({
    inputMode: "REPLAY",
    sourceId: "",
    provenanceRef: "",
  });
  const manifestRef = useRef<SampleEntry[] | null>(null);
  const [identity, setIdentity] = useState<SourceIdentity | null>(null);
  const [evidences, setEvidences] = useState<EvidenceV1[]>([]);
  const [delivery, setDelivery] = useState<Record<string, Delivery>>({});
  const sessionRef = useRef<DemoSession | null>(null);
  const [sessionInfo, setSessionInfo] = useState<string>("conectando…");
  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [platformSession, setPlatformSession] = useState<DemoSession | null>(null);
  // RF28 (experimental): fila local para quando a rede/backend cai.
  const { items: outboxItems, enqueue } = useOutbox((item) => {
    const s = sessionRef.current;
    if (!s) throw new Error("sem sessão de demo");
    return postEvidence(s, item.evidence);
  });
  // Cobertura (RF11): heartbeat da modalidade VISÃO enquanto há fonte ativa.
  const qualityRef = useRef<QualityResult | null>(null);
  const streamIdRef = useRef(`vision-${crypto.randomUUID()}`);
  const hbSeqRef = useRef(0);
  const sourceActiveRef = useRef(false);
  const [hbStatus, setHbStatus] = useState("não iniciada (nenhuma fonte ativa)");
  // v1.2 rc17: câmera ambiente (cômodo = nome humano; pareamento pelo mesmo QR/link).
  const [room, setRoom] = useState("");
  const roomRef = useRef("");
  const [paired, setPaired] = useState(false);
  const [pairError, setPairError] = useState(false);
  const pairingHandledRef = useRef(false);
  const v2SeqRef = useRef(0);
  const [v2HbStatus, setV2HbStatus] = useState("não iniciada");
  const [v2EvStatus, setV2EvStatus] = useState("nenhuma evidência v2 enviada");
  const deviceId = useCallback(
    () => (roomRef.current.trim() ? `camera:${roomRef.current.trim().slice(0, 40)}` : "camera-ambiente"),
    [],
  );

  const sendBeat = useCallback((active: boolean) => {
    const s = sessionRef.current;
    if (!s) {
      setHbStatus("NÃO REPORTADA: sem sessão com o servidor");
      return;
    }
    hbSeqRef.current += 1;
    const src = sourceRef.current;
    sendHeartbeat(s, {
      schema_version: "1.0",
      modality: "VISION",
      input_mode: src.inputMode,
      source_id: src.sourceId || "none",
      stream_id: streamIdRef.current,
      sent_at: new Date().toISOString(),
      sequence: hbSeqRef.current,
      active,
      quality: active ? visionHeartbeatQuality(qualityRef.current) : { state: "DEGRADED", reasons: ["source_stopped"] },
    })
      .then(() =>
        setHbStatus(active ? `reportada às ${new Date().toLocaleTimeString("pt-BR")}` : "fonte parada reportada ao servidor"),
      )
      .catch((e) => setHbStatus(`FALHA ao reportar cobertura: ${String((e as Error).message)}`));
    if (V12_UX) {
      const seq = v2SeqRef.current++;
      const q = active ? visionHeartbeatQuality(qualityRef.current) : { state: "DEGRADED" as const, reasons: ["source_stopped"] };
      postHeartbeatV2("", s.token, {
        schema_version: "2.0",
        session_id: s.session_id,
        device_id: deviceId(),
        device_kind: "WEBCAM",
        body_position: "FULL_BODY",
        sensors: [
          { sensor: "POSE", available: true, sampling_effective_hz: null },
          { sensor: "CAMERA", available: true, sampling_effective_hz: null },
        ],
        clock_state: "UNSYNCED",
        sent_at: new Date().toISOString(),
        sequence: seq,
        active,
        quality: q,
      })
        .then(() => setV2HbStatus(active ? "v2 reportada" : "v2 parada reportada"))
        .catch((e) => setV2HbStatus(`FALHA v2: ${String((e as Error).message)}`));
    }
  }, [deviceId]);

  useEffect(() => {
    // Manifesto de amostras autorizadas (RF02). Sem manifesto, todo arquivo é "não verificado".
    loadManifest()
      .then((m) => (manifestRef.current = m))
      .catch(() => (manifestRef.current = []));
  }, []);

  useEffect(() => {
    // StrictMode reexecuta efeitos no dev: o fragmento #pair= só pode ser consumido uma vez.
    if (pairingHandledRef.current) return;
    pairingHandledRef.current = true;
    const pair = consumePairingFromLocation();
    if (pair) {
      // Pareamento pelo mesmo QR/link do SensorModal: token só em memória, sem localStorage.
      const pairedSession: DemoSession = {
        session_id: pair.session_id,
        subject_ref: pair.subject_ref,
        token: pair.token,
        caregiver_token: "",
        expires_at: "",
        mode: "TEST",
      };
      sessionRef.current = pairedSession;
      loadSeq(pair.session_id);
      setPlatformSession(pairedSession);
      setSessionId(pair.session_id);
      setPaired(true);
      setSessionInfo(`${pair.session_id} (sujeito fictício ${pair.subject_ref})`);
      return;
    }
    if (location.hash.startsWith("#pair=")) setPairError(true);
    ensureSession()
      .then((s) => {
        sessionRef.current = s;
        loadSeq(s.session_id);
        setPlatformSession(s);
        setSessionId(s.session_id);
        setSessionInfo(`${s.session_id} (sujeito fictício ${s.subject_ref})`);
      })
      .catch((e) => setSessionInfo(`indisponível: ${String((e as Error).message)}. Evidências ficarão só locais.`));
  }, [loadSeq]);

  /** v1.2 rc17: envelope v2 VISION (WEBCAM/FULL_BODY) junto do caminho v1. */
  const sendV2 = useCallback((ev: EvidenceV1) => {
    if (!V12_UX) return;
    const s = sessionRef.current;
    if (!s || s.session_id === NO_SESSION) return;
    const envelope = {
      schema_version: "2.0",
      event_id: ev.event_id,
      session_id: s.session_id,
      subject_ref: s.subject_ref,
      device_id: deviceId(),
      device_kind: "WEBCAM",
      body_position: "FULL_BODY",
      source: "VISION",
      input_mode: ev.input_mode,
      source_id: ev.source_id || "webcam",
      observed_at: ev.observed_at,
      sequence: ev.sequence,
      clock_state: "UNSYNCED",
      clock_sync: { state: "UNSYNCED", source: "NONE" },
      capabilities: [
        { sensor: "POSE", available: true },
        { sensor: "CAMERA", available: true },
      ],
      sampling_effective_hz: null,
      quality: ev.quality,
      kind: ev.kind,
      features: ev.features as Record<string, string | number | boolean | null>,
      refs: [],
      detector_version: ev.detector_version,
      provenance: { mode: ev.input_mode, ref: ev.provenance_ref, hardware_verified: false },
    };
    postEvidenceV2("", s.token, envelope)
      .then((ack) =>
        setV2EvStatus(
          `${ack.status === "accepted" ? "aceita" : "duplicata"}${ack.incident_id ? ` → ${ack.incident_id}` : ""}`,
        ),
      )
      .catch((e) => setV2EvStatus(`FALHA v2: ${String((e as Error).message)}`));
  }, [deviceId]);

  const send = useCallback((ev: EvidenceV1) => {
    sendV2(ev);
    const s = sessionRef.current;
    if (!s) {
      setDelivery((d) => ({ ...d, [ev.event_id]: { state: "failed", reason: "sem sessão (backend indisponível)" } }));
      return;
    }
    setDelivery((d) => ({ ...d, [ev.event_id]: { state: "sending" } }));
    postEvidence(s, ev)
      .then((ack) =>
        setDelivery((d) => ({ ...d, [ev.event_id]: { state: ack.status, incidentId: ack.incident_id } })),
      )
      .catch((e) => {
        const msg = String((e as Error).message);
        const reason = /sequence_reused/.test(msg) ? t("capture.error.sequence_reused") : msg;
        setDelivery((d) => ({ ...d, [ev.event_id]: { state: "failed", reason } }));
        // RF28 (experimental): guarda na fila local; confirmação só após resposta do servidor.
        enqueue(s.session_id, ev as unknown as Record<string, unknown>);
      });
  }, [enqueue, sendV2]);

  /** Evidência SINTÉTICA explícita para testar o estado de entrega sem depender de detecção. */
  const sendSyntheticTest = useCallback(() => {
    const seq = bumpSeq();
    const ev = buildVisionEvidence(
      {
        kind: "POSSIBLE_POSTURE_TRANSITION",
        transitionStartT: 0,
        transitionEndT: 0.6,
        detectedAtT: 1.6,
        features: {
          trunk_orientation: "near_horizontal",
          tracking_state: "adequate",
          trunk_inclination_deg: 84.2,
          hip_drop_torso: 1.07,
          transition_s: 0.6,
          hold_s: 1.0,
        },
      },
      {
        sessionId: sessionRef.current?.session_id ?? NO_SESSION,
        subjectRef: sessionRef.current?.subject_ref ?? NO_SUBJECT,
        inputMode: "SYNTHETIC",
        sourceId: "synthetic-test-evidence",
        provenanceRef: "manifest:synthetic-test-evidence@sha256:test",
        qualityRulesVersion: QUALITY_RULES_VERSION,
        mediaOffsetS: 0,
        sequence: seq,
      },
    );
    setEvidences((prev) => [ev, ...prev].slice(0, 20));
    send(ev);
  }, [bumpSeq, send]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const fileset = await FilesetResolver.forVisionTasks(WASM_BASE_URL);
        const create = (delegate: "GPU" | "CPU") =>
          PoseLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: POSE_MODEL_URL, delegate },
            runningMode: "VIDEO",
            numPoses: 1,
          });
        let landmarker: PoseLandmarker;
        // ?delegate=cpu força CPU (testes headless: WebGL por software é lento demais).
        const forceCpu = new URLSearchParams(location.search).get("delegate") === "cpu";
        try {
          if (forceCpu) throw new Error("CPU forçada por ?delegate=cpu");
          landmarker = await create("GPU");
          setDelegate("GPU");
        } catch {
          // Sem WebGL utilizável (ex.: navegador headless): segue em CPU.
          landmarker = await create("CPU");
          setDelegate("CPU");
        }
        if (cancelled) {
          landmarker.close();
          return;
        }
        landmarkerRef.current = landmarker;
        const ctx2d = canvasRef.current?.getContext("2d");
        if (ctx2d) drawingRef.current = new DrawingUtils(ctx2d);
        setStatus(
          "Modelo pronto. Escolha um vídeo autorizado ou habilite a webcam (processamento local, sem upload de frames).",
        );
      } catch (err) {
        setStatus(`Falha ao carregar o modelo: ${String(err)}`);
      }
    })();
    return () => {
      cancelled = true;
      landmarkerRef.current?.close();
      landmarkerRef.current = null;
    };
  }, []);

  const stopRaf = () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
  };

  /** Libera vídeo, object URL e câmera, sem tocar no estado React (seguro no unmount). */
  const release = useCallback(() => {
    stopRaf();
    const video = videoRef.current;
    if (video) {
      video.pause();
      video.srcObject = null;
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    }
    // Libera a câmera explicitamente (RF03).
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  const teardown = useCallback(() => {
    release();
    if (sourceActiveRef.current) {
      sourceActiveRef.current = false;
      sendBeat(false); // fonte parada explicitamente → UNAVAILABLE (source_stopped)
    }
    qualityRef.current = null;
    detectorRef.current.reset();
    lastDetT.current = null;
    setMode("none");
    setQuality(null);
    setSourceLabel("");
    setStatus("Parado. Câmera liberada (se estava em uso).");
  }, [release, sendBeat]);

  useEffect(() => release, [release]);

  const runLoop = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const landmarker = landmarkerRef.current;
    const drawing = drawingRef.current;
    if (!video || !canvas || !landmarker || !drawing) {
      // rc24: nunca silenciar — mostra motivo humano quando o loop não pode iniciar.
      const missing = [
        !video ? "vídeo" : "",
        !canvas ? "canvas" : "",
        !landmarker ? "modelo de pose" : "",
        !drawing ? "contexto 2D" : "",
      ].filter(Boolean).join(", ");
      setStatus(`Não foi possível iniciar o processamento de pose (${missing}). Recarregue a página.`);
      return;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setStatus("Não foi possível obter o contexto 2D do canvas para desenhar os pontos do corpo.");
      return;
    }

    const step = () => {
      if (video.readyState >= 2 && video.currentTime !== lastVideoTimeRef.current) {
        lastVideoTimeRef.current = video.currentTime;
        if (video.videoWidth > 0 && video.videoHeight > 0) {
          // Canvas do tamanho intrínseco do vídeo; landmarks já vêm normalizados.
          if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
          }
        }
        let result;
        try {
          result = landmarker.detectForVideo(video, performance.now());
        } catch (err) {
          stopRaf();
          setStatus(`Falha no processamento de pose: ${String((err as Error)?.message ?? err)}. Pare e tente ligar a câmera de novo.`);
          return;
        }
        setInferences((n) => n + 1);
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const lm = result.landmarks?.[0];
        const frame = { width: video.videoWidth, height: video.videoHeight };
        const q = assessPoseQuality(lm, frame);
        qualityRef.current = q;
        setQuality(q);

        // Detector: tempo de mídia no replay; relógio monotônico ao vivo.
        const isLive = streamRef.current !== null;
        const t = isLive ? performance.now() / 1000 : video.currentTime;
        if (lastDetT.current !== null && t < lastDetT.current) detectorRef.current.reset(); // loop do vídeo
        lastDetT.current = t;
        const det = detectorRef.current.push({ t, landmarks: lm, quality: q, frame });
        if (det) {
          const seq = bumpSeq();
          const ev = buildVisionEvidence(det, {
            sessionId: sessionRef.current?.session_id ?? NO_SESSION,
            subjectRef: sessionRef.current?.subject_ref ?? NO_SUBJECT,
            inputMode: sourceRef.current.inputMode,
            sourceId: sourceRef.current.sourceId,
            provenanceRef: sourceRef.current.provenanceRef,
            qualityRulesVersion: QUALITY_RULES_VERSION,
            mediaOffsetS: isLive ? null : Math.round(det.detectedAtT * 100) / 100,
            sequence: seq,
          });
          setEvidences((prev) => [ev, ...prev].slice(0, 20));
          send(ev);
        }
        if (lm && lm.length > 0) {
          setFramesWithPose((n) => n + 1);
          // Esqueleto em cor apagada quando degradado: não parecer confiável.
          const ok = q.state === "ADEQUATE";
          drawing.drawConnectors(lm, PoseLandmarker.POSE_CONNECTIONS, {
            color: ok ? "#4cc9f0" : "#888888",
            lineWidth: 3,
          });
          drawing.drawLandmarks(lm, { color: ok ? "#f72585" : "#aaaaaa", lineWidth: 1, radius: 4 });
        }
      }
      rafRef.current = requestAnimationFrame(step);
    };
    stopRaf();
    rafRef.current = requestAnimationFrame(step);
  }, [send]);

  const startReplay = useCallback(
    async (file: File) => {
      teardown();
      const video = videoRef.current;
      if (!video) return;
      // Rótulo e proveniência pelo hash do conteúdo contra o manifesto (RF02), não por escolha
      // manual. O nome do arquivo (pode ser pessoal) nunca sai do navegador.
      setStatus("Identificando a entrada pelo manifesto…");
      const id = identify(await sha256Hex(await file.arrayBuffer()), manifestRef.current ?? []);
      sourceRef.current = { inputMode: id.inputMode, sourceId: id.sourceId, provenanceRef: id.provenanceRef };
      setIdentity(id);
      const url = URL.createObjectURL(file);
      objectUrlRef.current = url;
      video.srcObject = null;
      video.src = url;
      video.loop = true;
      setMode("replay");
      setSourceLabel(`${id.inputMode} · ${id.sourceId}${id.verified ? "" : " (FONTE NÃO VERIFICADA)"}`);
      setStatus("Reproduzindo replay local. Nenhum frame é enviado a servidor algum.");
      video
        .play()
        .then(() => runLoop())
        .catch((e) => setStatus(`Não foi possível reproduzir: ${String(e)}`));
    },
    [teardown, runLoop],
  );

  const startWebcam = useCallback(async (preferred: "environment" | "user" = "environment") => {
    teardown();
    const video = videoRef.current;
    if (!video) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setMode("none");
      setStatus("Este navegador não expõe a câmera (getUserMedia indisponível). Você ainda pode usar um vídeo de replay.");
      return;
    }
    const getStream = (facingMode?: "environment" | "user") =>
      navigator.mediaDevices.getUserMedia({
        video: facingMode
          ? { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: { ideal: facingMode } }
          : { width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false, // áudio nunca é solicitado (ADR-0003)
      });
    try {
      // Desktop pode não ter câmera "environment": tenta traseira, depois frontal, depois qualquer câmera.
      let used: "environment" | "user" | "any" = preferred;
      let stream: MediaStream | null = null;
      try {
        stream = await getStream(preferred);
      } catch {
        used = "user";
        try {
          stream = await getStream("user");
        } catch {
          used = "any";
          stream = await getStream();
        }
      }
      facingRef.current = used === "environment" ? "environment" : "user";
      if (used !== "any") setFacing(used);
      streamRef.current = stream;
      sourceRef.current = { inputMode: "LIVE", sourceId: "webcam", provenanceRef: "live-webcam" };
      setIdentity(null);
      // rc24: não usar src="" (deixava o elemento em estado de erro/loading em alguns Chrome);
      // limpa atributos de replay e liga o MediaStream diretamente.
      video.removeAttribute("src");
      video.autoplay = true;
      video.muted = true;
      video.playsInline = true;
      video.srcObject = stream;
      setMode("webcam");
      setSourceLabel(
        `LIVE · webcam (${used === "environment" ? "traseira" : used === "user" ? "frontal" : "qualquer câmera"}, permissão concedida explicitamente)`,
      );
      setStatus("Câmera ativa. Só os pontos do corpo são mostrados; pare para liberar a câmera.");
      await video.play();
      // Só inicia o loop quando houver frame decodificado (readyState >= 2).
      if (video.readyState >= 2) {
        runLoop();
      } else {
        const onReady = () => runLoop();
        video.addEventListener("loadeddata", onReady, { once: true });
        window.setTimeout(() => {
          if (streamRef.current === stream && video.readyState < 2) {
            setStatus("A câmera ligou, mas o navegador não entregou imagens (readyState insuficiente). Pare e tente ligar de novo.");
          }
        }, 4000);
      }
    } catch (err) {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setMode("none");
      setSourceLabel("");
      setStatus(`${cameraErrorMessage(err)} Você ainda pode usar um vídeo de replay.`);
    }
  }, [teardown, runLoop]);

  useEffect(() => {
    if (mode === "none") return;
    sourceActiveRef.current = true;
    sendBeat(true);
    const id = setInterval(() => sendBeat(true), HEARTBEAT_MS);
    return () => clearInterval(id);
  }, [mode, sendBeat]);

  const qualityLabel = !quality
    ? "—"
    : quality.state === "ADEQUATE"
      ? "ADEQUADO — ombros e quadris visíveis, no quadro, proporções plausíveis"
      : quality.state === "NO_PERSON"
        ? "SEM PESSOA detectada (ausência de sinal ≠ pessoa segura)"
        : "DEGRADADO — tracking insuficiente; nada é inferido destes frames (RF05)";

  return (
    <div className="fg-app min-h-screen bg-white text-ink">
      <a className="skip-link" href="#conteudo">{t("skip")}</a>
      <PlatformHeader session={platformSession} v2Coverage={null} showSessionInfo={false} />
      <main id="conteudo" tabIndex={-1} className="mx-auto flex max-w-[1440px] flex-col gap-5 px-4 pt-6 pb-14 md:px-16 md:pt-8">
        <div className="flex flex-col gap-1.5">
          <h1 style={{ fontSize: "clamp(28px, 3vw, 32px)", lineHeight: 1.15, fontWeight: 600, letterSpacing: "-0.025em" }}>{t("spike.ambient.title")}</h1>
          <p className="fg-muted" data-testid="ambient-instruction">{t("spike.ambient.instruction")}</p>
        </div>
        {pairError && <p className="fg-alert" role="alert" data-testid="ambient-pair-error">{t("spike.ambient.invalid_pair")}</p>}
        {paired && <p className="fg-muted" data-testid="ambient-paired" style={{ fontSize: 13 }}>{t("spike.ambient.paired")}</p>}
        <div>
          <label htmlFor="ambient-room" className="text-[14px] font-semibold text-ink" style={{ marginRight: 8 }}>{t("spike.ambient.room_label")}</label>
          <input
            id="ambient-room"
            data-testid="ambient-room"
            type="text"
            list="ambient-room-list"
            maxLength={40}
            placeholder={t("spike.ambient.room_placeholder")}
            value={room}
            onChange={(e) => {
              setRoom(e.target.value);
              roomRef.current = e.target.value;
            }}
            className="min-h-[44px] rounded-lg border border-rule bg-white px-3 py-2 text-[15px] text-ink"
          />
          <datalist id="ambient-room-list">
            {t("spike.ambient.room_suggestions").split(", ").map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            className="fg-btn fg-btn-primary"
            style={{ flex: 1, fontSize: 20, padding: "16px 24px", minHeight: 56 }}
            data-testid="spike-start-camera"
            onClick={() => void startWebcam(facingRef.current)}
          >
            {t("spike.ambient.start")}
          </button>
          <button
            type="button"
            className="fg-btn fg-btn-danger"
            style={{ flex: 1, fontSize: 20, padding: "16px 24px", minHeight: 56 }}
            data-testid="spike-stop-camera"
            onClick={teardown}
            disabled={mode === "none"}
          >
            {t("spike.ambient.stop")}
          </button>
        </div>
        {mode === "webcam" && (
          <button
            type="button"
            className="fg-btn fg-btn-secondary"
            data-testid="spike-switch-camera"
            onClick={() => void startWebcam(facing === "environment" ? "user" : "environment")}
          >
            {t("spike.switch_camera")} ({facing === "environment" ? t("spike.camera.back") : t("spike.camera.front")})
          </button>
        )}
        <section
          className={`fg-state-hero ${mode === "webcam" ? "ok" : "neutral"}`}
          data-testid="ambient-camera-state"
          aria-live="polite"
          role="status"
          style={{ flexDirection: "column", gap: 4, padding: "16px 18px" }}
        >
          <div data-testid="ambient-camera-indicator" style={{ fontSize: 21, fontWeight: 700, lineHeight: 1.25 }}>
            {mode === "webcam" ? t("spike.ambient.indicator") : t("spike.ambient.stopped")}
          </div>
        </section>
        <video ref={videoRef} playsInline muted aria-hidden="true" style={{ position: "absolute", width: 1, height: 1, opacity: 0, pointerEvents: "none" }} />
        {mode === "none" ? (
          <section className="fg-section-card" data-testid="ambient-before-card">
            <p>{t("spike.ambient.before_card")}</p>
          </section>
        ) : null}
        <div className="fg-spike-video" style={{ display: mode === "none" ? "none" : undefined }}>
          <canvas ref={canvasRef} data-testid="pose-canvas" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", background: "#000" }} />
        </div>

        <TechnicalDetails testId="spike-tech">
          <p data-testid="spike-intro">{t("spike.intro")}</p>
          <p data-testid="spike-steps"><strong>{t("spike.steps")}</strong></p>
          <p className="fg-muted" style={{ fontSize: 12 }}>{t("mode.explain")}</p>
          <p>Vídeo processado apenas no navegador — zero upload de frames (verifique no DevTools &gt; aba Network).</p>
          <p className="fg-muted" style={{ fontSize: 12 }}>
            MediaPipe tasks-vision {WASM_VERSION} · modelo {POSE_MODEL_VERSION} (URLs fixadas em src/spike/config.ts)
          </p>
          <div className="fg-spike-controls">
            <label className="fg-btn fg-btn-secondary fg-file-btn">
              Escolher vídeo autorizado (replay local)
              <input
                type="file"
                accept="video/*"
                style={{ display: "none" }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) startReplay(f);
                }}
              />
            </label>
            <button
              type="button"
              className="fg-btn fg-btn-secondary"
              data-testid="spike-test-evidence"
              onClick={sendSyntheticTest}
              title={en ? "Synthetic test evidence; not from real detection" : "Evidência SINTÉTICA de teste; não vem de detecção real"}
            >
              {en ? "Send synthetic test evidence (delivery, no detection)" : "Simular evidência SINTÉTICA de teste (entrega, sem detecção)"}
            </button>
          </div>
          <p data-testid="spike-points-only" style={{ fontWeight: 600 }}>{t("spike.points_only")}</p>
          {identity && (
            <div data-testid="source-identity" role={identity.verified ? undefined : "alert"} className={identity.verified ? "fg-card" : "fg-alert"} style={{ fontSize: 13 }}>
              <InputModeBadge mode={identity.inputMode} verified={identity.verified} />{" "}
              <strong>{en ? "Input" : "Entrada"} {identity.inputMode}</strong> · ID <code>{identity.sourceId}</code> · {en ? "provenance" : "proveniência"}{" "}
              <code>{identity.provenanceRef}</code>
              {identity.entry ? (
                <>
                  <br />
                  {identity.entry.description} {en ? "License" : "Licença"}: {identity.entry.license}.
                  {!identity.entry.valid_as_human_evidence && (en ? " Not valid as human evidence." : " Não serve como evidência em humanos.")}
                </>
              ) : (
                <>
                  <br />
                  {en ? "File outside the authorized sample manifest: labeled REPLAY from an unverified source." : "Arquivo fora do manifesto de amostras autorizadas: rotulado como REPLAY de fonte não verificada."}
                </>
              )}
            </div>
          )}
          <section className="fg-section-card" aria-label={en ? "Pose processing state" : "Estado do processamento de pose"} style={{ marginTop: 12 }}>
            <dl className="fg-spike-status">
              <dt>
                <strong>{en ? "Mode" : "Modo"}:</strong> {mode === "none" ? "—" : mode === "replay" ? "REPLAY" : "LIVE (webcam)"} ·{" "}
                <strong>{en ? "Source" : "Fonte"}:</strong> {sourceLabel || (en ? "none" : "nenhuma")}
              </dt>
              <dt data-testid="quality">
                <strong>{en ? "Quality" : "Qualidade"} ({QUALITY_RULES_VERSION}):</strong> {qualityLabel}
                {quality && (
                  <div data-testid="quality-plain" style={{ marginTop: 4, fontWeight: 600 }}>
                    {quality.state === "ADEQUATE"
                      ? t("spike.quality.adequate")
                      : quality.state === "NO_PERSON"
                        ? t("spike.quality.noperson")
                        : t("spike.quality.degraded")}
                  </div>
                )}
              </dt>
              {quality && quality.reasons.length > 0 && quality.state !== "NO_PERSON" && (
                <dt>
                  <strong>{en ? "Reasons" : "Motivos"}:</strong> <code>{quality.reasons.join(", ")}</code>
                </dt>
              )}
              <dt data-testid="inference-stats">
                <strong>{en ? "Inferences" : "Inferências"}:</strong> {inferences} · <strong>{en ? "frames with pose" : "frames com pose"}:</strong> {framesWithPose} ·{" "}
                <strong>delegate:</strong> {delegate ?? "—"}
              </dt>
              <dt data-testid="heartbeat-status">
                <strong>Cobertura:</strong> {hbStatus}
              </dt>
              {V12_UX && (
                <>
                  <dt data-testid="v2-heartbeat-status">
                    <strong>{en ? "Coverage v2 (WEBCAM, room)" : "Cobertura v2 (WEBCAM, cômodo)"}:</strong> {v2HbStatus}
                  </dt>
                  <dt data-testid="v2-evidence-status">
                    <strong>{en ? "Evidence v2 (VISION)" : "Evidência v2 (VISION)"}:</strong> {v2EvStatus}
                  </dt>
                </>
              )}
              <dt data-testid="status">
                <strong>{en ? "Status" : "Status"}:</strong> {status}
              </dt>
            </dl>
          </section>
          <section className="fg-section" aria-labelledby="evidence-title">
            <h2 id="evidence-title">
              {en ? "Candidate evidence" : "Evidências candidatas"} (<span data-testid="evidence-count">{evidences.length}</span>)
            </h2>
            <p className="fg-muted" style={{ fontSize: 12 }}>
              {en ? "Demo session" : "Sessão de demo"}: <span data-testid="session-info">{sessionInfo}</span> · <a href="/care">{en ? "open caregiver dashboard" : "abrir painel do cuidador"}</a>
              <br />
              {en ? "Candidate evidence ≠ confirmed fall. v1 contract (PRD §8.3); derived features only, no image." : "Evidência candidata ≠ queda confirmada. Contrato v1 (PRD §8.3); só features derivadas, sem imagem."}
            </p>
            <div className="fg-evidence-list">
              {evidences.map((ev) => {
                const d = delivery[ev.event_id];
                const label = !d
                  ? (en ? "not sent" : "não enviada")
                  : d.state === "sending"
                    ? (en ? "sending…" : "enviando…")
                    : d.state === "failed"
                      ? `${en ? "DELIVERY FAILED" : "FALHA NA ENTREGA"}: ${d.reason}`
                      : `${d.state === "accepted" ? (en ? "received by the server" : "recebida pelo servidor") : (en ? "already received (duplicate)" : "já recebida (duplicata)")}${d.incidentId ? ` → ${en ? "incident" : "incidente"} ${d.incidentId}` : ""}`;
                return (
                  <div key={ev.event_id} data-testid="evidence" className="fg-card">
                    <div data-testid="delivery" className={d?.state === "failed" ? "fg-alert" : undefined} style={{ fontWeight: 600 }}>
                      {d?.state === "failed" && <span aria-hidden="true">⚠ </span>}
                      {label}
                    </div>
                    <pre style={{ fontSize: 11, marginTop: 8, overflowX: "auto" }}>{JSON.stringify(ev, null, 2)}</pre>
                  </div>
                );
              })}
            </div>
          </section>
          <OutboxPanel items={outboxItems} sessionId={sessionId} />
        </TechnicalDetails>
        <PlatformFooter />
      </main>
    </div>
  );
}
