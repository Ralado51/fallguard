import { motion, useReducedMotion } from "motion/react";

/** Cartões flutuantes próprios do FallGuard (sem nomes, marcas ou textos de terceiros). */
export function VoiceChip({ text, className = "" }: { text: string; className?: string }) {
  return (
    <div className={`flex items-center gap-2.5 rounded-full bg-white py-3 pr-[18px] pl-3 shadow-[0_16px_40px_rgba(29,23,41,0.16)] ${className}`}>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
          <circle cx="12" cy="12" r="2.6" fill="#4A2C82" />
          <path d="M7.4 7.4a6.5 6.5 0 0 0 0 9.2M16.6 7.4a6.5 6.5 0 0 1 0 9.2M4.6 4.6a10.5 10.5 0 0 0 0 14.8M19.4 4.6a10.5 10.5 0 0 1 0 14.8" stroke="#4A2C82" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </span>
      <span className="text-[15px] leading-5 font-medium text-ink">{text}</span>
    </div>
  );
}

export function NotificationCard({ sender, children, time = "agora", play = true, className = "" }: {
  sender: string; children: React.ReactNode; time?: string; play?: boolean; className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: -24, scale: 0.96 }}
      animate={play ? { opacity: 1, y: 0, scale: 1 } : undefined}
      transition={{ type: "spring", stiffness: 260, damping: 24 }}
      className={`flex items-start gap-3 rounded-[22px] bg-[rgba(246,246,248,0.9)] p-3 pr-3.5 shadow-[0_14px_40px_rgba(0,0,0,0.22)] ring-1 ring-[rgba(0,0,0,0.05)] backdrop-blur-xl ${className}`}
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-primary-strong text-[14px] font-bold text-white">FG</span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-baseline justify-between gap-2">
          <span className="truncate text-[15px] leading-5 font-semibold text-black">{sender}</span>
          <span className="shrink-0 text-[13px] leading-4 text-[#5a5466]">{time}</span>
        </span>
        <span className="text-[15px] leading-5 text-[rgba(0,0,0,0.9)]">{children}</span>
      </span>
    </motion.div>
  );
}

export function CycleCard({ text, className = "" }: { text: string; className?: string }) {
  return (
    <div className={`flex items-center gap-3 rounded-[18px] bg-white px-4 py-3.5 shadow-[0_20px_50px_rgba(0,0,0,0.18)] ${className}`}>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-resolved-soft text-[15px] font-bold text-resolved">✓</span>
      <span className="text-[15px] leading-5 font-semibold text-ink">{text}</span>
    </div>
  );
}

export function SimpleNote({ label, title, body, dot }: { label: string; title: string; body: string; dot: string }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-2xl bg-[rgba(255,255,255,0.95)] px-[18px] py-4 shadow-[0_10px_30px_rgba(0,0,0,0.12)] backdrop-blur">
      <span className="flex items-center gap-2">
        <span className="size-[18px] rounded-[5px]" style={{ background: dot }} />
        <span className="text-[12px] leading-[14px] font-semibold tracking-[0.06em] text-ink-muted uppercase">{label}</span>
      </span>
      <span className="text-[17px] leading-[22px] font-semibold text-ink">{title}</span>
      <span className="text-[15px] leading-5 text-ink-muted">{body}</span>
    </div>
  );
}
