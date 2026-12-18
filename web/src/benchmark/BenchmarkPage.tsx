/**
 * /benchmark — resultados reproduzíveis do benchmark (RF26, PRD §10).
 * Todos os cenários são SINTÉTICOS e autorais: os números medem coerência das regras,
 * não desempenho clínico nem validação em humanos.
 */
import { useEffect, useState } from "react";
import { getBenchmark, type BenchmarkReport } from "../api";
import { SiteFooter } from "../ui/SiteFooter";
import { SiteHeader } from "../ui/SiteHeader";
import { InputModeBadge } from "../ui/InputModeBadge";
import { useI18n } from "../i18n/useI18n";

const pct = (v: number | null) => (v === null ? "—" : v.toFixed(4));

export function BenchmarkPage() {
  const { t } = useI18n();
  const [report, setReport] = useState<BenchmarkReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getBenchmark()
      .then(setReport)
      .catch((e) => setError(String((e as Error).message || e)));
  }, []);

  return (
    <>
      <a className="skip-link" href="#conteudo">Pular para o conteúdo</a>
      <SiteHeader />
      <main id="conteudo" tabIndex={-1} className="fg-page">
        <div role="status" className="fg-banner">
          MODO TESTE · dados SINTÉTICOS · sem validação clínica
        </div>
        <h1>Benchmark (cenários sintéticos)</h1>
        <p className="fg-state-hero neutral" data-testid="benchmark-intro" style={{ fontSize: 17 }}>
          <span aria-hidden="true">▣</span>
          <span>{t("benchmark.intro")}</span>
        </p>
        {error && (
          <p data-testid="benchmark-error" role="alert" className="fg-alert">
            <span aria-hidden="true">⚠</span> Benchmark indisponível: {error}
          </p>
        )}
        {!report ? (
          !error && <p>Carregando…</p>
        ) : (
          <>
            <p data-testid="benchmark-label" role="note" className="fg-section-card">
              <strong>
                Entrada: <InputModeBadge mode="SYNTHETIC" /> {report.dataset.label}
              </strong>{" "}
              — {report.dataset.note}. Fixture <code>{report.dataset.name}</code> (SHA-256{" "}
              <code>{report.dataset.sha256.slice(0, 12)}…</code>). {report.splits.note}.
            </p>
            <p data-testid="benchmark-denominators">
              {t("benchmark.denominators", { fall: report.denominators.FALL, adl: report.denominators.ADL })}{" "}
              {t("benchmark.table.explain")}
            </p>
            <p className="fg-muted" style={{ fontSize: 13 }}>
              Denominadores: {report.denominators.FALL} FALL · {report.denominators.ADL} ADL · total{" "}
              {report.denominators.total}. Reproduzir: <code>{report.reproduce.command}</code> · commit{" "}
              <code>{report.reproduce.commit}</code> · seed{" "}
              <code>{String((report.config as { seed?: unknown }).seed ?? "—")}</code>.
            </p>

            <div className="fg-table-wrap">
              <table data-testid="benchmark-table" className="fg-table">
                <thead>
                  <tr>
                    <th>Detector</th>
                    <th className="fg-num">TP</th>
                    <th className="fg-num">FP</th>
                    <th className="fg-num">FN</th>
                    <th className="fg-num">TN</th>
                    <th className="fg-num">Precisão</th>
                    <th className="fg-num">Recall</th>
                    <th className="fg-num">F1</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(report.detectors).map(([name, d]) => (
                    <tr key={name}>
                      <td style={{ fontWeight: 600 }}>{name}</td>
                      <td className="fg-num">{d.tp}</td>
                      <td className="fg-num">{d.fp}</td>
                      <td className="fg-num">{d.fn}</td>
                      <td className="fg-num">{d.tn}</td>
                      <td className="fg-num">{pct(d.precision)}</td>
                      <td className="fg-num">{pct(d.recall)}</td>
                      <td className="fg-num">{pct(d.f1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p className="fg-muted" style={{ fontSize: 13 }}>
              Fusão: {report.fusion.fused_pairs} par(es) fundido(s) · {report.fusion.divergence_retained} divergência(s)
              retida(s) sem cancelar incidente. Latência: {report.latency.note}.
            </p>

            <section className="fg-section-card" style={{ marginTop: 16 }}>
              <h2 className="fg-card-title">Erros por cenário</h2>
              <ul data-testid="benchmark-errors" className="fg-timeline">
                {report.errors.map((e, i) => (
                  <li key={i} className="fg-timeline-alert">
                    <span aria-hidden="true">⚠ </span>
                    <code>{e.scenario_id}</code> · {e.detector} · <strong>{e.type}</strong> · {e.description}
                  </li>
                ))}
              </ul>
            </section>

            <section className="fg-section-card" style={{ marginTop: 16 }}>
              <h2 className="fg-card-title">Limitações</h2>
              <ul style={{ fontSize: 13, margin: 0, paddingLeft: 20 }}>
                {report.limitations.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
            </section>
          </>
        )}
        <SiteFooter />
      </main>
    </>
  );
}
