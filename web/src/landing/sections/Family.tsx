import { motion, useReducedMotion } from "motion/react";
import { useI18n } from "../../i18n/useI18n";

export function Family({ onEnter, busy }: { onEnter: () => void; busy: boolean }) {
  const { t } = useI18n();
  const reduce = useReducedMotion();
  const chips = ["landing.care.chip1", "landing.care.chip2", "landing.care.chip3"];
  return (
    <section id="familia" className="bg-ink px-4 py-24 md:px-10 lg:px-16 lg:py-[120px]">
      <div className="mx-auto flex max-w-[1312px] flex-col items-center gap-16 lg:flex-row lg:gap-24">
        <motion.div className="flex flex-col gap-5 lg:w-[560px] lg:shrink-0" initial={reduce ? false : { opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-80px" }} transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}>
          <span className="text-[13px] leading-4 font-semibold tracking-[0.08em] text-primary uppercase">{t("landing.care.eyebrow")}</span>
          <h2 className="text-[44px] leading-[46px] font-bold tracking-[-0.04em] text-white md:text-[56px] md:leading-[58px]">
            {t("landing.care.heading")}
          </h2>
          <p className="text-[19px] leading-7 text-[#cfe8e8]">{t("landing.care.sub")}</p>
          <div className="pt-3">
            <button type="button" onClick={onEnter} disabled={busy} data-testid="landing-care-enter" className="rounded-full bg-white px-6 py-3.5 text-[17px] leading-[22px] font-medium text-ink transition-transform duration-200 ease-out hover:-translate-y-0.5 active:scale-[0.98]">
              {t("landing.care.button")}
            </button>
          </div>
          <div className="flex flex-wrap gap-2.5 pt-2">
            {chips.map((c, i) => (
              <motion.span key={c} initial={reduce ? false : { opacity: 0, y: 10 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1], delay: 0.3 + i * 0.08 }} className="flex items-center gap-2 rounded-full bg-[rgba(255,255,255,0.08)] px-3.5 py-2 text-[14px] leading-[18px] font-medium text-white">
                {t(c)}
              </motion.span>
            ))}
          </div>
        </motion.div>
        <div className="flex flex-1 justify-center">
          <motion.div className="relative w-[340px] shrink-0 rounded-[56px] bg-[#1b1b1d] p-[11px] shadow-[0_40px_80px_rgba(0,0,0,0.5),inset_0_0_0_2px_#3a3a3c] md:w-[380px]" initial={reduce ? false : { opacity: 0, y: 60, rotate: 4 }} whileInView={{ opacity: 1, y: 0, rotate: 0 }} viewport={{ once: true, margin: "-120px" }} transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }} data-testid="landing-care-mock">
            <div className="relative flex h-[700px] flex-col gap-4 overflow-hidden rounded-[46px] bg-paper p-6 md:h-[760px]">
              <span className="absolute top-2.5 left-1/2 z-10 h-[30px] w-[110px] -translate-x-1/2 rounded-full bg-black" />
              <p className="mt-8 text-[13px] leading-4 font-semibold text-primary-strong">Painel do cuidador · teste</p>
              <p className="rounded-2xl bg-urgent-soft p-4 text-[17px] leading-6 font-semibold text-urgent">{t("landing.care.state")}</p>
              <p className="text-[15px] leading-5 font-semibold text-ink">{t("landing.care.cycle.title")}</p>
              <ol className="flex flex-col gap-3 text-[15px] leading-5 text-ink-muted">
                <li className="rounded-xl bg-white p-3 shadow-sm">{t("landing.care.cycle.1")}</li>
                <li className="rounded-xl bg-white p-3 shadow-sm">{t("landing.care.cycle.2")}</li>
                <li className="rounded-xl bg-white p-3 shadow-sm">{t("landing.care.cycle.3")}</li>
              </ol>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
