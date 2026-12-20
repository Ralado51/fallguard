import { useEffect } from "react";
import { BenchmarkPage } from "./benchmark/BenchmarkPage";
import { HomePage } from "./home/HomePage";
import { CarePage } from "./care/CarePage";
import { DemoPage } from "./demo/DemoPage";
import { IncidentPage } from "./incidents/IncidentPage";
import { MonitorPage } from "./monitor/MonitorPage";
import { PlatformCarePage } from "./platform/PlatformCarePage";
import { PlatformIncidentPage } from "./platform/PlatformIncidentPage";
import { InsightsPage } from "./platform/InsightsPage";
import { SensorsPage } from "./platform/SensorsPage";
import { TechnologyPage } from "./platform/TechnologyPage";
import { ManualPage } from "./platform/ManualPage";
import { useI18n } from "./i18n/useI18n";
import { applyRouteMeta } from "./ui/routeMeta";

/** Roteamento mínimo por caminho (sem dependência de router). */
const V12_UX = import.meta.env.VITE_V12_UX === "1";

export default function App() {
  const { lang } = useI18n();
  const rawPath = location.pathname.replace(/\/$/, "") || "/";
  useEffect(() => {
    applyRouteMeta(rawPath, lang);
  }, [rawPath, lang]);
  const path = rawPath;
  if (path === "/care") return V12_UX ? <PlatformCarePage /> : <CarePage />;
  if (path === "/insights") return V12_UX ? <InsightsPage /> : <HomePage />;
  if (path === "/sensors") return <SensorsPage />;
  if (path === "/demo") return <DemoPage />;
  if (path === "/monitor") return <MonitorPage />;
  if (path === "/benchmark") return <BenchmarkPage />;
  if (path === "/technology") return <TechnologyPage />;
  if (V12_UX && path === "/manual") return <ManualPage />;
  const incident = path.match(/^\/incidents\/([^/]+)$/);
  if (incident) return V12_UX ? <PlatformIncidentPage incidentId={decodeURIComponent(incident[1])} /> : <IncidentPage incidentId={decodeURIComponent(incident[1])} />;
  return <HomePage />;
}
