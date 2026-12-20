/**
 * /benchmark — resultados reproduzíveis do benchmark (RF26, PRD §10), no visual da plataforma v1.2.
 * Todos os cenários são SINTÉTICOS e autorais: os números medem coerência das regras,
 * não desempenho clínico nem validação em humanos.
 */
import { useEffect, useState } from "react";
import { getBenchmark, loadSession, type BenchmarkReport, type DemoSession } from "../api";
import { PlatformFooter } from "../platform/PlatformFooter";
import { PlatformHeader } from "../platform/PlatformHeader";
import { InputModeBadge } from "../ui/InputModeBadge";
import { useI18n } from "../i18n/useI18n";
import "../platform/platform.css";

const pct = (v: number | null, lang: string) => (v === null ? "—" : lang === "en" ? v.toFixed(4) : v.toFixed(4).replace(".", ","));

export function BenchmarkPage() {
  const { t, lang } = useI18n();
  const [session] = useState<DemoSession | null>(() => loadSession());
  const [report, setReport] = useState<BenchmarkReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getBenchmark()
      .then(setReport)
      .catch((e) => setError(String((e as Error).message || e)));
  }, []);

  const commit = report?.reproduce.commit?.trim();
  const commitLabel = !commit || commit === "unknown" ? t("benchmark.commit.unknown") : commit;

  return (
    <div className="fg-app min-h-screen bg-paper text-ink">
      <a className="skip-link" href="#conteudo">{t("skip")}</a>
      <PlatformHeader session={session} v2Coverage={null} />
      <main id="conteudo" tabIndex={-1} className="mx-auto flex max-w-[1280px] flex-col gap-5 px-4 pt-6 pb-14 md:px-8 md:pt-8" data-testid="benchmark-page">
        <div className="flex flex-col gap-1.5">
          <h1 style={{ fontSize: "clamp(28px, 3vw, 32px)", lineHeight: 1.15, fontWeight: 600, letterSpacing: "-0.025em" }}>
            {t("benchmark.title")}
          </h1>
          <p role="status" data-testid="benchmark-synthetic-banner" className="w-fit rounded-full bg-pending-soft px-3 py-1 text-[13px] leading-[18px] font-semibold text-pending">
            {t("benchmark.synthetic_banner")}
          </p>
        </div>

        <p data-testid="benchmark-intro" className="flex flex-wrap items-center gap-2 rounded-2xl border border-rule bg-white px-5 py-4 text-[16px] leading-6 text-ink">
          <InputModeBadge mode="SYNTHETIC" />
          <span>{t("benchmark.intro")}</span>
        </p>

        {error && (
          <p data-testid="benchmark-error" role="alert" className="rounded-2xl border border-rule bg-urgent-soft px-5 py-4 text-[15px] font-semibold text-urgent">
            ⚠ {t("benchmark.unavailable", { error })}
          </p>
        )}

        {!report ? (
          !error && <p className="text-[15px] text-ink-muted">{t("benchmark.loading")}</p>
        ) : (
          <>
            <p data-testid="benchmark-label" role="note" className="rounded-2xl border border-rule bg-white px-5 py-4 text-[15px] leading-6 text-ink">
              <strong>
                {t("benchmark.entry")} <InputModeBadge mode="SYNTHETIC" /> {report.dataset.label}
              </strong>{" "}
              — {report.dataset.note}. {t("benchmark.fixture")} <code>{report.dataset.name}</code> (SHA-256{" "}
              <code>{report.dataset.sha256.slice(0, 12)}…</code>). {report.splits.note}.
            </p>

            <p data-testid="benchmark-denominators" className="text-[15px] leading-6 text-ink">
              {t("benchmark.denominators", { fall: report.denominators.FALL, adl: report.denominators.ADL })}{" "}
              {t("benchmark.table.explain")}
            </p>

            <p className="text-[13px] leading-5 text-ink-muted" data-testid="benchmark-reproduce">
              {t("benchmark.denominators_line", { fall: report.denominators.FALL, adl: report.denominators.ADL, total: report.denominators.total })}{" "}
              {t("benchmark.reproduce")} <code>{report.reproduce.command}</code> · {t("benchmark.commit")}{" "}
              <code data-testid="benchmark-commit">{commitLabel}</code> · {t("benchmark.seed")}{" "}
              <code>{String((report.config as { seed?: unknown }).seed ?? "—")}</code>.
            </p>

            <div className="overflow-x-auto rounded-2xl border border-rule bg-white">
              <table data-testid="benchmark-table" className="w-full min-w-[720px] border-collapse text-left text-[14px] leading-5">
                <thead>
                  <tr className="border-b border-rule bg-paper text-[13px] font-semibold text-ink-muted">
                    <th className="px-4 py-3">{t("benchmark.col.detector")}</th>
                    <th className="px-4 py-3 text-right">{t("benchmark.col.tp")}</th>
                    <th className="px-4 py-3 text-right">{t("benchmark.col.fp")}</th>
                    <th className="px-4 py-3 text-right">{t("benchmark.col.fn")}</th>
                    <th className="px-4 py-3 text-right">{t("benchmark.col.tn")}</th>
                    <th className="px-4 py-3 text-right">{t("benchmark.col.precision")}</th>
                    <th className="px-4 py-3 text-right">{t("benchmark.col.recall")}</th>
                    <th className="px-4 py-3 text-right">{t("benchmark.col.f1")}</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(report.detectors).map(([name, d]) => (
                    <tr key={name} className="border-b border-rule last:border-b-0">
                      <td className="px-4 py-3 font-semibold text-ink">{name}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{d.tp}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{d.fp}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{d.fn}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{d.tn}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{pct(d.precision, lang)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{pct(d.recall, lang)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{pct(d.f1, lang)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p className="text-[13px] leading-5 text-ink-muted" data-testid="benchmark-fusion">
              {t("benchmark.fusion", { fused: report.fusion.fused_pairs, div: report.fusion.divergence_retained, latency: report.latency.note })}
            </p>

            <section className="flex flex-col gap-2 rounded-2xl border border-rule bg-white p-5" data-testid="benchmark-errors-section">
              <h2 className="text-[16px] leading-[22px] font-semibold text-ink">{t("benchmark.errors_title")}</h2>
              <ul data-testid="benchmark-errors" className="flex flex-col gap-2">
                {report.errors.map((e, i) => (
                  <li key={i} className="rounded-xl bg-paper px-3 py-2 text-[14px] leading-5 text-ink">
                    <span aria-hidden="true">⚠ </span>
                    <code>{e.scenario_id}</code> · {e.detector} · <strong>{e.type}</strong> · {e.description}
                  </li>
                ))}
              </ul>
            </section>

            <section className="flex flex-col gap-2 rounded-2xl border border-rule bg-white p-5" data-testid="benchmark-limitations">
              <h2 className="text-[16px] leading-[22px] font-semibold text-ink">{t("benchmark.limitations_title")}</h2>
              <ul className="flex list-disc flex-col gap-1 pl-5 text-[13px] leading-5 text-ink-muted">
                {report.limitations.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
            </section>
          </>
        )}
        <PlatformFooter />
      </main>
    </div>
  );
}
