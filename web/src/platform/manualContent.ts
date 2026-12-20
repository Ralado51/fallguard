/** rc37: conteúdo do /manual (PT/EN) e anotações SVG dos prints. */

export type ManualFigureId =
  | "sensors-chip"
  | "sensor-modal"
  | "incident-agents"
  | "notification-status"
  | "no-coverage"
  | "ambient-camera"
  | "android-app";

export interface ManualAnnotation {
  n: number;
  /** Alvo no canvas (inclui o padding). */
  tx: number;
  ty: number;
  /** Canto superior esquerdo da caixa de texto no canvas. */
  lx: number;
  ly: number;
  pt: string;
  en: string;
}

export interface ManualFigure {
  src: string;
  width: number;
  height: number;
  pad: { t: number; r: number; b: number; l: number };
  altPt: string;
  altEn: string;
  captionPt: string;
  captionEn: string;
  annotations: ManualAnnotation[];
}

export const MANUAL_FIGURES: Record<ManualFigureId, ManualFigure> = {
  "sensors-chip": {
    src: "/manual/sensors-chip.webp",
    width: 1440,
    height: 320,
    pad: { t: 10, r: 10, b: 150, l: 10 },
    altPt: "Cabeçalho do painel com o chip de Sensores: Celular ativo com ponto verde, Relógio com ponto vazado e Câmera ativa.",
    altEn: "Dashboard header with the Sensors chip: Phone active with a green dot, Watch with a hollow dot and Camera active.",
    captionPt: "O chip de Sensores no cabeçalho: ponto cheio é ativo; ponto vazado é sem sinal.",
    captionEn: "The Sensors chip in the header: filled dot is active; hollow dot is no signal.",
    annotations: [
      { n: 1, tx: 889, ty: 76, lx: 20, ly: 345, pt: "Ponto verde cheio = ativo", en: "Filled green dot = active" },
      { n: 2, tx: 985, ty: 76, lx: 340, ly: 395, pt: "Ponto vazado = sem sinal", en: "Hollow dot = no signal" },
      { n: 3, tx: 946, ty: 96, lx: 650, ly: 345, pt: "Clique para abrir Sensores", en: "Click to open Sensors" },
    ],
  },
  "sensor-modal": {
    src: "/manual/sensor-modal.webp",
    width: 420,
    height: 810,
    pad: { t: 10, r: 440, b: 10, l: 10 },
    altPt: "Modal de Sensores com passos para abrir no celular, QR de exemplo inválido, link do manual e link da câmera ambiente.",
    altEn: "Sensors modal with steps to open on the phone, an invalid example QR code, manual link and ambient camera link.",
    captionPt: "O modal de Sensores: QR para o celular e link próprio da câmera ambiente.",
    captionEn: "The Sensors modal: QR code for the phone and a dedicated ambient camera link.",
    annotations: [
      { n: 1, tx: 210, ty: 205, lx: 460, ly: 60, pt: "Toque em Iniciar no celular", en: "Tap Start on the phone" },
      { n: 2, tx: 120, ty: 322, lx: 460, ly: 290, pt: "Link para o manual", en: "Link to the manual" },
      { n: 3, tx: 137, ty: 454, lx: 460, ly: 520, pt: "QR para abrir no celular", en: "QR to open on the phone" },
      { n: 4, tx: 350, ty: 743, lx: 460, ly: 690, pt: "Câmera ambiente tem link próprio", en: "Ambient camera has its own link" },
    ],
  },
  "incident-agents": {
    src: "/manual/incident-agents.webp",
    width: 1440,
    height: 1889,
    pad: { t: 10, r: 380, b: 10, l: 10 },
    altPt: "Página do incidente de teste com estado, ciclo do alerta, ações e o bloco Como o FallGuard decidiu aberto.",
    altEn: "Test incident page with state, alert cycle, actions and the How FallGuard decided block open.",
    captionPt: "Página do incidente com o bloco “Como o FallGuard decidiu” aberto.",
    captionEn: "Incident page with the “How FallGuard decided” block open.",
    annotations: [
      { n: 1, tx: 510, ty: 200, lx: 1470, ly: 120, pt: "O que aconteceu e o estado", en: "What happened and the state" },
      { n: 2, tx: 270, ty: 440, lx: 1470, ly: 380, pt: "Recebido → Reconhecido → Resolvido", en: "Received → Acknowledged → Resolved" },
      { n: 3, tx: 270, ty: 570, lx: 1470, ly: 620, pt: "Vi o alerta / Resolvido", en: "I saw the alert / Resolved" },
      { n: 4, tx: 270, ty: 710, lx: 1470, ly: 860, pt: "Linha do tempo", en: "Timeline" },
      { n: 5, tx: 610, ty: 1110, lx: 1470, ly: 1120, pt: "Como o FallGuard decidiu", en: "How FallGuard decided" },
    ],
  },
  "notification-status": {
    src: "/manual/notification-status.webp",
    width: 1296,
    height: 126,
    pad: { t: 10, r: 10, b: 160, l: 10 },
    altPt: "Faixa de status dos avisos do incidente com o aviso por e-mail simulado e os botões Vi o alerta e Resolvido.",
    altEn: "Incident notice status strip with the simulated email notice and the I saw the alert and Resolved buttons.",
    captionPt: "O status de cada aviso aparece separado do ciclo do incidente.",
    captionEn: "Each notice status appears separately from the incident cycle.",
    annotations: [
      { n: 1, tx: 420, ty: 68, lx: 20, ly: 160, pt: "Status de cada aviso", en: "Status of each notice" },
      { n: 2, tx: 800, ty: 53, lx: 300, ly: 215, pt: "Enviado ≠ recebido ≠ reconhecido", en: "Sent ≠ received ≠ acknowledged" },
      { n: 3, tx: 170, ty: 130, lx: 780, ly: 160, pt: "Vi o alerta / Resolvido", en: "I saw the alert / Resolved" },
    ],
  },
  "no-coverage": {
    src: "/manual/no-coverage.webp",
    width: 1280,
    height: 520,
    pad: { t: 10, r: 10, b: 160, l: 10 },
    altPt: "Painel sem aparelhos ativos: selo âmbar Sem cobertura no cabeçalho e faixa vermelha de sem monitoramento.",
    altEn: "Dashboard with no active devices: amber No coverage badge in the header and red no-monitoring banner.",
    captionPt: "Sem cobertura nunca significa “tudo bem”.",
    captionEn: "No coverage never means “everything is fine”.",
    annotations: [
      { n: 1, tx: 805, ty: 143, lx: 20, ly: 550, pt: "Sem cobertura = nenhum aparelho ativo", en: "No coverage = no active device" },
      { n: 2, tx: 1218, ty: 351, lx: 460, ly: 605, pt: "Ausência de sinal não é segurança", en: "Absence of signal is not safety" },
    ],
  },
  "ambient-camera": {
    src: "/manual/ambient-camera.webp",
    width: 1280,
    height: 650,
    pad: { t: 10, r: 10, b: 160, l: 10 },
    altPt: "Tela da câmera ambiente com os botões Ligar câmera e Parar e o indicador de câmera ativa.",
    altEn: "Ambient camera screen with Turn on camera and Stop buttons and the active camera indicator.",
    captionPt: "Câmera ambiente: só pontos do corpo; nenhuma imagem sai do aparelho.",
    captionEn: "Ambient camera: body points only; no image leaves the device.",
    annotations: [
      { n: 1, tx: 100, ty: 405, lx: 20, ly: 680, pt: "Toque em Ligar câmera", en: "Tap Turn on camera" },
      { n: 2, tx: 90, ty: 595, lx: 330, ly: 735, pt: "Só pontos do corpo; nenhuma imagem sai", en: "Body points only; no image leaves" },
      { n: 3, tx: 1190, ty: 405, lx: 860, ly: 680, pt: "Parar libera a câmera", en: "Stop releases the camera" },
    ],
  },
  "android-app": {
    src: "/manual/android-app-illustration.webp",
    width: 708,
    height: 1440,
    pad: { t: 10, r: 420, b: 10, l: 10 },
    altPt: "Ilustração da tela do app Android FallGuard, não é captura real: botões Ler QR do painel, Colar link do QR, Enviar ao relógio, Iniciar coleta e Parar coleta.",
    altEn: "Illustration of the FallGuard Android app screen, not a real capture: Read dashboard QR, Paste QR link, Send to watch, Start collection and Stop collection buttons.",
    captionPt: "Ilustração da tela do app Android (não foi possível capturar o app neste ambiente; não é captura real).",
    captionEn: "Illustration of the Android app screen (the app could not be captured in this environment; not a real capture).",
    annotations: [
      { n: 1, tx: 660, ty: 403, lx: 740, ly: 100, pt: "Ler QR do painel", en: "Read dashboard QR" },
      { n: 2, tx: 660, ty: 570, lx: 740, ly: 300, pt: "Ou cole o link do QR", en: "Or paste the QR link" },
      { n: 3, tx: 660, ty: 675, lx: 740, ly: 520, pt: "Enviar ao relógio", en: "Send to watch" },
      { n: 4, tx: 660, ty: 796, lx: 740, ly: 760, pt: "Iniciar coleta", en: "Start collection" },
      { n: 5, tx: 660, ty: 915, lx: 740, ly: 1000, pt: "Parar coleta", en: "Stop collection" },
    ],
  },
};

export type ManualBlock =
  | { t: "p"; text: string }
  | { t: "warning"; text: string }
  | { t: "ul"; items: string[] }
  | { t: "ol"; items: string[] }
  | { t: "figure"; id: ManualFigureId }
  | { t: "diagram"; kind: "connect" | "incident" }
  | { t: "sub"; id: string; title: string; blocks: ManualBlock[] }
  | { t: "links"; items: { label: string; href: string }[] };

export interface ManualSection {
  id: string;
  title: string;
  blocks: ManualBlock[];
}

export interface ManualDoc {
  title: string;
  subtitle: string;
  warning: string;
  tocTitle: string;
  toc: { id: string; label: string }[];
  sections: ManualSection[];
  diagrams: {
    connect: { title: string; steps: string[]; aria: string };
    incident: { title: string; steps: string[]; aria: string };
  };
  notesTitle: string;
}

export const MANUAL_PT: ManualDoc = {
  title: "Manual do usuário — FallGuard",
  subtitle: "Como usar o FallGuard no dia a dia. Linguagem simples; termos técnicos só no fim.",
  warning:
    "Protótipo experimental · sem validação clínica · não previne quedas · não aciona emergência. Tudo roda em modo de teste.",
  tocTitle: "Índice",
  toc: [
    { id: "what-is", label: "O que é o FallGuard" },
    { id: "start", label: "Começar" },
    { id: "connect", label: "Conectar aparelhos" },
    { id: "panel", label: "Ler o painel" },
    { id: "incident", label: "Quando acontece um incidente" },
    { id: "help", label: "Pedir ajuda e “Estou bem”" },
    { id: "alerts", label: "Avisos por e-mail e WhatsApp" },
    { id: "privacy", label: "Privacidade e limitações" },
    { id: "troubleshooting", label: "Problemas comuns" },
    { id: "evaluators", label: "Detalhes para avaliadores" },
  ],
  diagrams: {
    connect: {
      title: "Conectar um aparelho",
      steps: ["/care", "Sensores", "QR", "aparelho ativo"],
      aria: "Diagrama: abrir /care, clicar em Sensores, ler o QR e ver o aparelho ativo.",
    },
    incident: {
      title: "Quando acontece um incidente",
      steps: ["possível queda", "confirmação", "alerta", "“Vi o alerta”", "“Resolvido”"],
      aria: "Diagrama: possível queda, confirmação, alerta, Vi o alerta e Resolvido.",
    },
  },
  notesTitle: "Anotações da imagem",
  sections: [
    {
      id: "what-is",
      title: "O que é o FallGuard",
      blocks: [
        { t: "p", text: "O FallGuard é um protótipo experimental que identifica possíveis quedas, avisa quem cuida e mostra quando o monitoramento deixa de funcionar." },
        { t: "p", text: "Ele combina sinais de celular, câmera, placa FallGuard Edge e relógio Wear OS e explica cada decisão no painel." },
        { t: "p", text: "Tudo roda em modo de teste, com dados de testes da equipe." },
        { t: "warning", text: "Protótipo experimental · sem validação clínica · não previne quedas · não aciona emergência." },
      ],
    },
    {
      id: "start",
      title: "Começar",
      blocks: [
        {
          t: "ol",
          items: [
            "Abra /care. Se não houver sessão, o FallGuard cria uma sessão de teste.",
            "A sessão de teste da v1.2 vale 30 dias.",
            "A demonstração leva o nome da Dona Cleusa e usa dados de testes da equipe.",
            "No painel você encontra o Diário, os Insights, os Sensores e as páginas de incidente.",
            "No canto superior, troque o idioma em Português (BR) ou English quando precisar.",
          ],
        },
      ],
    },
    {
      id: "connect",
      title: "Conectar aparelhos",
      blocks: [
        { t: "p", text: "Abra /care e clique no chip de Sensores no cabeçalho para ver o QR e os links de pareamento. O mesmo QR serve para o celular pelo navegador e para o app Android. A câmera ambiente tem um link próprio no mesmo modal." },
        { t: "diagram", kind: "connect" },
        {
          t: "sub",
          id: "phone-browser",
          title: "Celular pelo navegador",
          blocks: [
            {
              t: "ol",
              items: [
                "Em /care, clique em Sensores.",
                "Aponte a câmera do celular para o QR ou copie o link.",
                "Abra o link no navegador do celular.",
                "Toque em Começar (ou no botão de iniciar da tela de captura) e deixe a tela ligada.",
              ],
            },
            { t: "figure", id: "sensor-modal" },
          ],
        },
        {
          t: "sub",
          id: "android-app",
          title: "App Android",
          blocks: [
            {
              t: "ol",
              items: [
                "Instale o APK de debug do FallGuard no aparelho. É um build de depuração e não está em loja de aplicativos.",
                "Abra o app FallGuard.",
                "Toque em Ler QR do painel e aponte para o QR que está em /care → Sensores.",
                "Se preferir, use Colar link do QR ou preencha os dados manualmente.",
                "Confira os dados e toque em Iniciar coleta.",
                "Para parar, toque em Parar coleta.",
              ],
            },
            { t: "figure", id: "android-app" },
          ],
        },
        {
          t: "sub",
          id: "wear-os",
          title: "Relógio Wear OS",
          blocks: [
            {
              t: "ol",
              items: [
                "Instale o app de debug do relógio por depuração sem fio (adb pair, adb connect, adb install; os comandos estão em wear/README.md).",
                "No app do celular, depois de ler o QR, toque em Enviar ao relógio.",
                "No relógio, a tela mostra Aguardando o celular e depois Pronto.",
                "Toque em Iniciar no relógio. Para parar, toque em Parar.",
                "O relógio recebe a sessão do celular e guarda os dados da sessão só na memória.",
              ],
            },
          ],
        },
        {
          t: "sub",
          id: "ambient-camera",
          title: "Câmera ambiente",
          blocks: [
            {
              t: "ol",
              items: [
                "Abra /spike (ou /spike.html) pelo link da câmera ambiente em Sensores.",
                "Apoie o celular ou o notebook num ponto fixo, voltado para a área de circulação.",
                "Toque em Ligar câmera e permita o acesso à câmera.",
                "A imagem é analisada no próprio aparelho: só os pontos do corpo são desenhados e nenhuma imagem sai do aparelho.",
                "Para parar, toque em Parar.",
              ],
            },
            { t: "figure", id: "ambient-camera" },
          ],
        },
        {
          t: "sub",
          id: "edge-board",
          title: "Placa FallGuard Edge",
          blocks: [
            {
              t: "ol",
              items: [
                "A placa FallGuard Edge (ESP32-C3 + GY-521) é uma prova de conceito de bancada.",
                "O botão de ajuda envia um pedido de ajuda de teste ao painel.",
                "O botão “estou bem” envia o check-in de teste do último incidente conhecido.",
                "A placa precisa de Wi-Fi, NTP e sessão de teste configurados. Os botões físicos ainda dependem de validação em hardware.",
              ],
            },
          ],
        },
      ],
    },
    {
      id: "panel",
      title: "Ler o painel",
      blocks: [
        {
          t: "ul",
          items: [
            "Diário: mostra alertas e períodos sem cobertura, dia a dia. Use os filtros Todos, Quedas e alertas, Pedido de ajuda, Sem cobertura e Mobilidade (experimental).",
            "Insights: mostra o que os agentes fizeram na semana, os pontos de atenção, os registros e a origem dos dados.",
            "Chip de Sensores: no cabeçalho, cada tipo de aparelho aparece com ícone, nome e ponto. Ponto verde cheio = ativo. Ponto cinza vazado = sem sinal. “×2” = dois aparelhos do mesmo tipo. O tooltip e o modal listam cada aparelho com seu estado. Passe o mouse para ver ativo ou sem sinal há X min. Clique para abrir o modal com o QR e a lista de aparelhos. Abaixo de 1440 px aparecem só ícone e ponto; em 390 px, só os pontos.",
            "Sem cobertura: quando nenhum aparelho está ativo, aparece o selo âmbar Sem cobertura. Sem cobertura nunca significa “tudo bem”. Ausência de sinal não é segurança.",
          ],
        },
        { t: "figure", id: "sensors-chip" },
        { t: "figure", id: "no-coverage" },
      ],
    },
    {
      id: "incident",
      title: "Quando acontece um incidente",
      blocks: [
        { t: "diagram", kind: "incident" },
        {
          t: "ol",
          items: [
            "O FallGuard pode pedir confirmação à pessoa (check-in de teste).",
            "Se a pessoa responder Estou bem (teste), o incidente é resolvido.",
            "Se a pessoa pedir ajuda ou não responder no tempo de teste, um alerta de teste é enviado ao painel.",
            "No painel, o alerta aparece no Diário e na página do incidente.",
            "A cuidadora toca em Vi o alerta e depois em Resolvido, registrando o motivo.",
            "Em Como o FallGuard decidiu, a página do incidente mostra os passos — cobertura, evidência, fusão, alerta e avisos — com as regras usadas em cada etapa.",
          ],
        },
        { t: "p", text: "Recebido ≠ visto ≠ resolvido. Ver o alerta não é o mesmo que resolver o incidente." },
        { t: "figure", id: "incident-agents" },
      ],
    },
    {
      id: "help",
      title: "Pedir ajuda e “Estou bem”",
      blocks: [
        {
          t: "ul",
          items: [
            "No /care, use Pedir ajuda (teste) para criar um alerta de teste sem sensores. O mesmo pedido está no menu da sessão.",
            "Na página do incidente ou no alerta ativo, use Estou bem (teste) ou Preciso de ajuda (teste) quando o check-in estiver disponível.",
            "Na placa FallGuard Edge, o botão de ajuda e o botão “estou bem” fazem o mesmo pedido ou check-in de teste.",
            "Nada disso aciona serviços de emergência reais.",
          ],
        },
      ],
    },
    {
      id: "alerts",
      title: "Avisos por e-mail e WhatsApp",
      blocks: [
        {
          t: "ul",
          items: [
            "Quando um incidente abre, o FallGuard pode enviar avisos de teste por e-mail e WhatsApp.",
            "Os avisos vão só para endereços e números da equipe.",
            "O WhatsApp usa o sandbox da 360dialog, que tem limite fixo de 200 mensagens e pode estar esgotado.",
            "O painel mostra o status de cada envio: enviado, na fila ou falhou. O motivo da falha aparece em Ver detalhes técnicos.",
            "Se o limite do sandbox for atingido, o envio aparece como falhou com o motivo limite do sandbox atingido.",
            "Enviado não significa recebido nem reconhecido.",
          ],
        },
        { t: "figure", id: "notification-status" },
      ],
    },
    {
      id: "privacy",
      title: "Privacidade e limitações",
      blocks: [
        {
          t: "ul",
          items: [
            "A câmera ambiente analisa a postura no próprio aparelho. Só pontos do corpo são desenhados e nenhuma imagem vai ao servidor.",
            "A captura pelo navegador e a câmera não enviam vídeo; o navegador envia só características.",
            "A mobilidade (passos, cadência, tendências) é experimental e só é alimentada pela captura no navegador. Os apps nativos Android e Wear OS não alimentam a mobilidade.",
            "Os selos significam: LIVE = funcionou com aparelho ou entrada real; REPLAY = reprodução de um arquivo autorizado; SYNTHETIC = dado gerado para teste.",
            "Nenhum selo é validação clínica. O app Android de debug compilado sem -PfgLiveCapture=true envia evidências rotuladas SYNTHETIC.",
            "O protótipo não tem validação clínica, não previne quedas, não substitui supervisão humana e não aciona emergência.",
            "O relógio Wear OS e a placa FallGuard Edge ainda são experimentais.",
          ],
        },
      ],
    },
    {
      id: "troubleshooting",
      title: "Problemas comuns",
      blocks: [
        {
          t: "ul",
          items: [
            "Câmera preta: confira se outra aba ou app está usando a câmera; permita o acesso à câmera nas configurações do navegador; recarregue a página e toque em Ligar câmera de novo. Use um navegador atualizado e mantenha a página aberta.",
            "Aparelho não aparece em Sensores: confirme que o aparelho iniciou a coleta e está na mesma sessão. O chip só mostra aparelhos que já enviaram sinal. Recarregue o painel ou abra Sensores para ver o estado; sem sinal, o aparelho pode aparecer com ponto vazado.",
            "Sessão expirada: sessões de teste da v1.2 duram 30 dias. Se a sessão expirar, abra /care para criar outra e pareie os aparelhos de novo.",
            "Aviso não chegou: veja o status no painel (enviado, na fila ou falhou). O WhatsApp usa o sandbox da 360dialog com limite de 200 mensagens e pode estar esgotado; os avisos só vão para endereços e números da equipe. Verifique também a caixa de spam.",
            "App Android bloqueado pelo Play Protect ou pelo Bloqueador automático: o APK é de debug e está fora da Play Store. Se a instalação for bloqueada, permita a instalação de apps desconhecidos para esse arquivo ou desative temporariamente a verificação e instale só o APK gerado pela equipe. Não baixe APK de outra fonte.",
            "Relógio não recebe a sessão: no celular, toque em Enviar ao relógio com o app aberto; confirme que o relógio está pareado e com o app FallGuard instalado.",
          ],
        },
      ],
    },
    {
      id: "evaluators",
      title: "Detalhes para avaliadores",
      blocks: [
        {
          t: "links",
          items: [
            { label: "Tecnologia (/technology)", href: "/technology" },
            { label: "Benchmark (/benchmark)", href: "/benchmark" },
            { label: "README no GitHub", href: "https://github.com/Ralado51/fallguard/blob/main/README.md" },
            { label: "Rastreabilidade (TRACEABILITY) no GitHub", href: "https://github.com/Ralado51/fallguard/blob/main/docs/TRACEABILITY.md" },
            { label: "Limitações (LIMITATIONS) no GitHub", href: "https://github.com/Ralado51/fallguard/blob/main/docs/LIMITATIONS.md" },
          ],
        },
        { t: "p", text: "O README explica como rodar o projeto localmente. A TRACEABILITY mostra o status de cada requisito e os testes. As LIMITATIONS listam o que ainda não foi verificado. A página /technology e o /benchmark ficam no próprio site." },
      ],
    },
  ],
};

export const MANUAL_EN: ManualDoc = {
  title: "User manual — FallGuard",
  subtitle: "How to use FallGuard day to day. Plain language; technical terms only at the end.",
  warning:
    "Experimental prototype · no clinical validation · does not prevent falls · does not trigger emergency services. Everything runs in test mode.",
  tocTitle: "Contents",
  toc: [
    { id: "what-is", label: "What FallGuard is" },
    { id: "start", label: "Getting started" },
    { id: "connect", label: "Connecting devices" },
    { id: "panel", label: "Reading the dashboard" },
    { id: "incident", label: "When an incident happens" },
    { id: "help", label: "Asking for help and “I am fine”" },
    { id: "alerts", label: "Email and WhatsApp notices" },
    { id: "privacy", label: "Privacy and limitations" },
    { id: "troubleshooting", label: "Common problems" },
    { id: "evaluators", label: "Details for evaluators" },
  ],
  diagrams: {
    connect: {
      title: "Connect a device",
      steps: ["/care", "Sensors", "QR", "active device"],
      aria: "Diagram: open /care, click Sensors, scan the QR code and see the active device.",
    },
    incident: {
      title: "When an incident happens",
      steps: ["possible fall", "confirmation", "alert", "“I saw the alert”", "“Resolved”"],
      aria: "Diagram: possible fall, confirmation, alert, I saw the alert and Resolved.",
    },
  },
  notesTitle: "Image notes",
  sections: [
    {
      id: "what-is",
      title: "What FallGuard is",
      blocks: [
        { t: "p", text: "FallGuard is an experimental prototype that identifies possible falls, alerts the caregiver and shows when monitoring stops working." },
        { t: "p", text: "It combines signals from a phone, camera, FallGuard Edge board and Wear OS watch, and explains each decision in the dashboard." },
        { t: "p", text: "Everything runs in test mode, with team test data." },
        { t: "warning", text: "Experimental prototype · no clinical validation · does not prevent falls · does not trigger emergency services." },
      ],
    },
    {
      id: "start",
      title: "Getting started",
      blocks: [
        {
          t: "ol",
          items: [
            "Open /care. If there is no session, FallGuard creates a test session.",
            "A v1.2 test session is valid for 30 days.",
            "The demo carries Ms. Cleusa's name and uses team test data.",
            "In the dashboard you will find the Diary, Insights, Sensors and incident pages.",
            "In the top corner, switch the language between Português (BR) and English whenever you need.",
          ],
        },
      ],
    },
    {
      id: "connect",
      title: "Connecting devices",
      blocks: [
        { t: "p", text: "Open /care and click the Sensors chip in the header to see the QR code and pairing links. The same QR code works for the phone in the browser and for the Android app. The ambient camera has its own link in the same modal." },
        { t: "diagram", kind: "connect" },
        {
          t: "sub",
          id: "phone-browser",
          title: "Phone in the browser",
          blocks: [
            {
              t: "ol",
              items: [
                "In /care, click Sensors.",
                "Point the phone camera at the QR code or copy the link.",
                "Open the link in the phone browser.",
                "Tap Start (or the start button on the capture screen) and keep the screen on.",
              ],
            },
            { t: "figure", id: "sensor-modal" },
          ],
        },
        {
          t: "sub",
          id: "android-app",
          title: "Android app",
          blocks: [
            {
              t: "ol",
              items: [
                "Install the FallGuard debug APK on the device. It is a debug build and is not in an app store.",
                "Open the FallGuard app.",
                "Tap Ler QR do painel (Read dashboard QR) and point at the QR code in /care → Sensors.",
                "If you prefer, use Colar link do QR (Paste QR link) or fill in the fields manually.",
                "Check the data and tap Iniciar coleta (Start collection).",
                "To stop, tap Parar coleta (Stop collection).",
              ],
            },
            { t: "figure", id: "android-app" },
          ],
        },
        {
          t: "sub",
          id: "wear-os",
          title: "Wear OS watch",
          blocks: [
            {
              t: "ol",
              items: [
                "Install the watch debug app over wireless debugging (adb pair, adb connect, adb install; the commands are in wear/README.md).",
                "In the phone app, after reading the QR code, tap Enviar ao relógio (Send to watch).",
                "On the watch, the screen shows Aguardando o celular (Waiting for phone) and then Pronto (Ready).",
                "Tap Iniciar (Start) on the watch. To stop, tap Parar (Stop).",
                "The watch receives the session from the phone and keeps the session data in memory only.",
              ],
            },
          ],
        },
        {
          t: "sub",
          id: "ambient-camera",
          title: "Ambient camera",
          blocks: [
            {
              t: "ol",
              items: [
                "Open /spike (or /spike.html) from the ambient camera link in Sensors.",
                "Place the phone or notebook on a fixed spot facing the circulation area.",
                "Tap Ligar câmera (Turn on camera) and allow camera access.",
                "The image is analyzed on the device itself: only body points are drawn and no image leaves the device.",
                "To stop, tap Parar (Stop).",
              ],
            },
            { t: "figure", id: "ambient-camera" },
          ],
        },
        {
          t: "sub",
          id: "edge-board",
          title: "FallGuard Edge board",
          blocks: [
            {
              t: "ol",
              items: [
                "The FallGuard Edge board (ESP32-C3 + GY-521) is a bench proof of concept.",
                "The help button sends a test help request to the dashboard.",
                "The “I am fine” button sends the test check-in for the last known incident.",
                "The board needs Wi-Fi, NTP and a test session configured. The physical buttons still depend on hardware validation.",
              ],
            },
          ],
        },
      ],
    },
    {
      id: "panel",
      title: "Reading the dashboard",
      blocks: [
        {
          t: "ul",
          items: [
            "Diary: shows alerts and no-coverage periods, day by day. Use the filters All, Falls and alerts, Help request, No coverage and Mobility (experimental).",
            "Insights: shows what the agents did during the week, attention items, records and the origin of the data.",
            "Sensors chip: in the header, each device type appears with an icon, name and dot. Filled green dot = active. Hollow gray dot = no signal. “×2” = two devices of the same type. The tooltip and the modal list each device with its state. Hover to see active or no signal for X min. Click to open the modal with the QR code and the device list. Below 1440 px only the icon and dot appear; at 390 px, only the dots.",
            "No coverage: when no device is active, the amber badge No coverage appears. No coverage never means “everything is fine”. Absence of signal is not safety.",
          ],
        },
        { t: "figure", id: "sensors-chip" },
        { t: "figure", id: "no-coverage" },
      ],
    },
    {
      id: "incident",
      title: "When an incident happens",
      blocks: [
        { t: "diagram", kind: "incident" },
        {
          t: "ol",
          items: [
            "FallGuard may ask the person for confirmation (test check-in).",
            "If the person answers I am fine (test), the incident is resolved.",
            "If the person asks for help or does not answer within the test time, a test alert is sent to the dashboard.",
            "In the dashboard, the alert appears in the Diary and on the incident page.",
            "The caregiver taps I saw the alert and then Resolved, recording the reason.",
            "In How FallGuard decided, the incident page shows the steps — coverage, evidence, fusion, alert and notices — with the rules used at each step.",
          ],
        },
        { t: "p", text: "Received ≠ seen ≠ resolved. Seeing the alert is not the same as resolving the incident." },
        { t: "figure", id: "incident-agents" },
      ],
    },
    {
      id: "help",
      title: "Asking for help and “I am fine”",
      blocks: [
        {
          t: "ul",
          items: [
            "On /care, use Ask for help (test) to create a test alert without sensors. The same request is in the session menu.",
            "On the incident page or active alert, use I am fine (test) or I need help (test) when the check-in is available.",
            "On the FallGuard Edge board, the help button and the “I am fine” button do the same test request or check-in.",
            "None of this triggers real emergency services.",
          ],
        },
      ],
    },
    {
      id: "alerts",
      title: "Email and WhatsApp notices",
      blocks: [
        {
          t: "ul",
          items: [
            "When an incident opens, FallGuard may send test notices by email and WhatsApp.",
            "Notices go only to team email addresses and phone numbers.",
            "WhatsApp uses the 360dialog sandbox, which has a fixed limit of 200 messages and may be exhausted.",
            "The dashboard shows the status of each delivery: sent, queued or failed. The failure reason appears in View technical details.",
            "If the sandbox limit is reached, the delivery appears as failed with the reason sandbox limit reached.",
            "Sent does not mean received or acknowledged.",
          ],
        },
        { t: "figure", id: "notification-status" },
      ],
    },
    {
      id: "privacy",
      title: "Privacy and limitations",
      blocks: [
        {
          t: "ul",
          items: [
            "The ambient camera analyzes posture on the device itself. Only body points are drawn and no image goes to the server.",
            "Browser capture and the camera do not send video; the browser sends features only.",
            "Mobility (steps, cadence, trends) is experimental and is fed only by browser capture. The native Android and Wear OS apps do not feed mobility.",
            "The badges mean: LIVE = worked with a real device or input; REPLAY = playback of an authorized file; SYNTHETIC = data generated for testing.",
            "No badge is clinical validation. The debug Android app built without -PfgLiveCapture=true sends evidence labeled SYNTHETIC.",
            "The prototype has no clinical validation, does not prevent falls, does not replace human supervision and does not trigger emergency services.",
            "The Wear OS watch and the FallGuard Edge board are still experimental.",
          ],
        },
      ],
    },
    {
      id: "troubleshooting",
      title: "Common problems",
      blocks: [
        {
          t: "ul",
          items: [
            "Black camera: check whether another tab or app is using the camera; allow camera access in the browser settings; reload the page and tap Turn on camera again. Use an updated browser and keep the page open.",
            "Device does not appear in Sensors: confirm that the device started collection and is in the same session. The chip only shows devices that have already sent a signal. Reload the dashboard or open Sensors to see the state; without a signal, the device may appear with a hollow dot.",
            "Expired session: v1.2 test sessions last 30 days. If the session expires, open /care to create another one and pair the devices again.",
            "Notice did not arrive: check the status in the dashboard (sent, queued or failed). WhatsApp uses the 360dialog sandbox with a 200-message limit and may be exhausted; notices go only to team addresses and numbers. Also check the spam folder.",
            "Android app blocked by Play Protect or Automatic Blocker: the APK is a debug build and is not in the Play Store. If installation is blocked, allow installing unknown apps for that file or temporarily disable verification, and install only the APK built by the team. Do not download an APK from another source.",
            "Watch does not receive the session: in the phone app, tap Send to watch with the app open; confirm that the watch is paired and has the FallGuard app installed.",
          ],
        },
      ],
    },
    {
      id: "evaluators",
      title: "Details for evaluators",
      blocks: [
        {
          t: "links",
          items: [
            { label: "Technology (/technology)", href: "/technology" },
            { label: "Benchmark (/benchmark)", href: "/benchmark" },
            { label: "README on GitHub", href: "https://github.com/Ralado51/fallguard/blob/main/README.md" },
            { label: "Traceability (TRACEABILITY) on GitHub", href: "https://github.com/Ralado51/fallguard/blob/main/docs/TRACEABILITY.md" },
            { label: "Limitations (LIMITATIONS) on GitHub", href: "https://github.com/Ralado51/fallguard/blob/main/docs/LIMITATIONS.md" },
          ],
        },
        { t: "p", text: "The README explains how to run the project locally. TRACEABILITY shows the status of each requirement and the tests. LIMITATIONS lists what has not been verified yet. The /technology page and /benchmark are on the site itself." },
      ],
    },
  ],
};
