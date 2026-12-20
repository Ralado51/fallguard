# Decisão oficial do Product Owner — FallGuard v1.2

Registro integral da decisão do PO recebida em 17/12/2026. Este documento é a autoridade
para o trabalho da v1.2. O PRD v1.1 (`docs/PRD.md`) permanece **intacto** como baseline
histórica; o rascunho da v1.2 está em `docs/PRD_v1.2.md`.

## Decisão

> DECISÃO OFICIAL DO PO — FallGuard v1.2 (leia docs/PO_DECISION_v1.2.md depois de criá-lo com o texto abaixo; o texto integral da decisão está no arquivo que o PO colou).

### Regras desta execução

- O PRD v1.1 (docs/PRD.md) fica INTACTO como baseline histórica. Crie docs/PRD_v1.2.md. Esta é a única exceção autorizada ao CLAUDE.md sobre o PRD; não edite o v1.1.
- Não edite CLAUDE.md: proponha as mudanças necessárias (v1.2 como fonte para o trabalho novo) em docs/QUESTIONS_FOR_PO.md.
- Commits locais e push SOMENTE em branches de desenvolvimento. NÃO faça merge na main nem deploy de produção (exigem aprovação do PO). Se o push de branches não for desejado, pare e pergunte.
- Peça aprovação ao PO antes de: dados pessoais reais (localização), decisões de segurança, custos não autorizados, provedores externos pagos, operações irreversíveis. Prepare o código atrás de feature flag desligada e registre a pergunta.
- Nada de LLM no caminho crítico de segurança. LLM (Gemini) não controla incidentes, não cancela alertas, não diagnostica. Chave só no servidor, nunca em arquivo versionado, log ou chat.
- Nada de quedas humanas provocadas. Não declare prevenção, eficácia clínica nem superioridade. Não invente altitude, localização, sensores nem métricas. Rotule toda entrada LIVE/REPLAY/SYNTHETIC, com proveniência separada (fixture sintética, dataset licenciado, entrada física).
- Toda funcionalidade nova atrás de flag e isolável; nenhum P0 pode regredir (suíte completa v1.1 verde em cada integração). Não invente consumo, velocidade ou desempenho dos agentes.

### Passo 0 (você, antes de tudo)

1. git tag v1.1-stable em aa89b03 (a baseline estável). Não mova esta tag.
2. Crie docs/PO_DECISION_v1.2.md com a decisão do PO e docs/PRD_v1.2.md (rascunho) com: princípios, matriz de capacidades por dispositivo, arquitetura, RF31+ com critérios de aceite, estratégia de validação, riscos, plano por frentes. Use a proposta do assistente (resumo abaixo).
3. Congele CONTRATOS COMPARTILHADOS antes de abrir as frentes, em contracts/v1.2/*.json + testes de contrato: envelope de evidência v2 (device_id, device_kind, body_position, clock_sync/clock_state, capabilities, sampling_effective_hz, quality, provenance, idempotência por (session_id, event_id)); eventos STAIR_CANDIDATE, STUMBLE_CANDIDATE, GAIT_WINDOW_SUMMARY, ACTIVITY_SEGMENT; capacidade/cobertura por dispositivo+sensor+posição; contrato do resumo LLM (entrada só de fatos estruturados com referências de evidência; saída validada). Defina dono de diretório por frente para evitar conflito.
4. Crie branches/worktrees isolados (git worktree add ../fg-<frente> -b feat/<frente>) a partir de v1.1-stable e uma branch integration/v1.2. Registre dependências e critérios de integração em docs/V12_PLAN.md.

### Frentes paralelas

Cada uma com agente/sessão especializada, relatório de evidências verificáveis; tarefas dependentes de dispositivo físico ficam prontas e marcadas HV, sem bloquear as demais.

1. **Android Mobile (android/):** app Kotlin que lê acelerômetro/giroscópio (e barômetro se existir) do Galaxy, envia o envelope v2 por HTTPS com heartbeat, fila local idempotente, coleta com foreground service; fixtures e testes unitários; build documentado (JDK/Android SDK). Se não compilar no ambiente, diga "não compilado".
2. **Wear OS (wear/):** app Kotlin para o Galaxy Watch via SensorManager (sem Samsung Health Sensor SDK, que exige parceria); envio direto à rede ou via celular; evento nativo de queda via Health Services como evidência rotulada "algoritmo do relógio, não do FallGuard"; posição corporal = pulso; limites de bateria e segundo plano documentados.
3. **Firmware ESP32 (firmware/):** compilar PlatformIO, ligar ao contrato v2, NTP/clock_state, TLS, heartbeat, botões, buzzer; roteiro de bancada para o PO (I2C 0x68, SDA/SCL, sem GPIO8/9). Marque tudo NÃO TESTADO até HV-09.
4. **Arquitetura multiagente e fusão (backend/app/agents/):** agentes determinísticos orientados a eventos no mesmo processo FastAPI (sem microserviços): assinatura de eventos, memória compartilhada de evidências (Postgres), idempotência, rastreabilidade (regra+versão na timeline), controle de qualidade, sinais ausentes, identificação de dispositivo/posição, sincronização temporal, prevenção de contagem duplicada de atividades; fusion-rules-v2 pulso+tronco; cobertura adaptativa por dispositivo, sensor e posição. Backend v1.1 intacto atrás de flag.
5. **Inteligência de mobilidade (backend/app/mobility/ + web):** passos, cadência, regularidade da marcha, oscilações, candidatos de tropeço, escadas (acelerômetro+barômetro quando houver), atividade/inatividade, referência individual e tendências. Tudo "candidato/experimental"; sem rótulo clínico. Validar offline com fixtures SINTÉTICAS e UCI HAR (confirme a licença na fonte oficial e registre em DATASET_CANDIDATES.md antes de usar; baixar dataset para fora do Git). Verifique disponibilidade e licença do FallAllD antes de qualquer uso (há indício de que arquivos de um registro do IEEE DataPort saíram do ar em 03/03/2026).
6. **Geointeligência e rotas (backend/app/geo/):** localização OPCIONAL, atrás de flag, com consentimento explícito e política de retenção separada; comparação de trajetos por distância, inclinação e escadas mapeadas. Proponha fontes de mapa/elevação com licença e custo e peça aprovação do PO antes de qualquer provedor externo ou dado real; até lá, use fixtures SINTÉTICAS. Sem localização contínua por padrão.
7. **LLM e experiência do usuário:** Gemini opcional (Q1(b) autorizada): feature flag, limites de consumo/custo, timeout, validação de saída, referências de evidência, fallback determinístico, política explícita dos dados enviados (só fatos estruturados de sessões de demonstração, sem nome/vídeo). Rótulo "gerado por IA". UX: cobertura por dispositivo, linha do tempo, tendências, tudo pt-BR e EN.
8. **QA, segurança e auditoria independente:** agente que NÃO escreve código de feature; revisa contratos, flags, privacidade, regressão P0, claims proibidos (clínico/eficácia), segredos; roda a suíte completa da v1.1 em cada integração; relatório em docs/audit/. Durante auditoria, ele não altera arquivos de feature.

### Integração e entrega

- Até 19/12 integre em integration/v1.2 com regressão completa; reserve tempo para validação e submissão. Cada frente entrega: commits na branch, testes, e um relatório curto com "o que foi verificado / o que não foi".
- Proteção: a versão submetida continua sendo v1.1-stable (+ flags desligadas) até o PO aprovar o merge/deploy.
- Atualize TRACEABILITY (novos RF31–RF38, nível máximo 4 sem validação humana), LIMITATIONS e HUMAN_VALIDATION_BACKLOG (HVs novos: celular, relógio, placa, escadas, rotas). Não coloque no repositório prints, vídeos, datasets, chaves, .env nem dados pessoais.

### Resumo da proposta (entrada para o PRD v1.2)

Fase A celular como fonte IMU LIVE por HTTPS fundida com a webcam; Fase B ESP32-C3+MPU6050; Fase C Wear OS; D escadas/marcha em replay (UCI HAR CC BY 4.0, confirmar na fonte); E perfil longitudinal. RF31 celular IMU LIVE; RF32 fusão multissensor; RF33 adaptação a qualquer combinação; RF34 escadas candidato; RF35 marcha candidato; RF36 perfil individual; RF37 Wear OS; RF38 LLM de contexto. Referências: acelerômetro do relógio via SensorManager; barômetro não está na lista de sensores web do Chrome; harmonic ratio do tronco (AUC 0,81 em 73 idosos) e marcha em vida diária são medidas candidatas, sem alegação preditiva.


## Decisão do PO — 18/12/2026: posicionamento da demonstração (v1.2)

O FallGuard **não** se posiciona como “mais um detector de queda”. Posicionamento oficial:

> Detectores de queda falham em silêncio (fora do corpo, sem bateria, sem sinal). O FallGuard
> mostra ao cuidador quando ninguém está sendo observado e fecha o ciclo com uma pessoa.

- Nenhuma afirmação de detecção superior, prevenção ou validação clínica.
- A landing (`/` com `VITE_V12_UX=1`) abre pelo problema da lacuna, inclui “Por que mais um?”
  (mostra quando não vigia; usa o que já existe em casa; fecha o ciclo com uma pessoa) e uma
  pergunta no FAQ com contexto do problema (não como prova do FallGuard):
  - Fleming & Brayne, BMJ 2008;337:a2227 (doi:10.1136/bmj.a2227): entre pessoas >90 anos que
    caíram, 80% não conseguiram se levantar em ao menos uma queda e 30% ficaram no chão 1 h ou
    mais; adesão a alarmes é baixa.
  - Nyman & Victor, Ageing & Society 2012 (doi:10.1017/S0144686X12000803): 6% de 3.091 idosos
    na Inglaterra relataram usar alarme pessoal.
  O texto deixa explícito que esses números descrevem o problema e que o FallGuard não foi
  validado clinicamente.
- Momento central do vídeo: desligar a placa ao vivo e o painel ir de Disponível → Degradado →
  Sem cobertura (C06/C07, LIVE), depois o ciclo do alerta.


## Decisão do PO — 18/12/2026: apresentação em 4 camadas

O FallGuard é apresentado em **4 camadas, nesta ordem e com estes nomes**:

1. **Pessoa acompanhada** — Galaxy + Watch + FallGuard Edge (FallGuard Edge = placa ESP32-C3 + GY-521)
2. **Fusão multimodal** — Visão + movimento + contexto
3. **FallGuard Intelligence** — Mobilidade, tendências e incidentes
4. **Cuidador** — Informações compreensíveis e evidências rastreáveis

Selos de estado por item (conforme evidência real do `TRACEABILITY.md`): Galaxy = LIVE; FallGuard Edge =
LIVE (sinal de vida/cobertura); Watch = em teste; Visão = LIVE (câmera, só pontos do corpo); movimento =
LIVE; contexto = experimental; Mobilidade e tendências = sintético · experimental; Incidentes = LIVE;
Cuidador = LIVE. Legenda única: “LIVE = funcionou com aparelho real · em teste / experimental / sintético =
ainda não validado em uso real”. O nome humano do dispositivo passa a ser **FallGuard Edge** (detalhes
técnicos mantêm ESP32-C3 + GY-521).

Etapa 3 da landing (mesmo branch): tokens de cor trocados para a identidade FallGuard — verde-petróleo como
cor principal (mesma família do cabeçalho do /care), fundo claro neutro, âmbar só para estados de atenção e
vermelho só para sem cobertura/alerta; nenhum roxo da referência; fontes atuais mantidas; placeholders cinza.


## Decisão do PO — 19/12/2026: avisos ao cuidador fora da tela (rc16) e câmera ambiente (rc17)

Aprovadas duas frentes em paralelo, em branches separadas a partir da `main`, sem merge e sem
deploy, sem alterar limites de requisição, segurança de token, limiares do detector,
contratos de evidência nem a v1.1. Nada sintético pode ser apresentado como real.

### Frente 1 — `feat/v12-notify` (tag `v1.2-rc16`)

Avisar o cuidador fora da tela quando um incidente abrir (pedido de ajuda — inclusive botão da
FallGuard Edge —, possível queda, check-in). Camada de notificação no backend com adaptadores
`SIMULATED` (padrão), `EMAIL_SMTP` (canal ativo da demo: `FG_NOTIFY_EMAIL=0/1`,
`FG_SMTP_HOST`, `FG_SMTP_PORT` 587 STARTTLS, `FG_SMTP_USER`, `FG_SMTP_PASSWORD` segredo,
`FG_NOTIFY_EMAIL_TO`) e `WHATSAPP_META` (atrás de `FG_NOTIFY_WHATSAPP=0`, rotulado “em
homologação”: `FG_WA_TOKEN`, `FG_WA_PHONE_NUMBER_ID`, `FG_NOTIFY_WHATSAPP_TO`,
`FG_WA_API_VERSION` padrão `v21.0`). Assunto de e-mail `FallGuard (TESTE): <tipo> às <hh:mm>`,
corpo PT com sensores em nome humano, link para `/incidents/{id}` sem token de sessão e
“Protótipo, não aciona emergência”; sem localização nem dados pessoais.

Evidência do PO sobre WhatsApp: envio aceito pela API, mas status `failed` com erro 130497
“Business account is restricted from messaging users in this country” para destinatário no
Brasil com número de teste da Meta. Tratar 130497 como falha com motivo humano e documentar
que entrega ao Brasil exige número próprio e conta empresarial verificada.

Segredos só no ambiente do servidor; nunca em repositório, logs, front, respostas da API ou
`repr`. Destinatários mascarados na UI e nos logs. Variáveis repassadas só ao backend v1.2 via
`deploy/v12/docker-compose.v12.yml` (v1.1 sem nada, conferido com `docker compose config`).
Envio assíncrono, timeout curto, sem bloquear a criação do incidente. Idempotência: um aviso por
incidente por destinatário por canal; reenvio de evidência não duplica. Status do aviso separado
do ciclo do incidente (na fila / enviado / falhou + motivo humano), por canal e destinatário;
componente próprio `NotificationStatus` inserido com uma linha no alerta ativo do Diário e no
topo do incidente. “Enviado” nunca vira “recebido” nem “reconhecido”. Testes com adaptadores
falsos e SMTP/HTTP mockados, sem envio real.

### Frente 2 — `feat/v12-ambient-camera` (tag `v1.2-rc17`)

Sem RTSP/ONVIF, sem gateway novo, sem contrato novo; não tocar em `backend/app/notify*` nem
nos arquivos de notificação da Frente 1. `/spike.html` vira “Câmera ambiente”: instrução para
apoiar o celular/notebook num ponto fixo voltado à área de circulação (a pessoa não opera
nada), campo opcional “Cômodo” (Sala, Quarto…) usado como nome humano, pareamento pelo mesmo
QR/link do `SensorModal`. Mantendo o caminho v1 (v1.1), emitir também heartbeat v2
(`WEBCAM`, `FULL_BODY`, capability `POSE`/`CAMERA`) e envelope v2 `VISION`
(`POSSIBLE_POSTURE_TRANSITION`, qualidade, proveniência LIVE/REPLAY) em `/v1/v2/evidence`,
gateado por `VITE_V12_UX=1`, para a câmera aparecer em Sensores como “Câmera — <cômodo>”.
Indicador visível “Câmera ativa · só pontos do corpo · nenhum vídeo sai do aparelho”.
Timeline do incidente (`PlatformIncidentPage` e `IncidentPage`): ramo `V2_EVIDENCE` com fonte
humana, kind, `InputModeBadge` e qualidade (nunca “Transição ∅ →”); linha “Sensores deste
incidente”; `FUSION` v1/v2 como “Sinais combinados: <fontes>”. E2E com câmera fake pareada por
link → aparece em Sensores → evidência VISION v2 + impacto SYNTHETIC do celular na mesma sessão
→ incidente com as duas fontes e FUSION na timeline. RTSP/ONVIF, múltiplas câmeras e política de
câmera ambiente ficam como trabalho futuro documentado.

### Entrega

Regressão completa (backend flags 0/1, tsc, oxlint, Vitest, Playwright flags 0/1), prints só do
FallGuard, `TRACEABILITY.md` e `HUMAN_VALIDATION_BACKLOG.md` atualizados, relatório com
evidências e o que ficou sem verificar. Ao terminar, parar e aguardar o PO.


### Adendo rc16 — SMTP validado no servidor (19/12/2026)

Configuração validada pelo PO no servidor: `smtp.hostinger.com` porta 465 com SSL implícito
(`SMTP_SSL`), usuário do domínio `jjnetwork.com.br`; envio real comprovado pelo PO. O adaptador
`EMAIL_SMTP` deve suportar `FG_SMTP_PORT=465` (SSL implícito) e `587` (STARTTLS), escolhendo
pelo número da porta ou por `FG_SMTP_TLS=ssl|starttls`. Remetente = `FG_SMTP_USER` (ou
`FG_NOTIFY_EMAIL_FROM` se definido).
## Decisão do PO — 19/12/2026: câmera ambiente (rc17)

Aprovada a frente `feat/v12-ambient-camera` (tag `v1.2-rc17`) em paralelo à `feat/v12-notify`,
sem merge e sem deploy. `/spike.html` vira “Câmera ambiente” com instrução de ponto fixo,
campo opcional “Cômodo”, pareamento pelo mesmo QR/link do `SensorModal` e indicador “Câmera
ativa · só pontos do corpo · nenhum vídeo sai do aparelho”; mantém o caminho v1 (v1.1) e,
gateado por `VITE_V12_UX=1`, emite heartbeat v2 (`WEBCAM`, `FULL_BODY`, `POSE`/`CAMERA`) e
envelope v2 `VISION` (`POSSIBLE_POSTURE_TRANSITION`, qualidade, proveniência LIVE/REPLAY) para
aparecer em Sensores como “Câmera — <cômodo>”. Timeline (`PlatformIncidentPage` e
`IncidentPage`) com `V2_EVIDENCE`, “Sensores deste incidente” e `FUSION` como “Sinais
combinados: <fontes>”; E2E com câmera fake pareada por link, VISION v2 + impacto SYNTHETIC do
celular e FUSION na timeline. RTSP/ONVIF, múltiplas câmeras e política de câmera ambiente
ficam como trabalho futuro documentado. Sem tocar em `backend/app/notify*`.


### Adendo rc19 — fuso dos avisos e link sem sessão (19/12/2026)

Exceção de backend autorizada no rc19: o horário dos avisos (assunto e corpo do e-mail e de
qualquer canal) deve usar o fuso `FG_NOTIFY_TZ` (padrão `America/Sao_Paulo`), não UTC — ex.:
incidente às 15:38Z aparece “12:38”. O link `/incidents/{id}` aberto fora do navegador que tem
a sessão (ex.: celular a partir do e-mail) deve mostrar uma tela humana (“Abra este alerta no
aparelho do cuidador ou entre na sessão de demonstração”) em vez de erro ou página vazia; não
expor token no link.

## Adendo rc34 — decisões do PO de 19 e 20/12/2026 (PRD v1.3)

Registro das decisões consolidadas em `docs/PRD_v1.3.md` (20/12/2026), seção “Decisões do PO
(19 e 20/12/2026)”. O PRD v1.3 é a fonte do estado do produto em 20/12/2026; o PRD v1.1 e o
PRD v1.2 permanecem intactos como baseline e referência técnica.

| Data | Decisão | Release |
| --- | --- | --- |
| 19/12 | v1.2 é a versão principal; v1.1 fica como baseline estável e não é alterada | — |
| 19/12 | Avisos fora da tela por e-mail (SMTP Hostinger) e WhatsApp (sandbox 360dialog); Meta, Twilio e Nvoip descartados | rc16–rc25 |
| 19/12 | Sessões de demonstração da v1.2 duram 30 dias | rc14 |
| 19/12 | Interface sem marcas de terceiros (“Smartphone”, “Relógio inteligente”) | brand-neutral |
| 19/12 | Home conta a história da Cleusa antes da tecnologia; privacidade com o texto literal do PO | rc26 |
| 20/12 | Benchmark no visual novo; /demo e /monitor fora do caminho do usuário, acessíveis por URL | rc27 |
| 20/12 | Correções da auditoria: sem “0 alertas” durante o carregamento, Insights coerente, sem códigos crus | rc28 |
| 20/12 | Selos LIVE/SYNTHETIC/REPLAY continuam na interface, com texto humano ao lado | rc28 |
| 20/12 | A personagem da demonstração passa a ser a Dona Cleusa (Ms. Cleusa em inglês) | rc29 |
| 20/12 | Agentes visíveis: “Como o FallGuard decidiu”, seção de inteligência na home, faixa verificável e página /technology sem citar IA | rc30–rc31 |
| 20/12 | App Android pareia lendo o QR do painel e tem o logo | rc32 |
| 20/12 | Relógio recebe a sessão do celular pelo Data Layer | rc33 |
| 20/12 | Mobilidade pelos apps nativos fica fora; demonstrada só pelo navegador | — |
| 20/12 | Congelamento de código às 14:47, definido pelo PO | — |
