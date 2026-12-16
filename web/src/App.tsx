import { BenchmarkPage } from "./benchmark/BenchmarkPage";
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
  return (
    <main style={{ fontFamily: "system-ui", maxWidth: 900, margin: "0 auto", padding: 16, textAlign: "left" }}>
      <h1>FallGuard (modo TESTE)</h1>
      <p>Protótipo experimental. Sem validação clínica. Nenhum contato real é acionado.</p>
      <ul>
        <li>
          <a href="/demo">Demonstração (/demo)</a>
        </li>
        <li>
          <a href="/spike.html">Captura (spike de pose local)</a>
        </li>
        <li>
          <a href="/monitor">Monitor de sensores (/monitor)</a>
        </li>
        <li>
          <a href="/care">Painel do cuidador (/care)</a>
        </li>
        <li>
          <a href="/benchmark">Benchmark sintético (/benchmark)</a>
        </li>
      </ul>
    </main>
  );
}
