import { useRef } from "react";
import { motion, useInView, useReducedMotion } from "motion/react";
import { useI18n } from "../../i18n/useI18n";
import { InputModeBadge } from "../../ui/InputModeBadge";
import { LANDING_CASES } from "../content";
import { CycleCard, NotificationCard, SimpleNote } from "./cards";
import { LandingImage } from "../LandingImage";
import type { LandingSlot } from "../images";

const SLOTS: LandingSlot[] = ["case1", "case2", "case3", "case4", "case5"];
const DOTS = ["var(--color-urgent)", "var(--color-primary-strong)", "var(--color-pending)", "var(--color-resolved)", "var(--color-primary-strong)"];

function CaseCard({ index }: { index: number }) {
  const { t } = useI18n();
  const reduce = useReducedMotion();
  const ref = useRef<HTMLElement>(null);
  const inView = useInView(ref, { once: true, margin: "-120px" });
  const c = LANDING_CASES[index]!;
  const col = index % 3;
  return (
    <motion.article
      ref={ref}
      data-testid={`landing-case-${index + 1}`}
      className="group flex flex-col gap-[18px]"
      initial={reduce ? false : { opacity: 0, y: 60 }}
      animate={inView ? { opacity: 1, y: 0 } : undefined}
      transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1], delay: col * 0.12 }}
    >
      <div className="relative h-[460px] overflow-hidden rounded-3xl bg-primary-soft md:h-[540px]">
        <LandingImage slot={SLOTS[index]!} className="transition-transform duration-[900ms] ease-out group-hover:scale-[1.05]" />
        {index === 2 && (
          <span
            data-testid="case3-watch-test"
            className="absolute top-4 left-4 rounded-full bg-white/95 px-3 py-1 text-[13px] leading-4 font-semibold text-primary-strong shadow-[0_8px_20px_rgba(5,43,46,0.18)]"
          >
            {t("landing.cases.3.badge")}
          </span>
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-[rgba(0,0,0,0.25)] to-transparent" />
        <motion.div className="absolute inset-x-4 bottom-4" initial={reduce ? false : { opacity: 0, y: 40, scale: 0.94 }} animate={inView ? { opacity: 1, y: 0, scale: 1 } : undefined} transition={{ type: "spring", stiffness: 160, damping: 18, delay: 0.55 + col * 0.12 }}>
          <div className="transition-transform duration-300 ease-out group-hover:-translate-y-1.5">
            {index === 0 && <NotificationCard sender="FallGuard" time="agora">Possível impacto detectado no celular. Alerta de teste no painel.</NotificationCard>}
            {index === 1 && <SimpleNote label="Câmera" title="Só pontos do corpo" body="Nenhum frame sai do aparelho." dot={DOTS[1]!} />}
            {index === 2 && <NotificationCard sender="FallGuard" time="agora">Sensor de movimento sem sinal. O painel mostra a lacuna.</NotificationCard>}
            {index === 3 && <CycleCard text="Pedido de ajuda manual (teste)" />}
            {index === 4 && <SimpleNote label="Placa" title="FallGuard Edge" body="ESP32-C3 + GY-521 · heartbeat v2 · cobertura experimental" dot={DOTS[4]!} />}
          </div>
        </motion.div>
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="flex flex-wrap items-center gap-2">
          <span className="size-2 rounded-full" style={{ background: DOTS[index] }} />
          <span className="text-[13px] leading-4 font-semibold text-ink">{t(c.title)}</span>
          {c.modes.map((m) => <InputModeBadge key={m} mode={m} />)}
        </span>
        <h3 className="text-[24px] leading-[30px] font-semibold tracking-[-0.02em] text-ink">{t(c.title)}</h3>
        <p className="text-[17px] leading-6 text-ink-muted">{t(c.text)}</p>
      </div>
    </motion.article>
  );
}

export function UseCases() {
  const { t } = useI18n();
  const reduce = useReducedMotion();
  return (
    <section id="casos" className="bg-paper px-4 py-24 md:px-10 lg:px-16 lg:py-[120px]">
      <div className="mx-auto flex max-w-[1312px] flex-col items-center gap-14">
        <motion.div className="flex flex-col items-center gap-4 text-center" initial={reduce ? false : { opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-80px" }} transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}>
          <span className="text-[13px] leading-4 font-semibold tracking-[0.1em] text-primary-strong uppercase">{t("landing.cases.eyebrow")}</span>
          <h2 className="text-[48px] leading-[50px] font-bold tracking-[-0.04em] text-ink md:text-[72px] md:leading-[72px]">
            {t("landing.cases.heading")}
          </h2>
          <p className="max-w-[640px] text-[19px] leading-7 text-ink-muted">{t("landing.cases.sub")}</p>
        </motion.div>
        <div className="grid w-full grid-cols-1 gap-x-8 gap-y-14 md:grid-cols-2 xl:grid-cols-3">
          {LANDING_CASES.map((_c, i) => <CaseCard key={i} index={i} />)}
        </div>
      </div>
    </section>
  );
}
