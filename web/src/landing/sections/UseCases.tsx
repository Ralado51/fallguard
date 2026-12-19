/** rc26: seção Demonstração — linha do tempo ilustrativa (6 eventos) + CTA. */
import { useI18n } from "../../i18n/useI18n";
import { InputModeBadge } from "../../ui/InputModeBadge";
import { LANDING_CASES } from "../content";
import { LandingImage } from "../LandingImage";
import type { LandingSlot } from "../images";

const SLOTS: LandingSlot[] = ["case1", "case2", "case3", "case4", "case5", "case1"];

function EventCard({ index }: { index: number }) {
  const { t } = useI18n();
  const c = LANDING_CASES[index]!;
  return (
    <article data-testid={`landing-case-${index + 1}`} className="flex flex-col gap-3">
      <div className="relative h-[220px] overflow-hidden rounded-3xl bg-primary-soft md:h-[260px]">
        <LandingImage slot={SLOTS[index]!} />
        {index === 2 && (
          <span data-testid="case3-watch-test" className="absolute top-4 left-4 rounded-full bg-white px-3 py-1 text-[13px] leading-4 font-semibold text-primary-strong shadow-[0_8px_20px_rgba(5,43,46,0.18)]">
            {t("landing.cases.3.badge")}
          </span>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="flex flex-wrap items-center gap-2">
          {c.modes.map((m) => <InputModeBadge key={m} mode={m} />)}
        </span>
        <h3 className="text-[20px] leading-[26px] font-semibold tracking-[-0.02em] text-ink">{t(c.title)}</h3>
        <p className="text-[16px] leading-6 text-ink-muted">{t(c.text)}</p>
      </div>
    </article>
  );
}

export function UseCases({ onEnter, busy = false }: { onEnter?: () => void; busy?: boolean }) {
  const { t } = useI18n();
  return (
    <section id="casos" className="bg-paper px-4 py-24 md:px-10 lg:px-16 lg:py-[120px]" data-testid="landing-demo">
      <div className="mx-auto flex max-w-[1312px] flex-col items-center gap-10">
        <div className="flex flex-col items-center gap-4 text-center">
          <span className="text-[13px] leading-4 font-semibold tracking-[0.1em] text-primary-strong uppercase">{t("landing.cases.eyebrow")}</span>
          <h2 className="max-w-[900px] text-[40px] leading-[44px] font-bold tracking-[-0.04em] text-ink md:text-[56px] md:leading-[58px]">
            {t("landing.cases.heading")}
          </h2>
          <p className="max-w-[720px] text-[17px] leading-[26px] text-ink-muted" data-testid="landing-demo-warning">{t("landing.cases.sub")}</p>
        </div>
        <ol className="grid w-full grid-cols-1 gap-x-8 gap-y-10 md:grid-cols-2 xl:grid-cols-3" data-testid="landing-demo-timeline">
          {LANDING_CASES.map((_c, i) => <li key={i}><EventCard index={i} /></li>)}
        </ol>
        {onEnter && (
          <button
            type="button"
            onClick={onEnter}
            disabled={busy}
            data-testid="landing-demo-simulate"
            className="rounded-full bg-ink px-7 py-4 text-[17px] leading-[22px] font-medium text-white transition-transform duration-200 ease-out hover:-translate-y-0.5 active:scale-[0.98]"
          >
            {t("landing.cases.button")}
          </button>
        )}
      </div>
    </section>
  );
}
