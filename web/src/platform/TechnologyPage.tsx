/**
 * rc31: /technology — segunda camada de leitura para avaliadores, organizada por perguntas.
 * Visual da plataforma v1.2 (PlatformHeader/PlatformFooter). PT/EN. Sem citar LLM/IA.
 */
import { useEffect, useState } from "react";
import { listIncidents, loadSession, type DemoSession, type Incident } from "../api";
import { useI18n } from "../i18n/useI18n";
import { PlatformFooter } from "./PlatformFooter";
import { PlatformHeader } from "./PlatformHeader";
import "./platform.css";

const REPO = "https://github.com/Ralado51/fallguard";

export function TechnologyPage() {
  const { t } = useI18n();
  const [session] = useState<DemoSession | null>(() => loadSession());
  const [incidents, setIncidents] = useState<Incident[] | null>(null);

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    listIncidents(session)
      .then((list) => {
        if (!cancelled) setIncidents(list);
      })
      .catch(() => {
        if (!cancelled) setIncidents([]);
      });
    return () => {
      cancelled = true;
    };
  }, [session]);

  const sampleIncident = incidents?.[0]?.incident_id ?? null;
  const Q = ({ id, q, a, how }: { id: string; q: string; a: string; how: string }) => (
    <section id={id} className="flex flex-col gap-2 rounded-2xl border border-rule bg-white p-5" data-testid={`tech-${id}`}>
      <h2 className="text-[20px] leading-[26px] font-semibold text-ink">{q}</h2>
      <p className="text-[16px] leading-6 text-ink">{a}</p>
      <div className="rounded-xl bg-paper px-4 py-3">
        <h3 className="text-[13px] font-semibold tracking-[0.04em] text-ink-muted uppercase">{t("tech.how")}</h3>
        <p className="mt-1 text-[15px] leading-[22px] text-ink-muted">{how}</p>
      </div>
      <p className="text-[13px] leading-[18px] text-ink-muted" data-testid={`tech-${id}-status`}>{t("tech.status.implemented")}</p>
    </section>
  );

  return (
    <div className="fg-app min-h-screen bg-paper text-ink">
      <a className="skip-link" href="#conteudo">{t("skip")}</a>
      <PlatformHeader session={session} v2Coverage={null} />
      <main id="conteudo" tabIndex={-1} className="mx-auto flex max-w-[1180px] flex-col gap-6 px-4 pt-6 pb-14 md:px-8 md:pt-8" data-testid="technology-page">
        <div className="flex flex-col gap-1.5">
          <h1 style={{ fontSize: "clamp(28px, 3vw, 32px)", lineHeight: 1.15, fontWeight: 600, letterSpacing: "-0.025em" }}>{t("tech.title")}</h1>
          <p className="fg-muted">{t("tech.subtitle")}</p>
        </div>

        <div className="flex flex-col gap-4">
          <Q id="bateria" q={t("tech.q1.q")} a={t("tech.q1.a")} how={t("tech.q1.how")} />
          <Q id="internet" q={t("tech.q2.q")} a={t("tech.q2.a")} how={t("tech.q2.how")} />
          <Q id="dois-sensores" q={t("tech.q3.q")} a={t("tech.q3.a")} how={t("tech.q3.how")} />
          <Q id="sem-resposta" q={t("tech.q4.q")} a={t("tech.q4.a")} how={t("tech.q4.how")} />
          <Q id="camera" q={t("tech.q5.q")} a={t("tech.q5.a")} how={t("tech.q5.how")} />
        </div>

        <section id="decisao" className="flex flex-col gap-2 rounded-2xl border border-rule bg-white p-5" data-testid="tech-decisao" style={{ scrollMarginTop: 96 }}>
          <h2 className="text-[22px] leading-7 font-semibold text-ink">{t("tech.decision.title")}</h2>
          <p className="text-[15px] leading-[22px] text-ink-muted">{t("tech.decision.sub")}</p>
          <ol className="mt-2 flex flex-col gap-2">
            {[1, 2, 3, 4, 5].map((n) => (
              <li key={n} className="rounded-xl bg-paper px-4 py-2.5 text-[15px] leading-[22px] text-ink" data-testid={`tech-decision-step-${n}`}>
                {t(`tech.decision.step${n}`)}
              </li>
            ))}
          </ol>
          {sampleIncident ? (
            <p className="mt-2 text-[15px]">
              <a className="underline underline-offset-4" href={`/incidents/${encodeURIComponent(sampleIncident)}`} data-testid="tech-decision-link">
                {t("tech.decision.link")}
              </a>
            </p>
          ) : (
            <p className="mt-2 text-[15px]">
              <a className="underline underline-offset-4" href="/care" data-testid="tech-decision-link">
                {t("tech.decision.link_care")}
              </a>
            </p>
          )}
        </section>

        <section className="flex flex-col gap-2 rounded-2xl border border-rule bg-white p-5" data-testid="tech-hardware">
          <h2 className="text-[20px] leading-[26px] font-semibold text-ink">{t("tech.hardware.title")}</h2>
          <p className="mt-1 text-[15px] leading-[22px] text-ink-muted">{t("tech.hardware.text")}</p>
        </section>

        <section className="flex flex-col gap-2 rounded-2xl border border-rule bg-white p-5" data-testid="tech-experimental">
          <h2 className="text-[20px] leading-[26px] font-semibold text-ink">{t("tech.experimental.title")}</h2>
          <ul className="mt-1 flex list-disc flex-col gap-1 pl-5 text-[15px] leading-[22px] text-ink">
            <li>{t("tech.experimental.android")}</li>
            <li>{t("tech.experimental.geo")}</li>
          </ul>
          <p className="text-[13px] leading-[18px] text-ink-muted">{t("tech.experimental.note")}</p>
          <p className="text-[13px] leading-[18px] text-ink-muted" data-testid="tech-experimental-status">{t("tech.status.experimental")}</p>
        </section>

        <section className="flex flex-col gap-2 rounded-2xl border border-rule bg-white p-5" data-testid="tech-verify">
          <h2 className="text-[20px] leading-[26px] font-semibold text-ink">{t("tech.verify.title")}</h2>
          <p className="mt-1 text-[15px] leading-[22px] text-ink-muted">{t("tech.verify.text")}</p>
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-[15px]">
            <a className="underline underline-offset-4" href="/benchmark" data-testid="tech-verify-benchmark">{t("tech.verify.benchmark")}</a>
            {" · "}
            <a className="underline underline-offset-4" href={`${REPO}/tree/main/contracts`} target="_blank" rel="noopener noreferrer">{t("tech.verify.contracts")}</a>
            {" · "}
            <a className="underline underline-offset-4" href={`${REPO}/tree/main/docs/adr`} target="_blank" rel="noopener noreferrer">{t("tech.verify.adr")}</a>
          </p>
        </section>

        <section className="flex flex-col gap-2 rounded-2xl border border-rule bg-white p-5" data-testid="tech-build">
          <h2 className="text-[20px] leading-[26px] font-semibold text-ink">{t("tech.build.title")}</h2>
          <p className="mt-1 text-[15px] leading-[22px] text-ink-muted">{t("tech.build.text")}</p>
        </section>

        <PlatformFooter />
      </main>
    </div>
  );
}
