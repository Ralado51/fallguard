import { useRef } from "react";
import { motion, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform } from "motion/react";
import { useI18n } from "../../i18n/useI18n";
import { CycleCard, NotificationCard, VoiceChip } from "./cards";
import { ImagePlaceholder } from "./placeholder";
import { onAnchorClick } from "./scroll-to";

function FloatingCard({ delay, from, depth, px, py, float = 8, className, children }: {
  delay: number; from: { x?: number; y?: number }; depth: number;
  px: ReturnType<typeof useSpring>; py: ReturnType<typeof useSpring>; float?: number;
  className: string; children: React.ReactNode;
}) {
  const reduce = useReducedMotion();
  const x = useTransform(px, (v) => v * depth);
  const y = useTransform(py, (v) => v * depth);
  return (
    <motion.div className={`absolute ${className}`} style={reduce ? undefined : { x, y }}>
      <motion.div initial={reduce ? false : { opacity: 0, scale: 0.92, ...from }} animate={{ opacity: 1, scale: 1, x: 0, y: 0 }} transition={{ type: "spring", stiffness: 140, damping: 18, delay }}>
        <motion.div animate={reduce ? undefined : { y: [0, -float, 0] }} transition={{ duration: 5 + depth * 4, repeat: Infinity, ease: "easeInOut", delay: delay + 0.6 }}>
          {children}
        </motion.div>
      </motion.div>
    </motion.div>
  );
}

export function Hero({ onEnter, busy }: { onEnter: () => void; busy: boolean }) {
  const { t } = useI18n();
  const reduce = useReducedMotion();
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const imgY = useTransform(scrollYProgress, [0, 1], [0, 90]);
  const imgScale = useTransform(scrollYProgress, [0, 1], [1.02, 1.12]);
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const px = useSpring(mx, { stiffness: 80, damping: 20 });
  const py = useSpring(my, { stiffness: 80, damping: 20 });
  const onMove = (e: React.PointerEvent) => {
    if (reduce) return;
    const r = e.currentTarget.getBoundingClientRect();
    mx.set(((e.clientX - r.left) / r.width - 0.5) * 40);
    my.set(((e.clientY - r.top) / r.height - 0.5) * 40);
  };
  const words = t("landing.hero.promise").split(" ");
  const last = words.pop();
  return (
    <section ref={ref} className="relative overflow-x-clip">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-12 pt-10 pb-20 lg:flex-row lg:items-center lg:gap-12 lg:pt-[72px] lg:pb-24 lg:pl-16">
        <div className="flex flex-col gap-7 px-4 md:px-10 lg:w-[600px] lg:shrink-0 lg:px-0">
          <p className="text-[13px] leading-4 text-ink-muted">{t("home.tagline")}</p>
          <p className="text-[13px] leading-4 font-semibold text-primary-strong" data-testid="landing-badge">{t("landing.badge")}</p>
          <div className="flex items-center gap-2">
            <span className="relative flex size-2"><span className="dot-ping relative size-2 rounded-full bg-resolved text-resolved" /></span>
            <span className="text-[13px] leading-4 font-medium text-ink-muted">{t("landing.hero.pill")}</span>
          </div>
          <h1 className="text-[48px] leading-[50px] font-bold tracking-[-0.045em] text-ink md:text-[76px] md:leading-[76px]">
            {words.join(" ")}{" "}
            <span className="inline-block font-serif font-normal text-primary-strong italic">{last}</span>
          </h1>
          <p className="max-w-[540px] text-[19px] leading-[29px] text-ink-muted md:text-[21px] md:leading-[31px]">{t("landing.hero.sub")}</p>
          <p className="-mt-3 max-w-[520px] text-[16px] leading-[24px] font-medium text-ink md:text-[17px] md:leading-[26px]">{t("landing.hero.audience")}</p>
          <div className="flex flex-wrap items-center gap-5 pt-2">
            <button
              type="button"
              onClick={onEnter}
              disabled={busy}
              data-testid="landing-enter-hero"
              className="group inline-flex items-center gap-2 rounded-full bg-ink px-7 py-4 text-[17px] leading-[22px] font-medium text-white transition-transform duration-200 ease-out hover:-translate-y-0.5 active:scale-[0.98]"
            >
              {t("landing.hero.cta")}
              <span className="transition-transform duration-200 ease-out group-hover:translate-x-1">→</span>
            </button>
            <a href="#como-funciona" onClick={onAnchorClick} className="text-[17px] leading-[22px] font-medium text-ink underline underline-offset-4 hover:text-primary-strong">
              {t("landing.hero.how")}
            </a>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-2 pt-3 text-[13px] leading-4 text-ink-muted">
            <span>{t("landing.hero.trust1")}</span>{" "}
            <span>{t("landing.hero.trust2")}</span>{" "}
            <span>{t("landing.hero.trust3")}</span>
          </div>
        </div>
        <div className="relative h-[520px] shrink-0 md:h-[640px] lg:h-[760px] lg:flex-1" onPointerMove={onMove} onPointerLeave={() => (mx.set(0), my.set(0))}>
          <motion.div
            className="absolute inset-0 overflow-hidden rounded-[32px] mx-4 md:mx-10 lg:mx-0 lg:rounded-none lg:rounded-l-[40px]"
            initial={reduce ? false : { clipPath: "inset(8% 0 8% 12% round 40px)" }}
            animate={{ clipPath: "inset(0% 0 0% 0% round 40px)" }}
            transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1], delay: 0.15 }}
          >
            <motion.div style={reduce ? undefined : { y: imgY, scale: imgScale }} className="size-full">
              <ImagePlaceholder caption={t("landing.slot.hero")} className="size-full rounded-[40px]" />
            </motion.div>
          </motion.div>
          <FloatingCard delay={0.9} from={{ x: -30 }} depth={0.35} px={px} py={py} className="top-6 left-6 md:top-24 lg:-left-12">
            <VoiceChip text={t("landing.float.voice")} className="max-w-[86vw]" />
          </FloatingCard>
          <FloatingCard delay={1.4} from={{ x: 40 }} depth={0.6} px={px} py={py} float={10} className="top-[120px] right-6 hidden w-[340px] md:block lg:top-[200px] lg:right-10">
            <NotificationCard sender="FallGuard">{t("landing.float.notification")}</NotificationCard>
          </FloatingCard>
          <FloatingCard delay={2.1} from={{ y: 40 }} depth={0.9} px={px} py={py} float={6} className="right-6 bottom-20 hidden w-[300px] md:block lg:right-[120px] lg:bottom-24">
            <CycleCard text={t("landing.float.card")} />
          </FloatingCard>
          <FloatingCard delay={2.5} from={{ y: 20 }} depth={0.2} px={px} py={py} float={4} className="bottom-6 left-10 lg:bottom-10">
            <div className="flex items-center gap-2 rounded-full bg-[rgba(29,23,41,0.75)] px-3.5 py-2 backdrop-blur">
              <span className="size-2 rounded-full bg-[#4ADE80]" />
              <span className="text-[13px] leading-4 text-white">{t("landing.float.chip")}</span>
            </div>
          </FloatingCard>
        </div>
      </div>
    </section>
  );
}
