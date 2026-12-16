/**
 * Spike G0 — vídeo/webcam → MediaPipe Pose Landmarker no navegador.
 *
 * - Processamento 100% local: nenhum frame sai do cliente (ADR-0001, H05).
 * - Entradas: arquivo de vídeo local (replay) OU webcam mediante ação
 *   explícita; a câmera é liberada ao parar (RF03).
 * - Qualidade de tracking insuficiente vira estado DEGRADED, nunca
 *   "normal" (RF05).
 * - Página em MODO TESTE: não há backend, incidentes nem alertas reais.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  DrawingUtils,
  FilesetResolver,
  PoseLandmarker,
  type PoseLandmarkerResult,
} from "@mediapipe/tasks-vision";
import {
  CORE_LANDMARKS,
  DEGRADED_VISIBILITY_THRESHOLD,
  POSE_MODEL_URL,
  POSE_MODEL_VERSION,
  WASM_BASE_URL,
  WASM_VERSION,
} from "./config";

type SourceMode = "none" | "replay" | "webcam";
type TrackingState = "idle" | "no-person" | "tracking" | "degraded";

function meanCoreVisibility(result: PoseLandmarkerResult): number | null {
  const lm = result.landmarks?.[0];
  if (!lm || lm.length === 0) return null;
  let sum = 0;
  for (const idx of CORE_LANDMARKS) sum += lm[idx]?.visibility ?? 0;
  return sum / CORE_LANDMARKS.length;
}

export function SpikePosePage() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const landmarkerRef = useRef<PoseLandmarker | null>(null);
  const drawingRef = useRef<DrawingUtils | null>(null);
  const rafRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const lastVideoTimeRef = useRef(-1);
  const delegateRef = useRef<"GPU" | "CPU" | null>(null);
  const [inferences, setInferences] = useState(0);
  const [framesWithPose, setFramesWithPose] = useState(0);

  const [mode, setMode] = useState<SourceMode>("none");
  const [tracking, setTracking] = useState<TrackingState>("idle");
  const [status, setStatus] = useState("Carregando modelo… (assets fixados e versionados)");
  const [sourceLabel, setSourceLabel] = useState<string>("");
  const [visibility, setVisibility] = useState<number | null>(null);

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
          delegateRef.current = "GPU";
        } catch {
          // Sem WebGL utilizável (ex.: navegador headless): segue em CPU.
          landmarker = await create("CPU");
          delegateRef.current = "CPU";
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
    setMode("none");
    setTracking("idle");
    setSourceLabel("");
    setVisibility(null);
    setStatus("Parado. Câmera liberada (se estava em uso).");
  }, [release]);

  useEffect(() => release, [release]);

  const runLoop = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const landmarker = landmarkerRef.current;
    const drawing = drawingRef.current;
    if (!video || !canvas || !landmarker || !drawing) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const step = () => {
      if (video.readyState >= 2 && video.currentTime !== lastVideoTimeRef.current) {
        lastVideoTimeRef.current = video.currentTime;
        // Canvas do tamanho intrínseco do vídeo; landmarks já vêm normalizados.
        if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
        }
        const result = landmarker.detectForVideo(video, performance.now());
        setInferences((n) => n + 1);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const lm = result.landmarks?.[0];
        if (lm && lm.length > 0) {
          setFramesWithPose((n) => n + 1);
          drawing.drawConnectors(lm, PoseLandmarker.POSE_CONNECTIONS, {
            color: "#4cc9f0",
            lineWidth: 3,
          });
          drawing.drawLandmarks(lm, { color: "#f72585", lineWidth: 1, radius: 4 });
          const vis = meanCoreVisibility(result);
          setVisibility(vis);
          setTracking(
            vis !== null && vis < DEGRADED_VISIBILITY_THRESHOLD ? "degraded" : "tracking",
          );
        } else {
          setVisibility(null);
          setTracking("no-person");
        }
      }
      rafRef.current = requestAnimationFrame(step);
    };
    stopRaf();
    rafRef.current = requestAnimationFrame(step);
  }, []);

  const startReplay = useCallback(
    (file: File) => {
      teardown();
      const video = videoRef.current;
      if (!video) return;
      const url = URL.createObjectURL(file);
      objectUrlRef.current = url;
      video.srcObject = null;
      video.src = url;
      video.loop = true;
      setMode("replay");
      setSourceLabel(`REPLAY · arquivo local: ${file.name}`);
      setStatus("Reproduzindo replay local. Nenhum frame é enviado a servidor algum.");
      video
        .play()
        .then(() => runLoop())
        .catch((e) => setStatus(`Não foi possível reproduzir: ${String(e)}`));
    },
    [teardown, runLoop],
  );

  const startWebcam = useCallback(async () => {
    teardown();
    const video = videoRef.current;
    if (!video) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480 },
        audio: false, // áudio nunca é solicitado (ADR-0003)
      });
      streamRef.current = stream;
      video.src = "";
      video.srcObject = stream;
      setMode("webcam");
      setSourceLabel("LIVE · webcam (permissão concedida explicitamente)");
      setStatus("Webcam ativa. Pare para liberar a câmera.");
      await video.play();
      runLoop();
    } catch (err) {
      // Permissão negada ou câmera ausente: motivo compreensível + replay segue disponível (RF04).
      setMode("none");
      setStatus(
        `Câmera indisponível/permissão negada: ${String(err)}. Você ainda pode usar um vídeo local.`,
      );
    }
  }, [teardown, runLoop]);

  const trackingLabel: Record<TrackingState, string> = {
    idle: "—",
    "no-person": "SEM PESSOA detectada (ausência de sinal ≠ pessoa segura)",
    tracking: "TRACKING adequado",
    degraded: "DEGRADADO — visibilidade dos landmarks abaixo do limiar (RF05)",
  };

  return (
    <main style={{ fontFamily: "system-ui", maxWidth: 900, margin: "0 auto", padding: 16 }}>
      <h1>FallGuard — Spike: Pose Landmarker local</h1>
      <p>
        <strong>MODO TESTE.</strong> Protótipo experimental; sem validação clínica; nenhum
        incidente/alerta real. Vídeo processado apenas no navegador — zero upload de frames
        (verifique no DevTools &gt; aba Network).
      </p>
      <p style={{ fontSize: 12, opacity: 0.75 }}>
        MediaPipe tasks-vision {WASM_VERSION} · modelo {POSE_MODEL_VERSION} (URLs fixadas em
        src/spike/config.ts)
      </p>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "12px 0" }}>
        <label
          style={{
            border: "1px solid #555",
            padding: "8px 12px",
            borderRadius: 6,
            cursor: "pointer",
          }}
        >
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
        <button onClick={startWebcam}>Habilitar webcam</button>
        <button onClick={teardown}>Parar / liberar câmera</button>
      </div>

      <div style={{ position: "relative", background: "#111", minHeight: 120 }}>
        <video
          ref={videoRef}
          playsInline
          muted
          style={{ width: "100%", display: "block" }}
        />
        <canvas
          ref={canvasRef}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
        />
      </div>

      <dl style={{ fontSize: 14 }}>
        <dt>
          <strong>Modo:</strong>{" "}
          {mode === "none" ? "—" : mode === "replay" ? "REPLAY" : "LIVE (webcam)"} ·{" "}
          <strong>Fonte:</strong> {sourceLabel || "nenhuma"}
        </dt>
        <dt>
          <strong>Estado do tracking:</strong> {trackingLabel[tracking]}
        </dt>
        <dt>
          <strong>Visibilidade média (tronco):</strong>{" "}
          {visibility === null ? "—" : visibility.toFixed(2)}
        </dt>
        <dt data-testid="inference-stats">
          <strong>Inferências:</strong> {inferences} · <strong>frames com pose:</strong>{" "}
          {framesWithPose} · <strong>delegate:</strong> {delegateRef.current ?? "—"}
        </dt>
        <dt data-testid="status">
          <strong>Status:</strong> {status}
        </dt>
      </dl>
    </main>
  );
}
