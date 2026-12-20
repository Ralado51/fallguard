import { useEffect, useState } from "react";
import { getV2Coverage, loadSession, type DemoSession, type V2Coverage } from "../api";
import { streamSessionEvents } from "../sse";
import { useI18n } from "../i18n/useI18n";
import { SensorModal } from "../ui/SensorModal";
import { TechnicalDetails } from "../ui/TechnicalDetails";
import { humanDeviceName, humanSensor, relativeSeconds, stateLabel } from "./human";
import { PlatformFooter } from "./PlatformFooter";
import { PlatformHeader } from "./PlatformHeader";
import "./platform.css";

const ORDER = ["AVAILABLE", "DEGRADED", "UNAVAILABLE", "UNKNOWN", "NOT_SUPPORTED"];
function worst(states: string[]): string {
  const supported = states.filter((s) => s !== "NOT_SUPPORTED");
  if (supported.length === 0) return "NOT_SUPPORTED";
  return supported.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))[0]!;
}

export function SensorsPage() {
  const { t } = useI18n();
  const [session] = useState<DemoSession | null>(() => loadSession());
  const [coverage, setCoverage] = useState<V2Coverage | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    let ctrl: AbortController | null = null;
    const refresh = () => {
      getV2Coverage(session)
        .then((c) => {
          if (!cancelled) {
            setCoverage(c);
            setError(false);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setCoverage(null);
            setError(true);
          }
        });
    };
    refresh();
    (async () => {
      while (!cancelled) {
        ctrl = new AbortController();
        try {
          await streamSessionEvents(
            session,
            (e) => {
              if (e.event === "v2_coverage" || e.event === "v2_evidence" || e.event === "snapshot") refresh();
              if (e.event === "session_ended") cancelled = true;
            },
            ctrl.signal,
          );
          if (cancelled) break;
          throw new Error("stream encerrado");
        } catch {
          if (cancelled) break;
        }
        await new Promise((r) => setTimeout(r, 3000));
      }
    })();
    return () => {
      cancelled = true;
      ctrl?.abort();
    };
  }, [session]);

  const byDevice = new Map<string, V2Coverage["coverage"]>();
  for (const c of coverage?.coverage ?? []) {
    const k = `${c.device_id}|${c.device_kind}|${c.body_position}`;
    byDevice.set(k, [...(byDevice.get(k) ?? []), c]);
  }

  return (
    <div className="fg-app min-h-screen bg-paper text-ink">
      <a className="skip-link" href="#conteudo">{t("skip")}</a>
      <PlatformHeader session={session} v2Coverage={coverage} />
      <main id="conteudo" tabIndex={-1} className="fg-page" style={{ maxWidth: 1180 }} data-testid="sensors-page">
        <h1>{t("platform.sensors.title")}</h1>
        <p className="fg-muted">{t("platform.sensors.subtitle")}</p>
        {error && <p className="fg-alert" role="alert" data-testid="sensors-error">{t("platform.error.stale")}</p>}
        {!session && (
          <p className="fg-section-card" data-testid="sensors-no-session">
            <a className="underline underline-offset-4" href="/care">{t("platform.no_session.open_care")}</a>
          </p>
        )}
        {session && coverage && byDevice.size === 0 && (
          <p className="fg-section-card" data-testid="sensors-empty">{t("platform.sensors.none")}</p>
        )}
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          {[...byDevice.entries()].map(([key, items]) => {
            const first = items[0]!;
            const supported = items.filter((i) => i.state !== "NOT_SUPPORTED");
            const state = worst(items.map((i) => i.state));
            const age = supported.reduce<number | null>((min, i) => (i.age_s === null ? min : min === null ? i.age_s : Math.min(min, i.age_s)), null);
            return (
              <article key={key} className="rounded-2xl border border-rule bg-white p-5" data-testid={`sensor-card-${first.device_kind}`}>
                <h2 className="text-[20px] font-bold text-ink">{humanDeviceName(first.device_kind, first.device_id, t)}</h2>
                <p className="mt-1 text-[15px]">
                  <span className={`rounded-full px-2.5 py-1 text-[13px] font-semibold ${state === "AVAILABLE" ? "bg-resolved-soft text-resolved" : state === "DEGRADED" || state === "UNKNOWN" ? "bg-pending-soft text-pending" : "bg-urgent-soft text-urgent"}`}>
                    {stateLabel(state, t)}
                  </span>{" "}
                  <span className="text-ink-muted">{relativeSeconds(age, t)}</span>
                </p>
                <ul className="mt-3 flex flex-col gap-1 text-[14px]">
                  {items.filter((i) => i.state !== "NOT_SUPPORTED").map((i) => (
                    <li key={i.sensor}>{humanSensor(i.sensor, t)}: <strong>{stateLabel(i.state, t)}</strong> · {relativeSeconds(i.age_s, t)}</li>
                  ))}
                </ul>
                {session && (
                  <div className="mt-4">
                    <SensorModal session={session} label={t("platform.sensors.simulate")} />
                  </div>
                )}
                <TechnicalDetails testId={`sensor-tech-${first.device_kind}`}>
                  <p>device_id: <code>{first.device_id}</code> · device_kind: <code>{first.device_kind}</code> · body_position: <code>{first.body_position}</code></p>
                  <p>regra: <code>{coverage?.rule_version}</code> · avaliado em {coverage?.evaluated_at}</p>
                  <ul>
                    {items.map((i) => (
                      <li key={i.sensor}>{i.sensor}: {i.state} · age_s={String(i.age_s)}</li>
                    ))}
                  </ul>
                </TechnicalDetails>
              </article>
            );
          })}
        </div>
        {coverage && byDevice.size > 0 && (
          <TechnicalDetails testId="sensors-unsupported">
            <ul>
              {coverage.coverage.filter((c) => c.state === "NOT_SUPPORTED").map((c) => (
                <li key={`${c.device_id}|${c.sensor}`}>{c.device_id} · {c.sensor} · {c.state} · {c.rule_version}</li>
              ))}
            </ul>
          </TechnicalDetails>
        )}
        <PlatformFooter />
      </main>
    </div>
  );
}
