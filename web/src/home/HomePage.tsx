/**
 * / — página inicial pública (protótipo experimental, modo TESTE).
 * Explica o que é, 3 passos, avisos e privacidade; descreve apenas o que o código faz hoje
 * (a política definitiva de retenção é decisão em aberto do PO).
 */
import { Brand } from "../ui/Brand";
import { InputModeBadge } from "../ui/InputModeBadge";

export function HomePage() {
  return (
    <main id="conteudo" tabIndex={-1} className="fg-page">
      <a className="skip-link" href="#conteudo">Pular para o conteúdo</a>
      <Brand />
      <div role="status" aria-live="polite" className="fg-banner">
        MODO TESTE · protótipo experimental · sem validação clínica · nenhum contato real é acionado
      </div>

      <h1>FallGuard</h1>
      <p>
        Protótipo experimental que reúne evidências de <strong>visão</strong> (pose estimada localmente no navegador) e
        de <strong>movimento</strong> (replay de série inercial) para apontar possíveis quedas, mostrar a cobertura de
        cada sensor e acompanhar o ciclo de um incidente — recebido, reconhecido e resolvido são fatos distintos.
      </p>

      <div className="fg-card" role="note" aria-label="Aviso importante" style={{ borderColor: "var(--fg-warn-border)", background: "var(--fg-warn-bg)", color: "var(--fg-warn-text)" }}>
        <strong>⚠ Aviso:</strong> este é um protótipo em modo de teste. <strong>Não é dispositivo médico</strong>, não
        previne quedas, não aciona serviços de emergência e <strong>não substitui supervisão</strong> humana nem
        recursos nativos de segurança do relógio. Não há validação clínica.
      </div>

      <h2>Como funciona em 3 passos</h2>
      <ol className="fg-steps">
        <li className="fg-card">
          <span className="fg-chip">1</span> <strong>Entrada local</strong>
          <p>
            Escolha um vídeo autorizado (<InputModeBadge mode="REPLAY" /> ou <InputModeBadge mode="SYNTHETIC" />) ou
            habilite a webcam (<InputModeBadge mode="LIVE" />) após permissão explícita. O processamento de pose
            acontece no seu navegador.
          </p>
        </li>
        <li className="fg-card">
          <span className="fg-chip">2</span> <strong>Evidências e cobertura</strong>
          <p>
            Regras determinísticas versionadas geram evidências resumidas e uma fusão tardia associa visão e IMU na
            mesma janela. A cobertura mostra se cada sensor está disponível, degradado ou indisponível — ausência de
            sinal nunca vira "pessoa segura".
          </p>
        </li>
        <li className="fg-card">
          <span className="fg-chip">3</span> <strong>Painel do cuidador</strong>
          <p>
            Em <a className="fg-link" href="/care">/care</a>, o possível incidente aparece em tempo real: a pessoa faz
            check-in de teste, o cuidador reconhece o alerta e registra a resolução com motivo. Tudo fica na timeline.
          </p>
        </li>
      </ol>

      <p style={{ marginTop: "var(--fg-space-4)" }}>
        <a className="fg-link" href="/demo" style={{ fontWeight: 700 }}>
          Abrir a demonstração (/demo) →
        </a>
        {" · "}
        <a className="fg-link" href="/benchmark">
          Ver benchmark sintético (/benchmark)
        </a>
        {" · "}
        <a className="fg-link" href="/spike.html">
          Captura de pose (/spike.html)
        </a>
      </p>

      <section aria-labelledby="privacidade" className="fg-card" style={{ marginTop: "var(--fg-space-4)" }}>
        <h2 id="privacidade">Privacidade</h2>
        <ul>
          <li>
            <strong>Vídeo processado no navegador:</strong> nenhum frame, imagem ou gravação é enviado ao servidor. Os
            assets do MediaPipe são servidos pela própria origem e a CSP bloqueia conexões externas.
          </li>
          <li>
            <strong>O que sai para o servidor:</strong> apenas evidências resumidas (features numéricas, tipo, versão do
            detector, proveniência e horários), heartbeats de cobertura e ações de sessão — sem áudio e sem nome de
            arquivo (substituído por um identificador pseudônimo).
          </li>
          <li>
            <strong>O que o código faz hoje:</strong> cada visita usa uma sessão de teste efêmera com credenciais
            separadas para pessoa e cuidador (guardadas no <code>localStorage</code> deste navegador), sujeito fictício
            e sem cadastro. A sessão expira em 24 h e é apagada com todos os seus dados por uma limpeza periódica; o
            botão "Reiniciar demo" apaga os dados da própria sessão imediatamente. A política definitiva de retenção
            ainda é uma decisão em aberto.
          </li>
          <li>
            Nenhum dataset ou gravação humana real é redistribuído aqui; as amostras de demonstração são sintéticas e
            rotuladas pelo manifesto.
          </li>
        </ul>
      </section>

      <p className="fg-muted" style={{ fontSize: 12, marginTop: "var(--fg-space-4)" }}>
        FallGuard é um nome de trabalho. Requisitos: docs/PRD.md (fonte oficial). Limitações: docs/LIMITATIONS.md.
      </p>
    </main>
  );
}
