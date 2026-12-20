import { useId, useState } from "react";
import { motion } from "motion/react";
import { useI18n } from "../../i18n/useI18n";
import { LANDING_FAQ } from "../content";

function Item({ q, a, refs, tech }: { q: string; a: string; refs?: boolean; tech?: boolean }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const panel = useId();
  return (
    <div className="border-b border-rule" data-testid={refs ? "landing-faq-why" : undefined}>
      <h3>
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={panel} className="flex w-full items-center justify-between gap-6 py-[22px] text-left">
          <span className="text-[19px] leading-[26px] font-medium text-ink">{t(q)}</span>
          <motion.span animate={{ rotate: open ? 45 : 0 }} transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }} className="text-[26px] leading-6 text-[#45595e]" aria-hidden>+</motion.span>
        </button>
      </h3>
      <div id={panel} className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`} inert={!open}>
        <div className="overflow-hidden">
          <p className="pb-4 text-[17px] leading-[26px] text-ink-muted">{t(a)}</p>
          {tech && (
            <div className="flex flex-col gap-2 pb-4" data-testid="landing-agents-diagram">
              <strong className="text-[15px] leading-[22px] text-ink">{t("landing.faq.10.agents_title")}</strong>
              <p className="flex flex-wrap items-center gap-1.5 text-[14px] leading-5 font-semibold text-primary-strong" data-testid="landing-agents-flow">
                {(["coverage", "evidence", "fusion", "alert", "notice"] as const).map((k, i) => (
                  <span key={k} className="inline-flex items-center gap-1.5">
                    {i > 0 && <span aria-hidden="true" className="text-ink-muted">→</span>}
                    <span>{t(`landing.faq.10.agent_name.${k}`)}</span>
                  </span>
                ))}
              </p>
              <ul className="flex flex-col gap-1 text-[14px] leading-5 text-ink-muted">
                {(["coverage", "evidence", "fusion", "alert", "notice"] as const).map((k) => (
                  <li key={k} data-testid={`landing-agent-${k}`}>{t(`landing.faq.10.agent.${k}`)}</li>
                ))}
              </ul>
            </div>
          )}
          {tech && (
            <p className="flex flex-col items-start gap-1.5 pb-4 text-[15px] leading-[22px]">
              <a className="text-primary-strong underline underline-offset-4" href="/benchmark" data-testid="landing-faq-tech-benchmark">
                {t("landing.faq.10.link")}
              </a>
              <a className="text-primary-strong underline underline-offset-4" href="/monitor" data-testid="landing-faq-tech-monitor">
                {t("landing.faq.10.monitor")}
              </a>
            </p>
          )}
          {refs && (
            <ul className="mb-6 flex flex-col gap-1 text-[15px] leading-6" data-testid="landing-faq-refs">
              <li><a className="text-primary-strong underline underline-offset-4" href="https://doi.org/10.1136/bmj.a2227" target="_blank" rel="noopener noreferrer">{t("landing.faq.9.ref1")}</a></li>
              <li><a className="text-primary-strong underline underline-offset-4" href="https://doi.org/10.1017/S0144686X12000803" target="_blank" rel="noopener noreferrer">{t("landing.faq.9.ref2")}</a></li>
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

export function Faq() {
  const { t } = useI18n();
  const half = Math.ceil(LANDING_FAQ.length / 2);
  return (
    <section id="duvidas" className="bg-white px-4 py-24 md:px-10 lg:px-16 lg:py-[120px]">
      <div className="mx-auto flex max-w-[1312px] flex-col items-center gap-12" data-testid="landing-faq">
        <span className="text-[13px] leading-4 font-semibold tracking-[0.1em] text-primary-strong uppercase">{t("landing.faq.eyebrow")}</span>
        <h2 className="text-center text-[44px] leading-[46px] font-bold tracking-[-0.04em] text-ink md:text-[56px] md:leading-[58px]">
          {t("landing.faq.heading")}
        </h2>
        <div className="grid w-full grid-cols-1 gap-x-6 md:grid-cols-2">
          <div>{LANDING_FAQ.slice(0, half).map((x) => <Item key={x.q} {...x} refs={x.q === "landing.faq.9.q"} tech={x.q === "landing.faq.10.q"} />)}</div>
          <div>{LANDING_FAQ.slice(half).map((x) => <Item key={x.q} {...x} refs={x.q === "landing.faq.9.q"} tech={x.q === "landing.faq.10.q"} />)}</div>
        </div>
      </div>
    </section>
  );
}
