import { CarePage } from "./care/CarePage";

/** Roteamento mínimo por caminho (sem dependência de router no G1). */
export default function App() {
  if (location.pathname.replace(/\/$/, "") === "/care") return <CarePage />;
  return (
    <main style={{ fontFamily: "system-ui", maxWidth: 900, margin: "0 auto", padding: 16, textAlign: "left" }}>
      <h1>FallGuard (modo TESTE)</h1>
      <p>Protótipo experimental. Sem validação clínica. Nenhum contato real é acionado.</p>
      <ul>
        <li>
          <a href="/spike.html">Captura (spike de pose local)</a>
        </li>
        <li>
          <a href="/care">Painel do cuidador</a>
        </li>
      </ul>
    </main>
  );
}
