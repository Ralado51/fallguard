import { useRef, useState } from "react";
import { AnimatePresence, motion, useMotionValueEvent, useReducedMotion, useScroll, useSpring, useTransform, type MotionValue } from "motion/react";
import { useI18n } from "../../i18n/useI18n";
import { LandingImage } from "../LandingImage";
import type { LandingSlot } from "../images";

const STEPS = [
  { title: "landing.how.1.title", body: "landing.how.1.text", slot: "how1", chip: "landing.how.illu.1", tone: "ok" },
  { title: "landing.how.2.title", body: "landing.how.2.text", slot: "how2", chip: "landing.how.illu.2", tone: "alert" },
  { title: "landing.how.3.title", body: "landing.how.3.text", slot: "how3", chip: "landing.how.illu.3", tone: "ask" },
  { title: "landing.how.4.title", body: "landing.how.4.text", slot: "how4", chip: "landing.how.illu.4", tone: "call" },
] as const satisfies ReadonlyArray<{ slot: LandingSlot; [k: string]: unknown }>;
const N = STEPS.length;
const CHIP_TONE: Record<string, string> = {
  ok: "bg-resolved-soft text-resolved",
  alert: "bg-urgent-soft text-urgent",
  ask: "bg-primary-soft text-primary-strong",
  call: "bg-resolved-soft text-resolved",
};

function useFrameOpacity(p: MotionValue<number>, i: number) {
  const a = i / N;
  const b = (i + 1) / N;
  const f = 0.04;
  const input = i === 0 ? [0, b - f, b + f] : i === N - 1 ? [a - f, a + f, 1] : [a - f, a + f, b - f, b + f];
  const output = i === 0 ? [1, 1, 0] : i === N - 1 ? [0, 1, 1] : [0, 1, 1, 0];
  return useTransform(p, input, output);
}

function Frame({ i, p, slot, active }: { i: number; p: MotionValue<number>; slot: LandingSlot; active: number }) {
  const { t } = useI18n();
  const opacity = useFrameOpacity(p, i);
  const scale = useTransform(opacity, [0, 1], [0.92, 1]);
  return (
    <motion.div className="absolute inset-0 rounded-[40px] overflow-hidden" style={{ opacity, scale }} data-testid={`how-frame-${i + 1}`} aria-hidden={active !== i}>
      <LandingImage slot={slot} className="rounded-[40px]" />
      {slot === "how1" && (
        <span
          data-testid="how1-experimental"
          className="absolute top-4 left-4 rounded-full bg-white/95 px-3 py-1 text-[13px] leading-4 font-semibold text-primary-strong shadow-[0_8px_20px_rgba(5,43,46,0.18)]"
        >
          {t("landing.how.1.badge")}
        </span>
      )}
    </motion.div>
  );
}

export function HowScroll() {
  const { t } = useI18n();
  const reduce = useReducedMotion();
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const p = useSpring(scrollYProgress, { stiffness: 120, damping: 26, mass: 0.4 });
  const [active, setActive] = useState(0);
  useMotionValueEvent(scrollYProgress, "change", (v) => setActive(Math.min(N - 1, Math.max(0, Math.floor(v * N)))));
  const rotateY = useTransform(p, [0, 0.33, 0.66, 1], [-22, 14, -8, 18]);
  const rotateX = useTransform(p, [0, 0.33, 0.66, 1], [10, -4, 6, 14]);
  const rotateZ = useTransform(p, [0, 0.3, 0.45, 1], [0, -6, 2, 0]);
  const lift = useTransform(p, [0, 0.25, 0.32, 1], [0, 0, 18, 0]);
  const halo = useTransform(p, [0, 0.25, 0.35, 0.6, 0.85, 1], ["#e2f1f1", "#e2f1f1", "#d7f0ef", "#e2f1f1", "#e4f3ea", "#e4f3ea"]);
  const bar = useTransform(scrollYProgress, [0, 1], [0, 1]);
  const ringRotate = useTransform(p, [0, 1], [0, 240]);
  return (
    <section ref={ref} id="como-funciona" className="relative bg-white" style={{ height: reduce ? "auto" : `${N * 90 + 40}vh` }}>
      <div className={`${reduce ? "" : "sticky top-0"} flex min-h-screen flex-col justify-center gap-10 overflow-hidden px-4 py-16 md:px-10 lg:px-16`}>
        <div className="mx-auto flex w-full max-w-[1312px] flex-col gap-3">
          <span className="text-[13px] leading-4 font-semibold tracking-[0.1em] text-primary-strong uppercase">{t("landing.how.eyebrow")}</span>
          <h2 className="max-w-[900px] text-[40px] leading-[44px] font-bold tracking-[-0.04em] text-ink md:text-[64px] md:leading-[66px]">
            {t("landing.how.heading")}
          </h2>
        </div>
        <div className="mx-auto flex w-full max-w-[1312px] flex-col items-center gap-10 lg:flex-row lg:gap-20">
          <div className="relative w-full shrink-0" style={{ perspective: 1400, maxWidth: "min(560px, 58vh)" }} data-testid="landing-illustration">
            <motion.div className="absolute inset-[-12%] rounded-full blur-3xl" style={{ background: halo }} aria-hidden />
            <motion.svg viewBox="0 0 100 100" className="pointer-events-none absolute inset-[-6%] text-primary" style={{ rotate: reduce ? 0 : ringRotate }} aria-hidden>
              <circle cx="50" cy="50" r="48" fill="none" stroke="currentColor" strokeOpacity="0.35" strokeWidth="0.3" strokeDasharray="0.8 2.4" />
              <circle cx="98" cy="50" r="1.1" fill="currentColor" />
            </motion.svg>
            <motion.div className="relative aspect-square w-full" style={reduce ? undefined : { rotateY, rotateX, rotateZ, y: lift, transformStyle: "preserve-3d" }}>
              <div className="absolute inset-0 rounded-[40px] bg-white shadow-[0_40px_80px_-20px_rgba(13,92,97,0.28)]" />
              {STEPS.map((s, i) => (
                <Frame key={s.title} i={i} p={reduce ? scrollYProgress : p} slot={s.slot} active={active} />
              ))}
              <div className="absolute inset-0 rounded-[40px] ring-1 ring-[rgba(0,0,0,0.05)]" />
            </motion.div>
            <div className="absolute -bottom-5 left-1/2 -translate-x-1/2">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span
                  key={active}
                  initial={{ opacity: 0, y: 12, scale: 0.9 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -12, scale: 0.9 }}
                  transition={{ type: "spring", stiffness: 260, damping: 22 }}
                  data-testid="how-chip"
                  className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-[14px] leading-5 font-semibold whitespace-nowrap shadow-[0_10px_24px_rgba(29,23,41,0.12)] ${CHIP_TONE[STEPS[active]!.tone]}`}
                >
                  <span className="size-2 rounded-full bg-current" />
                  {t(STEPS[active]!.chip)}
                </motion.span>
              </AnimatePresence>
            </div>
          </div>
          <div className="flex w-full flex-1 gap-7">
            <div className="hidden w-[3px] shrink-0 overflow-hidden rounded-full bg-rule md:block">
              <motion.div className="h-full w-full origin-top rounded-full bg-primary-strong" style={{ scaleY: bar }} />
            </div>
            <ol className="flex flex-1 flex-col gap-8 md:gap-10">
              {STEPS.map((s, i) => {
                const on = i === active;
                return (
                  <motion.li key={s.title} data-testid={`landing-step-${i + 1}`} animate={{ opacity: on ? 1 : 0.32, x: on ? 0 : -6 }} transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }} className={`flex flex-col gap-2 ${on ? "" : "max-md:hidden"}`}>
                    <span className="font-serif text-[28px] leading-7 text-primary-strong italic">0{i + 1}</span>
                    <span className={`font-semibold tracking-[-0.02em] text-ink transition-[font-size] ${on ? "text-[30px] leading-9" : "text-[22px] leading-7"}`}>{t(s.title)}</span>
                    <AnimatePresence initial={false}>
                      {on && (
                        <motion.p initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }} className="max-w-[460px] overflow-hidden text-[17px] leading-[26px] text-ink-muted">
                          {t(s.body)}
                        </motion.p>
                      )}
                    </AnimatePresence>
                  </motion.li>
                );
              })}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}
