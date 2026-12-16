/**
 * /benchmark — resultados reproduzíveis do benchmark (RF26, PRD §10).
 * Todos os cenários são SINTÉTICOS e autorais: os números medem coerência das regras,
 * não desempenho clínico nem validação em humanos.
 */
import { useEffect, useState } from "react";
import { getBenchmark, type BenchmarkReport } from "../api";

const pct = (v: number | null) => (v === null ? "—" : v.toFixed(4));

export function BenchmarkPage() {
  const [report, setReport] = useState<BenchmarkReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getBenchmark()
      .then(setReport)
      .catch((e) => setError(String((e as Error).message || e)));
  }, []);

  return (
    <main style={{ fontFamily: "system-ui", maxWidth: 900, margin: "0 auto", padding: 16, textAlign: "left" }}>
      <div role="status" style={{ background: "#fff3cd", color: "#5c4400", padding: "8px 12px", borderRadius: 6, fontWeight: 600 }}>
        MODO TESTE · dados SINTÉTICOS · sem validação clínica
      </div>
      <h1>Benchmark (cenários sintéticos)</h1>
      <p>
        <a href="/demo">/demo</a> · <a href="/care">/care</a>
      </p>
      {error && (
        <p data-testid="benchmark-error" role="alert" style={{ color: "#a00000" }}>
          Benchmark indisponível: {error}
        </p>
      )}
      {!report ? (
        !error && <p>Carregando…</p>
      ) : (
        <>
          <p data-testid="benchmark-label" role="alert" style={{ background: "#fdecea", color: "#611a15", padding: 8, borderRadius: 6 }}>
            <strong>Entrada: {report.dataset.label}</strong> — {report.dataset.note}. Fixture{" "}
            <code>{report.dataset.name}</code> (SHA-256 <code>{report.dataset.sha256.slice(0, 12)}…</code>).{" "}
            {report.splits.note}.
          </p>
          <p style={{ fontSize: 13 }}>
            Denominadores: {report.denominators.FALL} FALL · {report.denominators.ADL} ADL · total{" "}
            {report.denominators.total}. Reproduzir: <code>{report.reproduce.command}</code> · commit{" "}
            <code>{report.reproduce.commit}</code> · seed <code>{String((report.config as { seed?: unknown }).seed ?? "—")}</code>.
          </p>

          <table data-testid="benchmark-table" style={{ borderCollapse: "collapse", fontSize: 14 }}>
            <thead>
              <tr>
                <th style={{ textAlign: "left", padding: 6 }}>Detector</th>
                <th style={{ padding: 6 }}>TP</th>
                <th style={{ padding: 6 }}>FP</th>
                <th style={{ padding: 6 }}>FN</th>
                <th style={{ padding: 6 }}>TN</th>
                <th style={{ padding: 6 }}>Precisão</th>
                <th style={{ padding: 6 }}>Recall</th>
                <th style={{ padding: 6 }}>F1</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(report.detectors).map(([name, d]) => (
                <tr key={name}>
                  <td style={{ padding: 6, fontWeight: 600 }}>{name}</td>
                  <td style={{ padding: 6, textAlign: "right" }}>{d.tp}</td>
                  <td style={{ padding: 6, textAlign: "right" }}>{d.fp}</td>
                  <td style={{ padding: 6, textAlign: "right" }}>{d.fn}</td>
                  <td style={{ padding: 6, textAlign: "right" }}>{d.tn}</td>
                  <td style={{ padding: 6, textAlign: "right" }}>{pct(d.precision)}</td>
                  <td style={{ padding: 6, textAlign: "right" }}>{pct(d.recall)}</td>
                  <td style={{ padding: 6, textAlign: "right" }}>{pct(d.f1)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <p style={{ fontSize: 13 }}>
            Fusão: {report.fusion.fused_pairs} par(es) fundido(s) · {report.fusion.divergence_retained} divergência(s)
            retida(s) sem cancelar incidente. Latência: {report.latency.note}.
          </p>

          <h2 style={{ fontSize: 16 }}>Erros por cenário</h2>
          <ul data-testid="benchmark-errors" style={{ fontSize: 13 }}>
            {report.errors.map((e, i) => (
              <li key={i}>
                <code>{e.scenario_id}</code> · {e.detector} · <strong>{e.type}</strong> · {e.description}
              </li>
            ))}
          </ul>

          <h2 style={{ fontSize: 16 }}>Limitações</h2>
          <ul style={{ fontSize: 13 }}>
            {report.limitations.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
