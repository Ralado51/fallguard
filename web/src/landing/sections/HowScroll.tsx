import { useCallback, useEffect, useRef, useState } from "react";
import { motion, useReducedMotion, useScroll, useSpring, useTransform } from "motion/react";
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

const progressToIndex = (v: number) => Math.min(N - 1, Math.max(0, Math.floor(v * N)));

/** Imagem de um passo. A opacidade vem do MESMO estado `active` do passo (sempre em sincronia). */
function Frame({ i, slot, active }: { i: number; slot: LandingSlot; active: number }) {
  const { t } = useI18n();
  const on = active === i;
  return (
    <div
      className="absolute inset-0 overflow-hidden rounded-[40px] transition-opacity duration-300 ease-out motion-reduce:transition-none"
      style={{ opacity: on ? 1 : 0 }}
      data-testid={`how-frame-${i + 1}`}
      data-active={on ? "true" : "false"}
      aria-hidden={!on}
    >
      <LandingImage slot={slot} className="rounded-[40px]" />
      {slot === "how1" && (
        <span
          data-testid="how1-experimental"
          className="absolute top-4 left-4 rounded-full bg-white px-3 py-1 text-[13px] leading-4 font-semibold text-primary-strong shadow-[0_8px_20px_rgba(5,43,46,0.18)]"
        >
          {t("landing.how.1.badge")}
        </span>
      )}
    </div>
  );
}

function StaticFrame({ i, slot }: { i: number; slot: LandingSlot }) {
  const { t } = useI18n();
  return (
    <div className="relative aspect-square overflow-hidden rounded-[40px] bg-white shadow-[0_24px_50px_-20px_rgba(13,92,97,0.28)]" data-testid={`how-frame-${i + 1}`} data-active="true">
      <LandingImage slot={slot} className="rounded-[40px]" />
      {slot === "how1" && (
        <span
          data-testid="how1-experimental"
          className="absolute top-4 left-4 rounded-full bg-white px-3 py-1 text-[13px] leading-4 font-semibold text-primary-strong shadow-[0_8px_20px_rgba(5,43,46,0.18)]"
        >
          {t("landing.how.1.badge")}
        </span>
      )}
    </div>
  );
}

export function HowScroll() {
  const { t } = useI18n();
  const reduce = useReducedMotion();
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const [active, setActive] = useState(0);
  // Decorativo (rotação/brilho); NÃO controla passo nem imagem.
  const p = useSpring(scrollYProgress, { stiffness: 120, damping: 26, mass: 0.4 });
  const rotateY = useTransform(p, [0, 0.33, 0.66, 1], [-22, 14, -8, 18]);
  const rotateX = useTransform(p, [0, 0.33, 0.66, 1], [10, -4, 6, 14]);
  const rotateZ = useTransform(p, [0, 0.3, 0.45, 1], [0, -6, 2, 0]);
  const lift = useTransform(p, [0, 0.25, 0.32, 1], [0, 0, 18, 0]);
  const halo = useTransform(p, [0, 0.25, 0.35, 0.6, 0.85, 1], ["#e2f1f1", "#e2f1f1", "#d7f0ef", "#e2f1f1", "#e4f3ea", "#e4f3ea"]);
  const bar = useTransform(scrollYProgress, [0, 1], [0, 1]);
  const ringRotate = useTransform(p, [0, 1], [0, 240]);

  // rc21: passo ativo e imagem usam a MESMA fonte (scrollYProgress bruto, sem spring),
  // então rolagem rápida e larguras grandes (>=1920) nunca dessincronizam.
  useEffect(() => {
    if (reduce) return;
    const update = () => setActive(progressToIndex(scrollYProgress.get()));
    update();
    const unsubscribe = scrollYProgress.on("change", update);
    window.addEventListener("resize", update);
    return () => {
      unsubscribe();
      window.removeEventListener("resize", update);
    };
  }, [scrollYProgress, reduce]);

  const goToStep = useCallback(
    (i: number) => {
      setActive(i);
      const el = ref.current;
      if (!el) return;
      if (reduce) {
        el.querySelector(`[data-testid="how-frame-${i + 1}"]`)?.scrollIntoView({ block: "center" });
        return;
      }
      const top = el.getBoundingClientRect().top + window.scrollY;
      const scrollable = Math.max(0, el.offsetHeight - window.innerHeight);
      const targetProgress = Math.min(1, Math.max(0, (i + 0.5) / N));
      window.scrollTo({ top: top + targetProgress * scrollable, behavior: "smooth" });
    },
    [reduce],
  );

  if (reduce) {
    // prefers-reduced-motion: sem sticky/parallax; todas as imagens e passos visíveis.
    return (
      <section ref={ref} id="como-funciona" className="relative bg-white">
        <div className="flex flex-col gap-10 px-4 py-16 md:px-10 lg:px-16">
          <div className="mx-auto flex w-full max-w-[1312px] flex-col gap-3">
            <span className="text-[13px] leading-4 font-semibold tracking-[0.1em] text-primary-strong uppercase">{t("landing.how.eyebrow")}</span>
            <h2 className="max-w-[900px] text-[40px] leading-[44px] font-bold tracking-[-0.04em] text-ink md:text-[64px] md:leading-[66px]">
              {t("landing.how.heading")}
            </h2>
          </div>
          <div className="mx-auto flex w-full max-w-[1312px] flex-col items-center gap-10 lg:flex-row lg:items-start lg:gap-20">
            <div className="grid w-full max-w-[560px] shrink-0 grid-cols-1 gap-6 md:grid-cols-2" data-testid="landing-illustration">
              {STEPS.map((s, i) => (
                <StaticFrame key={s.title} i={i} slot={s.slot} />
              ))}
            </div>
            <ol className="flex w-full flex-1 flex-col gap-5">
              {STEPS.map((s, i) => (
                <li key={s.title} data-testid={`landing-step-${i + 1}`} data-active={i === active ? "true" : "false"} className="flex flex-col gap-2">
                  <span className="font-serif text-[28px] leading-7 text-primary-strong italic">0{i + 1}</span>
                  <span className="text-[26px] leading-8 font-semibold tracking-[-0.02em] text-ink">{t(s.title)}</span>
                  <span className="max-w-[460px] text-[17px] leading-[26px] text-ink-muted">{t(s.body)}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section ref={ref} id="como-funciona" className="relative bg-white" style={{ height: `${N * 90 + 40}vh` }}>
      <div className="sticky top-0 flex min-h-screen flex-col justify-center gap-10 overflow-hidden px-4 py-16 md:px-10 lg:px-16">
        <div className="mx-auto flex w-full max-w-[1312px] flex-col gap-3">
          <span className="text-[13px] leading-4 font-semibold tracking-[0.1em] text-primary-strong uppercase">{t("landing.how.eyebrow")}</span>
          <h2 className="max-w-[900px] text-[40px] leading-[44px] font-bold tracking-[-0.04em] text-ink md:text-[64px] md:leading-[66px]">
            {t("landing.how.heading")}
          </h2>
        </div>
        <div className="mx-auto flex w-full max-w-[1312px] flex-col items-center gap-10 lg:flex-row lg:gap-20">
          <div className="relative w-full shrink-0" style={{ perspective: 1400, maxWidth: "min(560px, 58vh)" }} data-testid="landing-illustration">
            <motion.div className="absolute inset-[-12%] rounded-full blur-3xl" style={{ background: halo }} aria-hidden />
            <motion.svg viewBox="0 0 100 100" className="pointer-events-none absolute inset-[-6%] text-primary" style={{ rotate: ringRotate }} aria-hidden>
              <circle cx="50" cy="50" r="48" fill="none" stroke="currentColor" strokeOpacity="0.35" strokeWidth="0.3" strokeDasharray="0.8 2.4" />
              <circle cx="98" cy="50" r="1.1" fill="currentColor" />
            </motion.svg>
            <motion.div className="relative aspect-square w-full" style={{ rotateY, rotateX, rotateZ, y: lift, transformStyle: "preserve-3d" }}>
              <div className="absolute inset-0 rounded-[40px] bg-white shadow-[0_40px_80px_-20px_rgba(13,92,97,0.28)]" />
              {STEPS.map((s, i) => (
                <Frame key={s.title} i={i} slot={s.slot} active={active} />
              ))}
              <div className="absolute inset-0 rounded-[40px] ring-1 ring-[rgba(0,0,0,0.05)]" />
            </motion.div>
            <div className="absolute -bottom-5 left-1/2 -translate-x-1/2">
              <span
                data-testid="how-chip"
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-[14px] leading-5 font-semibold whitespace-nowrap shadow-[0_10px_24px_rgba(29,23,41,0.12)] ${CHIP_TONE[STEPS[active]!.tone]}`}
              >
                <span className="size-2 rounded-full bg-current" />
                {t(STEPS[active]!.chip)}
              </span>
            </div>
          </div>
          <div className="flex w-full flex-1 gap-7">
            <div className="hidden w-[3px] shrink-0 overflow-hidden rounded-full bg-rule md:block">
              <motion.div className="h-full w-full origin-top rounded-full bg-primary-strong" style={{ scaleY: bar }} />
            </div>
            <ol className="flex flex-1 flex-col gap-4 md:gap-6">
              {STEPS.map((s, i) => {
                const on = i === active;
                return (
                  <li key={s.title} data-testid={`landing-step-${i + 1}`} data-active={on ? "true" : "false"}>
                    <button
                      type="button"
                      onClick={() => goToStep(i)}
                      aria-current={on ? "step" : undefined}
                      className={`flex w-full flex-col gap-1.5 rounded-2xl border px-4 py-3 text-left transition-colors duration-200 ${on ? "border-primary-strong bg-primary-soft" : "border-transparent hover:border-rule"}`}
                    >
                      <span className="font-serif text-[26px] leading-7 text-primary-strong italic">0{i + 1}</span>
                      <span className={`font-semibold tracking-[-0.02em] text-ink transition-[font-size] ${on ? "text-[28px] leading-9" : "text-[22px] leading-7"}`}>{t(s.title)}</span>
                      <span className={`max-w-[460px] text-[16px] leading-[25px] text-ink-muted ${on ? "block" : "hidden md:block"}`}>{t(s.body)}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}
