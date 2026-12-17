/**
 * Mensagens da interface (pt-BR padrão inalterado; EN alternável pelo seletor visível).
 * Cobre a home, /demo, /care, cabeçalho/rodapé e os avisos de protótipo/não é dispositivo
 * médico. Nenhum texto fixo novo deve ser adicionado fora deste arquivo.
 */
export type Lang = "pt-BR" | "en";

export const LANG_KEY = "fallguard.lang";
export const DEFAULT_LANG: Lang = "pt-BR";

type Dict = Record<string, string>;

const ptBR: Dict = {
  "lang.label": "Idioma",
  "lang.pt": "Português (BR)",
  "lang.en": "English",
  "skip": "Pular para o conteúdo",
  "nav.aria": "Navegação principal",
  "nav.home": "Início",
  "nav.demo": "Demonstração",
  "nav.care": "Cuidador",
  "nav.monitor": "Monitor",
  "nav.benchmark": "Benchmark",
  "footer.warning":
    "FallGuard — protótipo experimental em modo de teste. Não é dispositivo médico, não previne quedas, não aciona emergência real e não substitui supervisão. Sem validação clínica.",
  "footer.workname": "Nome de trabalho",
  "footer.limitations": "Limitações",
  "footer.readme": "README",
  "footer.repo": "Repositório no GitHub",
  "banner.test": "MODO TESTE · protótipo experimental · nenhum contato real é acionado · sem validação clínica",
  "banner.test.short": "MODO TESTE · protótipo experimental · sem validação clínica",
  "warning.important": "Aviso importante",
  "warning.home":
    "Aviso: protótipo experimental em modo de teste. Não é dispositivo médico, não previne quedas, não aciona serviços de emergência e não substitui supervisão humana nem recursos nativos do relógio. Sem validação clínica.",

  "home.tagline": "Cuidar também é enxergar o que os sensores não veem",
  "home.subtitle":
    "Protótipo experimental que reúne evidências de visão e movimento, expõe a cobertura de cada sensor e acompanha o pedido de ajuda — do possível incidente ao reconhecimento.",
  "home.cta.demo": "Abrir a demonstração",
  "home.cta.benchmark": "Ver benchmark sintético",
  "home.principles.aria": "Princípios do protótipo",
  "home.principle.local.title": "Processamento local no navegador",
  "home.principle.local.text":
    "A pose é estimada no próprio dispositivo; nenhum frame, imagem ou gravação é enviado ao servidor.",
  "home.principle.evidence.title": "Evidências, não diagnósticos",
  "home.principle.evidence.text":
    "Regras determinísticas versionadas apontam eventos candidatos e mostram o motivo — nunca um diagnóstico.",
  "home.principle.coverage.title": "Cobertura sempre visível",
  "home.principle.coverage.text":
    "Se um sensor falha ou para de enviar sinal, a interface mostra a lacuna; ausência de sinal não é segurança.",
  "home.steps.title": "Como funciona em 3 passos",
  "home.step1.title": "Entrada local",
  "home.step1.text":
    "Escolha um vídeo autorizado ({replay} ou {synthetic}) ou habilite a webcam ({live}) após permissão explícita. O processamento de pose acontece no seu navegador.",
  "home.step2.title": "Evidências e cobertura",
  "home.step2.text":
    "Regras determinísticas versionadas geram evidências resumidas e uma fusão tardia associa visão e IMU na mesma janela. A cobertura mostra se cada sensor está disponível, degradado ou indisponível — ausência de sinal nunca vira \"pessoa segura\".",
  "home.step3.title": "Painel do cuidador",
  "home.step3.text":
    "Em /care, o possível incidente aparece em tempo real: a pessoa faz check-in de teste, o cuidador reconhece o alerta e registra a resolução com motivo. Tudo fica na timeline.",
  "home.facts.aria": "Fatos verificáveis",
  "home.facts.title": "Fatos do protótipo",
  "home.fact.1": "3 modos de entrada rotulados: LIVE, REPLAY e SYNTHETIC",
  "home.fact.2": "Sem dado de vídeo no servidor: só evidências resumidas saem do navegador",
  "home.fact.3":
    "Cobertura por modalidade sempre visível: disponível, degradada, indisponível e sem cobertura",
  "home.fact.4": "Benchmark reproduzível apenas com cenários SINTÉTICOS autorais",
  "home.fact.5": "Nenhum dataset ou gravação humana redistribuído neste repositório",
  "home.privacy.title": "Privacidade",
  "home.privacy.1.strong": "Vídeo processado no navegador:",
  "home.privacy.1.text":
    "nenhum frame, imagem ou gravação é enviado ao servidor. Os assets do MediaPipe são servidos pela própria origem e a CSP bloqueia conexões externas.",
  "home.privacy.2.strong": "O que sai para o servidor:",
  "home.privacy.2.text":
    "apenas evidências resumidas (features numéricas, tipo, versão do detector, proveniência e horários), heartbeats de cobertura e ações de sessão — sem áudio e sem nome de arquivo (substituído por um identificador pseudônimo).",
  "home.privacy.3.strong": "O que o código faz hoje:",
  "home.privacy.3.text":
    "cada visita usa uma sessão de teste efêmera com credenciais separadas para pessoa e cuidador (guardadas no localStorage deste navegador), sujeito fictício e sem cadastro. A sessão expira em 24 h e é apagada com todos os seus dados por uma limpeza periódica; o botão \"Reiniciar demo\" apaga os dados da própria sessão imediatamente. A política definitiva de retenção ainda é uma decisão em aberto.",
  "home.privacy.4":
    "Nenhum dataset ou gravação humana real é redistribuído aqui; as amostras de demonstração são sintéticas e rotuladas pelo manifesto.",
  "home.links.demo": "Abrir a demonstração (/demo) →",
  "home.links.benchmark": "Ver benchmark sintético (/benchmark)",
  "home.links.spike": "Captura de pose (/spike.html)",

  "demo.error.session": "Não foi possível iniciar a sessão de teste: {error}",
  "demo.error.restart": "Não foi possível reiniciar: {error}",
  "demo.error.flow": "Falha no fluxo sintético: {error}",
  "demo.error.manual": "Falha no pedido manual: {error}",
  "demo.confirm.restart": "Reiniciar a demo apaga todos os dados desta sessão de teste. Continuar?",
  "demo.title": "Demonstração",
  "demo.subtitle":
    "Protótipo experimental de identificação de possíveis quedas e coordenação de resposta. Nenhum contato real é acionado; dados fictícios e sintéticos.",
  "demo.session.loading": "Iniciando sessão de teste isolada (sem nome, telefone ou conta)…",
  "demo.session.aria": "Sessão de teste",
  "demo.session.title": "Sessão de teste isolada",
  "demo.session.details": "Sessão {session} · sujeito fictício {subject} · sem dados pessoais · expira em {expires}",
  "demo.reset": "Reiniciar demo",
  "demo.manual": "Pedir ajuda (teste, sem sensores)",
  "demo.manual.result":
    "Pedido manual registrado: incidente {id} · estado {status} · alerta de TESTE (nenhum contato real).",
  "demo.flow.title": "Fluxo sintético de um clique (para demo gravada)",
  "demo.flow.desc":
    "Usa evidências {mode} explicitamente rotuladas: uma visual e uma IMU na mesma janela, enviadas ao backend real para demonstrar a fusão e abrir o incidente no painel do cuidador. Não é detecção real nem validação em humanos.",
  "demo.flow.step1": "Captura — evidência visual",
  "demo.flow.step2.before": "Fusão — evidência IMU",
  "demo.flow.step2.after": "na mesma sessão/sujeito e janela (fusion-rules-v1)",
  "demo.flow.step3": "Cuidador — abre /care com o incidente em CHECK_IN e a timeline com a fusão",
  "demo.flow.button": "Rodar demonstração SYNTHETIC de um clique",
  "demo.flow.idle": "Pronto para rodar o fluxo sintético.",
  "demo.flow.vision": "1/3 Captura SINTÉTICA: enviando evidência visual…",
  "demo.flow.fusion": "2/3 Fusão: enviando evidência IMU SINTÉTICA…",
  "demo.flow.care": "3/3 Abrindo o painel do cuidador…",
  "demo.flow.done": "Fluxo concluído · incidente {id} · abrindo /care…",
  "demo.flow.error": "Fluxo interrompido: veja o erro acima.",
  "demo.steps.title": "Passo a passo da demonstração",
  "demo.steps.1": "Captura — abra a captura de pose e escolha um vídeo autorizado ou habilite a webcam.",
  "demo.steps.2": "Monitor — em /monitor, use a série IMU sintética e acompanhe a cobertura dos sensores.",
  "demo.steps.3": "Cuidador — em /care, faça o check-in de teste, reconheça o alerta e registre a resolução.",
  "demo.scenarios.title": "Cenários",
  "demo.scenario.pose.title": "Captura de pose",
  "demo.scenario.pose.text":
    "Vídeo autorizado (REPLAY/SYNTHETIC) ou webcam (LIVE) com pose estimada localmente no navegador.",
  "demo.scenario.imu.title": "Monitor IMU e cobertura",
  "demo.scenario.imu.text":
    "Replay da série inercial sintética, análise da janela e heartbeat de cobertura por modalidade.",
  "demo.scenario.care.title": "Painel do cuidador",
  "demo.scenario.care.text":
    "Cobertura, incidentes em tempo real, check-in de teste, reconhecimento e resolução na timeline.",
  "demo.scenario.benchmark.title": "Benchmark",
  "demo.scenario.benchmark.text":
    "Métricas reproduzíveis apenas sobre cenários SINTÉTICOS autorais, com denominadores e limitações.",
  "demo.note":
    "A demonstração pública usa apenas dados fictícios/sintéticos. Nenhum dataset ou gravação humana é redistribuído aqui.",

  "care.status.CANDIDATE": "CANDIDATO: possível incidente, ainda não confirmado",
  "care.status.CHECK_IN": "AGUARDANDO CONFIRMAÇÃO da pessoa (check-in de teste)",
  "care.status.ALERT_PENDING": "ALERTA DE TESTE PENDENTE",
  "care.status.ALERT_SENT": "ALERTA DE TESTE ENVIADO ao painel",
  "care.status.RECEIVED": "RECEBIDO pelo painel (confirmação técnica)",
  "care.status.ACKNOWLEDGED": "RECONHECIDO pelo cuidador (não significa atendimento)",
  "care.status.RESOLVED": "RESOLVIDO",
  "care.modality.VISION": "Visão (câmera)",
  "care.modality.IMU": "Movimento (IMU de pulso)",
  "care.coverage.AVAILABLE": "DISPONÍVEL",
  "care.coverage.DEGRADED": "DEGRADADA",
  "care.coverage.UNAVAILABLE": "INDISPONÍVEL",
  "care.coverage.UNKNOWN": "DESCONHECIDA",
  "care.confirm.restart": "Reiniciar a demo apaga todos os dados desta sessão de teste. Continuar?",
  "care.error.restart": "não foi possível reiniciar: {error}",
  "care.error.action": "Falha na ação: {error}",
  "care.error.receipt": "falha ao confirmar recebimento: {error}",
  "care.title": "Painel do cuidador",
  "care.no_session.before": "Nenhuma sessão de demonstração neste navegador. Abra ",
  "care.no_session.link": "o spike de captura",
  "care.no_session.after": " para iniciar uma.",
  "care.session.aria": "Sessão de demonstração",
  "care.session.prefix": "Sessão",
  "care.session.subject": "sujeito fictício",
  "care.reset": "Reiniciar demo",
  "care.manual": "Pedir ajuda (teste, sem sensores)",
  "care.ended":
    "Esta sessão de demonstração foi encerrada ou expirou. Use \"Reiniciar demo\" para começar outra.",
  "care.comm.error":
    "Comunicação indisponível: {detail}. Tentando reconectar. Os dados abaixo podem estar desatualizados{last}.",
  "care.comm.reconnecting": "reconectando",
  "care.comm.last": " (última atualização {time})",
  "care.conn.live": "● Conectado em tempo real",
  "care.conn.connecting": "Conectando…",
  "care.conn.last": " · último sinal {time}",
  "care.coverage.title": "Cobertura dos sensores",
  "care.coverage.none":
    "SEM COBERTURA: nenhum sensor está observando agora. Possíveis incidentes NÃO seriam detectados. Incidentes já abertos continuam abertos.",
  "care.coverage.unknown_desc": "Nenhum sinal recebido desta fonte nesta sessão.",
  "care.coverage.last_signal": "Último sinal às {time} · {mode}",
  "care.coverage.reason": " · motivo: ",
  "care.coverage.policy":
    "Regras {rules}: degradada após {stale} s sem sinal, indisponível após {unavailable} s (valores de demonstração, não clínicos).",
  "care.loading": "Carregando…",
  "care.no_incidents.before": "Nenhum incidente identificado nesta sessão. ",
  "care.no_incidents.strong": "Isso não significa que a pessoa está segura",
  "care.no_incidents.after": ": a cobertura dos sensores pode estar ausente.",
  "care.incident.page_link": "Abrir página do incidente (timeline completa)",
  "care.incident.created": "Criado {time}",
  "care.incident.reason": "motivo: ",
  "care.incident.rule": "regra ",
  "care.incident.coverage": "Cobertura no momento: ",
  "care.incident.delivery": "Entrega de alerta: ",
  "care.incident.delivery.none": "nenhum alerta enviado (candidato)",
  "care.incident.resolution": "Motivo da resolução: ",
  "care.checkin.ok": "Estou bem (teste)",
  "care.checkin.help": "Preciso de ajuda (teste)",
  "care.ack": "Reconhecer alerta (não é atendimento)",
  "care.resolve.placeholder": "Motivo da resolução (teste)",
  "care.resolve.aria": "Motivo da resolução do incidente {id}",
  "care.resolve.button": "Registrar resolução",
  "care.timeline.show": "Ver timeline e evidências",
  "care.timeline.hide": "Ocultar timeline",
  "care.timeline.evidence": "evidência ",
  "care.timeline.fusion": "fusão (regra ",
  "care.timeline.transition": "transição ",
  "care.timeline.rule": "(regra ",
  "care.timeline.out_of_order": "fora de ordem",
  "care.timeline.delay": "(atraso {delay} s)",
  "care.summary.label": "Resumo determinístico (não é IA)",
  "summary.label": "Resumo determinístico (não é IA)",
  "summary.limits": "Limites e ausências:",
  "summary.omitted": "Resumo indisponível no momento.",
};

const en: Dict = {
  "lang.label": "Language",
  "lang.pt": "Português (BR)",
  "lang.en": "English",
  "skip": "Skip to content",
  "nav.aria": "Main navigation",
  "nav.home": "Home",
  "nav.demo": "Demo",
  "nav.care": "Caregiver",
  "nav.monitor": "Monitor",
  "nav.benchmark": "Benchmark",
  "footer.warning":
    "FallGuard — experimental prototype in test mode. It is not a medical device, does not prevent falls, does not trigger real emergency services and does not replace supervision. No clinical validation.",
  "footer.workname": "Working name",
  "footer.limitations": "Limitations",
  "footer.readme": "README",
  "footer.repo": "GitHub repository",
  "banner.test":
    "TEST MODE · experimental prototype · no real contact is triggered · no clinical validation",
  "banner.test.short": "TEST MODE · experimental prototype · no clinical validation",
  "warning.important": "Important notice",
  "warning.home":
    "Notice: experimental prototype in test mode. It is not a medical device, does not prevent falls, does not trigger emergency services and does not replace human supervision or the watch's native features. No clinical validation.",

  "home.tagline": "Caring also means seeing what sensors cannot see",
  "home.subtitle":
    "Experimental prototype that gathers vision and motion evidence, exposes each sensor's coverage and tracks the help request — from the possible incident to acknowledgement.",
  "home.cta.demo": "Open the demo",
  "home.cta.benchmark": "View synthetic benchmark",
  "home.principles.aria": "Prototype principles",
  "home.principle.local.title": "Local processing in the browser",
  "home.principle.local.text":
    "Pose is estimated on the device itself; no frame, image or recording is sent to the server.",
  "home.principle.evidence.title": "Evidence, not diagnoses",
  "home.principle.evidence.text":
    "Versioned deterministic rules point to candidate events and show the reason — never a diagnosis.",
  "home.principle.coverage.title": "Coverage always visible",
  "home.principle.coverage.text":
    "If a sensor fails or stops sending a signal, the interface shows the gap; absence of signal is not safety.",
  "home.steps.title": "How it works in 3 steps",
  "home.step1.title": "Local input",
  "home.step1.text":
    "Choose an authorized video ({replay} or {synthetic}) or enable the webcam ({live}) after explicit permission. Pose processing happens in your browser.",
  "home.step2.title": "Evidence and coverage",
  "home.step2.text":
    "Versioned deterministic rules generate summarized evidence and late fusion associates vision and IMU in the same window. Coverage shows whether each sensor is available, degraded or unavailable — absence of signal never becomes \"person is safe\".",
  "home.step3.title": "Caregiver dashboard",
  "home.step3.text":
    "On /care, the possible incident appears in real time: the person checks in for the test, the caregiver acknowledges the alert and records the resolution with a reason. Everything stays in the timeline.",
  "home.facts.aria": "Verifiable facts",
  "home.facts.title": "Prototype facts",
  "home.fact.1": "3 labelled input modes: LIVE, REPLAY and SYNTHETIC",
  "home.fact.2": "No video data on the server: only summarized evidence leaves the browser",
  "home.fact.3":
    "Per-modality coverage always visible: available, degraded, unavailable and no coverage",
  "home.fact.4": "Reproducible benchmark using only original SYNTHETIC scenarios",
  "home.fact.5": "No dataset or human recording redistributed in this repository",
  "home.privacy.title": "Privacy",
  "home.privacy.1.strong": "Video processed in the browser:",
  "home.privacy.1.text":
    "no frame, image or recording is sent to the server. MediaPipe assets are served from our own origin and the CSP blocks external connections.",
  "home.privacy.2.strong": "What leaves for the server:",
  "home.privacy.2.text":
    "only summarized evidence (numeric features, kind, detector version, provenance and timestamps), coverage heartbeats and session actions — no audio and no file name (replaced by a pseudonymous identifier).",
  "home.privacy.3.strong": "What the code does today:",
  "home.privacy.3.text":
    "each visit uses an ephemeral test session with separate credentials for person and caregiver (stored in this browser's localStorage), a fictitious subject and no sign-up. The session expires in 24 h and is deleted with all its data by periodic cleanup; the \"Reset demo\" button deletes the session's own data immediately. The definitive retention policy is still an open decision.",
  "home.privacy.4":
    "No dataset or real human recording is redistributed here; demo samples are synthetic and labelled by the manifest.",
  "home.links.demo": "Open the demo (/demo) →",
  "home.links.benchmark": "View synthetic benchmark (/benchmark)",
  "home.links.spike": "Pose capture (/spike.html)",

  "demo.error.session": "Could not start the test session: {error}",
  "demo.error.restart": "Could not restart: {error}",
  "demo.error.flow": "Synthetic flow failed: {error}",
  "demo.error.manual": "Manual request failed: {error}",
  "demo.confirm.restart": "Restarting the demo deletes all data from this test session. Continue?",
  "demo.title": "Demo",
  "demo.subtitle":
    "Experimental prototype for identifying possible falls and coordinating a response. No real contact is triggered; fictitious and synthetic data.",
  "demo.session.loading": "Starting isolated test session (no name, phone or account)…",
  "demo.session.aria": "Test session",
  "demo.session.title": "Isolated test session",
  "demo.session.details": "Session {session} · fictitious subject {subject} · no personal data · expires at {expires}",
  "demo.reset": "Reset demo",
  "demo.manual": "Ask for help (test, no sensors)",
  "demo.manual.result":
    "Manual request recorded: incident {id} · state {status} · TEST alert (no real contact).",
  "demo.flow.title": "One-click synthetic flow (for recorded demo)",
  "demo.flow.desc":
    "Uses explicitly labelled {mode} evidence: one vision and one IMU in the same window, sent to the real backend to demonstrate fusion and open the incident on the caregiver dashboard. Not real detection or human validation.",
  "demo.flow.step1": "Capture — vision evidence",
  "demo.flow.step2.before": "Fusion — IMU evidence",
  "demo.flow.step2.after": "in the same session/subject and window (fusion-rules-v1)",
  "demo.flow.step3": "Caregiver — opens /care with the incident in CHECK_IN and the fusion timeline",
  "demo.flow.button": "Run one-click SYNTHETIC demo",
  "demo.flow.idle": "Ready to run the synthetic flow.",
  "demo.flow.vision": "1/3 SYNTHETIC capture: sending vision evidence…",
  "demo.flow.fusion": "2/3 Fusion: sending SYNTHETIC IMU evidence…",
  "demo.flow.care": "3/3 Opening the caregiver dashboard…",
  "demo.flow.done": "Flow complete · incident {id} · opening /care…",
  "demo.flow.error": "Flow interrupted: see the error above.",
  "demo.steps.title": "Demo walkthrough",
  "demo.steps.1": "Capture — open pose capture and choose an authorized video or enable the webcam.",
  "demo.steps.2": "Monitor — on /monitor, use the synthetic IMU series and follow sensor coverage.",
  "demo.steps.3": "Caregiver — on /care, do the test check-in, acknowledge the alert and record the resolution.",
  "demo.scenarios.title": "Scenarios",
  "demo.scenario.pose.title": "Pose capture",
  "demo.scenario.pose.text":
    "Authorized video (REPLAY/SYNTHETIC) or webcam (LIVE) with pose estimated locally in the browser.",
  "demo.scenario.imu.title": "IMU monitor and coverage",
  "demo.scenario.imu.text":
    "Replay of the synthetic inertial series, window analysis and per-modality coverage heartbeat.",
  "demo.scenario.care.title": "Caregiver dashboard",
  "demo.scenario.care.text":
    "Coverage, real-time incidents, test check-in, acknowledgement and resolution in the timeline.",
  "demo.scenario.benchmark.title": "Benchmark",
  "demo.scenario.benchmark.text":
    "Reproducible metrics only on original SYNTHETIC scenarios, with denominators and limitations.",
  "demo.note":
    "The public demo uses only fictitious/synthetic data. No dataset or human recording is redistributed here.",

  "care.status.CANDIDATE": "CANDIDATE: possible incident, not yet confirmed",
  "care.status.CHECK_IN": "AWAITING CONFIRMATION from the person (test check-in)",
  "care.status.ALERT_PENDING": "TEST ALERT PENDING",
  "care.status.ALERT_SENT": "TEST ALERT SENT to the dashboard",
  "care.status.RECEIVED": "RECEIVED by the dashboard (technical confirmation)",
  "care.status.ACKNOWLEDGED": "ACKNOWLEDGED by the caregiver (does not mean attendance)",
  "care.status.RESOLVED": "RESOLVED",
  "care.modality.VISION": "Vision (camera)",
  "care.modality.IMU": "Motion (wrist IMU)",
  "care.coverage.AVAILABLE": "AVAILABLE",
  "care.coverage.DEGRADED": "DEGRADED",
  "care.coverage.UNAVAILABLE": "UNAVAILABLE",
  "care.coverage.UNKNOWN": "UNKNOWN",
  "care.confirm.restart": "Restarting the demo deletes all data from this test session. Continue?",
  "care.error.restart": "could not restart: {error}",
  "care.error.action": "Action failed: {error}",
  "care.error.receipt": "failed to confirm receipt: {error}",
  "care.title": "Caregiver dashboard",
  "care.no_session.before": "No demo session in this browser. Open ",
  "care.no_session.link": "the capture spike",
  "care.no_session.after": " to start one.",
  "care.session.aria": "Demo session",
  "care.session.prefix": "Session",
  "care.session.subject": "fictitious subject",
  "care.reset": "Reset demo",
  "care.manual": "Ask for help (test, no sensors)",
  "care.ended":
    "This demo session was ended or expired. Use \"Reset demo\" to start another one.",
  "care.comm.error":
    "Communication unavailable: {detail}. Reconnecting. The data below may be outdated{last}.",
  "care.comm.reconnecting": "reconnecting",
  "care.comm.last": " (last update {time})",
  "care.conn.live": "● Connected in real time",
  "care.conn.connecting": "Connecting…",
  "care.conn.last": " · last signal {time}",
  "care.coverage.title": "Sensor coverage",
  "care.coverage.none":
    "NO COVERAGE: no sensor is observing now. Possible incidents would NOT be detected. Incidents already open remain open.",
  "care.coverage.unknown_desc": "No signal received from this source in this session.",
  "care.coverage.last_signal": "Last signal at {time} · {mode}",
  "care.coverage.reason": " · reason: ",
  "care.coverage.policy":
    "Rules {rules}: degraded after {stale} s without signal, unavailable after {unavailable} s (demo values, not clinical).",
  "care.loading": "Loading…",
  "care.no_incidents.before": "No incident identified in this session. ",
  "care.no_incidents.strong": "This does not mean the person is safe",
  "care.no_incidents.after": ": sensor coverage may be missing.",
  "care.incident.page_link": "Open incident page (full timeline)",
  "care.incident.created": "Created {time}",
  "care.incident.reason": "reason: ",
  "care.incident.rule": "rule ",
  "care.incident.coverage": "Coverage at the time: ",
  "care.incident.delivery": "Alert delivery: ",
  "care.incident.delivery.none": "no alert sent (candidate)",
  "care.incident.resolution": "Resolution reason: ",
  "care.checkin.ok": "I am fine (test)",
  "care.checkin.help": "I need help (test)",
  "care.ack": "Acknowledge alert (not attendance)",
  "care.resolve.placeholder": "Resolution reason (test)",
  "care.resolve.aria": "Resolution reason for incident {id}",
  "care.resolve.button": "Record resolution",
  "care.timeline.show": "Show timeline and evidence",
  "care.timeline.hide": "Hide timeline",
  "care.timeline.evidence": "evidence ",
  "care.timeline.fusion": "fusion (rule ",
  "care.timeline.transition": "transition ",
  "care.timeline.rule": "(rule ",
  "care.timeline.out_of_order": "out of order",
  "care.timeline.delay": "(delay {delay} s)",
  "care.summary.label": "Deterministic summary (not AI)",
  "summary.label": "Deterministic summary (not AI)",
  "summary.limits": "Limits and absences:",
  "summary.omitted": "Summary unavailable right now.",
};

export const MESSAGES: Record<Lang, Dict> = { "pt-BR": ptBR, en };

export function translate(lang: Lang, key: string, vars?: Record<string, string | number>): string {
  const template = MESSAGES[lang][key] ?? MESSAGES["pt-BR"][key] ?? key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? `{${k}}`));
}
