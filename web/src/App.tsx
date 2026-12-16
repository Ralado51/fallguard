import { BenchmarkPage } from "./benchmark/BenchmarkPage";
import { HomePage } from "./home/HomePage";
import { CarePage } from "./care/CarePage";
import { DemoPage } from "./demo/DemoPage";
import { IncidentPage } from "./incidents/IncidentPage";
import { MonitorPage } from "./monitor/MonitorPage";

/** Roteamento mínimo por caminho (sem dependência de router). */
export default function App() {
  const path = location.pathname.replace(/\/$/, "");
  if (path === "/care") return <CarePage />;
  if (path === "/demo") return <DemoPage />;
  if (path === "/monitor") return <MonitorPage />;
  if (path === "/benchmark") return <BenchmarkPage />;
  const incident = path.match(/^\/incidents\/([^/]+)$/);
  if (incident) return <IncidentPage incidentId={decodeURIComponent(incident[1])} />;
  return <HomePage />;
}
