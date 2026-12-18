/** Gráfico simples da magnitude do movimento (últimos segundos), fora do estado React. */
import { useEffect, useRef } from "react";

export interface MagPoint {
  t: number;
  mag: number;
}

export function LiveChart({ pointsRef }: { pointsRef: { current: MagPoint[] } }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    let raf = 0;
    let last = 0;
    const draw = (ts: number) => {
      raf = requestAnimationFrame(draw);
      if (ts - last < 100) return; // ~10 fps: não pesa na captura
      last = ts;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const w = canvas.width;
      const h = canvas.height;
      ctx.fillStyle = "#0c2c44";
      ctx.fillRect(0, 0, w, h);
      const pts = pointsRef.current;
      if (pts.length < 2) return;
      const tEnd = pts[pts.length - 1].t;
      const tStart = tEnd - 8000;
      ctx.strokeStyle = "#5ed2be";
      ctx.lineWidth = 2;
      ctx.beginPath();
      let first = true;
      for (const p of pts) {
        if (p.t < tStart) continue;
        const x = ((p.t - tStart) / 8000) * w;
        const y = h - Math.min(1, Math.max(0, p.mag / 4)) * (h - 8) - 4;
        if (first) {
          ctx.moveTo(x, y);
          first = false;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [pointsRef]);
  return (
    <canvas
      ref={canvasRef}
      width={600}
      height={120}
      data-testid="capture-live-chart"
      aria-label="Gráfico simples da magnitude do movimento"
      style={{ width: "100%", height: 120, background: "#0c2c44", borderRadius: 8 }}
    />
  );
}
