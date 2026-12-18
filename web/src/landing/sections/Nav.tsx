import { useState } from "react";
import { motion, useMotionValueEvent, useReducedMotion, useScroll } from "motion/react";
import { useI18n } from "../../i18n/useI18n";
import { LanguageSwitcher } from "../../ui/LanguageSwitcher";
import { onAnchorClick } from "./scroll-to";

const LINKS = [
  { href: "#como-funciona", key: "landing.menu.how", testid: "landing-anchor-how" },
  { href: "#casos", key: "landing.menu.cases", testid: "landing-anchor-cases" },
  { href: "#familia", key: "landing.menu.care", testid: "landing-anchor-care" },
  { href: "#duvidas", key: "landing.menu.faq", testid: "landing-anchor-faq" },
];

export function Nav({ onEnter, busy }: { onEnter: () => void; busy: boolean }) {
  const { t } = useI18n();
  const reduce = useReducedMotion();
  const { scrollY } = useScroll();
  const [scrolled, setScrolled] = useState(false);
  useMotionValueEvent(scrollY, "change", (v) => setScrolled(v > 24));
  return (
    <header className="pointer-events-none sticky top-0 z-40 flex justify-center px-4 pt-4 md:pt-6" data-testid="landing-header">
      <motion.nav
        initial={reduce ? false : { opacity: 0, y: -16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        className={`pointer-events-auto flex max-w-full flex-nowrap items-center gap-3 rounded-full border border-rule bg-[rgba(255,255,255,0.9)] py-2 pr-2 pl-4 backdrop-blur-md transition-shadow duration-300 md:gap-8 md:pl-6 ${
          scrolled ? "shadow-[0_12px_40px_rgba(29,23,41,0.12)]" : "shadow-[0_8px_30px_rgba(29,23,41,0.06)]"
        }`}
      >
        <a href="#topo" onClick={onAnchorClick} aria-label="FallGuard, início" className="flex items-center gap-2 text-[19px] leading-6 font-bold tracking-[-0.02em] text-ink">
          <img src="/logo.svg" alt="" width={24} height={24} />
          FallGuard
        </a>
        <div className="hidden items-center gap-6 md:flex">
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} onClick={onAnchorClick} data-testid={l.testid} className="text-[15px] leading-5 whitespace-nowrap text-ink-muted transition-colors hover:text-ink">
              {t(l.key)}
            </a>
          ))}
        </div>
        <button
          type="button"
          onClick={onEnter}
          disabled={busy}
          data-testid="landing-enter"
          className="rounded-full bg-ink px-4 py-2.5 text-[15px] leading-5 font-medium whitespace-nowrap text-white transition-transform duration-200 ease-out hover:-translate-y-0.5 active:scale-[0.98]"
        >
          {t("landing.menu.enter")}
        </button>
        <div className="hidden md:block"><LanguageSwitcher /></div>
      </motion.nav>
    </header>
  );
}
