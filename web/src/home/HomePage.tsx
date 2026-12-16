/**
 * / — página inicial pública (protótipo experimental, modo TESTE).
 * Hero escuro-teal com ilustração SVG original de pose, trio de princípios, 3 passos,
 * fatos estáticos verdadeiros, avisos e privacidade. Descreve só o que o código faz hoje
 * (política definitiva de retenção é decisão em aberto do PO).
 */
import { InputModeBadge } from "../ui/InputModeBadge";
import { PoseSkeleton } from "../ui/PoseSkeleton";
import { CoverageIcon, EvidenceIcon, LocalIcon } from "../ui/PrincipleIcons";
import { SiteFooter } from "../ui/SiteFooter";
import { SiteHeader } from "../ui/SiteHeader";

const FACTS = [
  "3 modos de entrada rotulados: LIVE, REPLAY e SYNTHETIC",
  "Sem dado de vídeo no servidor: só evidências resumidas saem do navegador",
  "Cobertura por modalidade sempre visível: disponível, degradada, indisponível e sem cobertura",
  "Benchmark reproduzível apenas com cenários SINTÉTICOS autorais",
  "Nenhum dataset ou gravação humana redistribuído neste repositório",
];

const PRINCIPLES = [
  {
    icon: <LocalIcon />,
    title: "Processamento local no navegador",
    text: "A pose é estimada no próprio dispositivo; nenhum frame, imagem ou gravação é enviado ao servidor.",
  },
  {
    icon: <EvidenceIcon />,
    title: "Evidências, não diagnósticos",
    text: "Regras determinísticas versionadas apontam eventos candidatos e mostram o motivo — nunca um diagnóstico.",
  },
  {
    icon: <CoverageIcon />,
    title: "Cobertura sempre visível",
    text: "Se um sensor falha ou para de enviar sinal, a interface mostra a lacuna; ausência de sinal não é segurança.",
  },
];

export function HomePage() {
  return (
    <>
      <a className="skip-link" href="#conteudo">Pular para o conteúdo</a>
      <SiteHeader />
      <main id="conteudo" tabIndex={-1} className="fg-home">
      <header className="fg-hero" aria-labelledby="hero-title">
        {/* Brilhos decorativos: nunca anunciados por leitores de tela. */}
        <div className="fg-hero-glow fg-hero-glow-a" aria-hidden="true" />
        <div className="fg-hero-glow fg-hero-glow-b" aria-hidden="true" />
        <div className="fg-hero-inner">
          <div className="fg-hero-copy">
            <h1 id="hero-title" className="fg-hero-title">
              FallGuard
              <span className="fg-hero-tagline">
                Cuidar também é <span className="fg-hero-accent">enxergar</span> o que os sensores não veem
              </span>
            </h1>
            <p className="fg-hero-sub">
              Protótipo experimental que reúne evidências de visão e movimento, expõe a cobertura de cada sensor e
              acompanha o pedido de ajuda — do possível incidente ao reconhecimento.
            </p>
            <div className="fg-hero-actions">
              <a className="fg-btn fg-btn-hero-primary" href="/demo">
                Abrir a demonstração
              </a>
              <a className="fg-btn fg-btn-ghost" href="/benchmark">
                Ver benchmark sintético
              </a>
            </div>
          </div>
          <div className="fg-hero-art" aria-hidden="true">
            <PoseSkeleton />
          </div>
        </div>
      </header>

      <div className="fg-home-body">
        <div role="note" aria-label="Aviso importante" className="fg-warning-card">
          <span aria-hidden="true">⚠</span> <strong>Aviso:</strong> protótipo experimental em modo de teste.{" "}
          <strong>Não é dispositivo médico</strong>, não previne quedas, não aciona serviços de emergência e{" "}
          <strong>não substitui supervisão</strong> humana nem recursos nativos do relógio. Sem validação clínica.
        </div>

        <ul className="fg-principles" aria-label="Princípios do protótipo">
          {PRINCIPLES.map((p) => (
            <li key={p.title} className="fg-glass-card fg-principle">
              <span className="fg-principle-icon" aria-hidden="true">
                {p.icon}
              </span>
              <div>
                <h2 className="fg-principle-title">{p.title}</h2>
                <p>{p.text}</p>
              </div>
            </li>
          ))}
        </ul>

        <section aria-labelledby="steps-title" className="fg-section">
          <h2 id="steps-title">Como funciona em 3 passos</h2>
          <ol className="fg-steps">
            <li className="fg-glass-card">
              <span className="fg-chip">1</span> <strong>Entrada local</strong>
              <p>
                Escolha um vídeo autorizado (<InputModeBadge mode="REPLAY" /> ou{" "}
                <InputModeBadge mode="SYNTHETIC" />) ou habilite a webcam (<InputModeBadge mode="LIVE" />) após
                permissão explícita. O processamento de pose acontece no seu navegador.
              </p>
            </li>
            <li className="fg-glass-card">
              <span className="fg-chip">2</span> <strong>Evidências e cobertura</strong>
              <p>
                Regras determinísticas versionadas geram evidências resumidas e uma fusão tardia associa visão e IMU na
                mesma janela. A cobertura mostra se cada sensor está disponível, degradado ou indisponível — ausência
                de sinal nunca vira "pessoa segura".
              </p>
            </li>
            <li className="fg-glass-card">
              <span className="fg-chip">3</span> <strong>Painel do cuidador</strong>
              <p>
                Em <a className="fg-link" href="/care">/care</a>, o possível incidente aparece em tempo real: a pessoa
                faz check-in de teste, o cuidador reconhece o alerta e registra a resolução com motivo. Tudo fica na
                timeline.
              </p>
            </li>
          </ol>
        </section>

        <section aria-label="Fatos verificáveis" className="fg-facts">
          <h2>Fatos do protótipo</h2>
          <ul>
            {FACTS.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="privacidade" className="fg-glass-card fg-privacy">
          <h2 id="privacidade">Privacidade</h2>
          <ul>
            <li>
              <strong>Vídeo processado no navegador:</strong> nenhum frame, imagem ou gravação é enviado ao servidor. Os
              assets do MediaPipe são servidos pela própria origem e a CSP bloqueia conexões externas.
            </li>
            <li>
              <strong>O que sai para o servidor:</strong> apenas evidências resumidas (features numéricas, tipo, versão
              do detector, proveniência e horários), heartbeats de cobertura e ações de sessão — sem áudio e sem nome de
              arquivo (substituído por um identificador pseudônimo).
            </li>
            <li>
              <strong>O que o código faz hoje:</strong> cada visita usa uma sessão de teste efêmera com credenciais
              separadas para pessoa e cuidador (guardadas no <code>localStorage</code> deste navegador), sujeito
              fictício e sem cadastro. A sessão expira em 24 h e é apagada com todos os seus dados por uma limpeza
              periódica; o botão "Reiniciar demo" apaga os dados da própria sessão imediatamente. A política definitiva
              de retenção ainda é uma decisão em aberto.
            </li>
            <li>
              Nenhum dataset ou gravação humana real é redistribuído aqui; as amostras de demonstração são sintéticas e
              rotuladas pelo manifesto.
            </li>
          </ul>
        </section>

        <p className="fg-home-links">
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

        <SiteFooter />
      </div>
      </main>
    </>
  );
}
