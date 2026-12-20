# Mídia, diagramas e capturas — FallGuard (modo TESTE)

> **Protótipo experimental · modo de teste · não é dispositivo médico · não previne quedas.**
> Sem pessoas, rostos, logos ou personagens de terceiros, depoimentos ou métricas desenhadas.
> As imagens abaixo são geradas por código ou capturadas com Playwright e versionadas em
> `docs/diagrams/` e `docs/screenshots/` (peso baixo; sem vídeos ou fotos pessoais no Git).

## Diagramas (SVG por código)

### Arquitetura

![Arquitetura do FallGuard: navegador com captura local e fila opcional envia evidências por HTTPS same-origin ao backend FastAPI com PostgreSQL; painel do cuidador recebe por SSE; firmware ESP32 e apps Android/Wear são experimentais.](diagrams/architecture.svg)

### Estados de cobertura

![Estados de cobertura por modalidade: UNKNOWN até o primeiro sinal; AVAILABLE com heartbeat recente; DEGRADED após 6 segundos sem sinal; UNAVAILABLE após 12 segundos; NO_COVERAGE quando nenhuma modalidade observa. Ausência de sinal nunca significa segurança.](diagrams/coverage-states.svg)

### Ciclo do incidente

![Ciclo do incidente de teste: evidência candidata ou pedido manual cria CHECK_IN; “preciso de ajuda” ou timeout gera alerta de teste ALERT_SENT; o painel confirma recebimento técnico; o cuidador reconhece (ACKNOWLEDGED, não significa atendimento) e registra resolução com motivo (RESOLVED). “Estou bem” pode encerrar como RESOLVED.](diagrams/incident-lifecycle.svg)

## Capturas (Playwright, 18/12/2026 — atualizadas após a passada de clareza)

Todas as capturas abaixo são de fluxo **SYNTHETIC** (demo de um clique e fixture IMU
sintética autoral), feitas em ambiente local com `VITE_V12_UX=1`. Nenhuma é captura LIVE de
pessoa ou de sensor real; nenhuma contém token, `.env` ou dado pessoal.

### `/demo` — sessão isolada e fluxo SYNTHETIC de um clique

**Rótulo da origem: SYNTHETIC.**

![Tela /demo do FallGuard: sessão de demonstração isolada com sujeito fictício, aviso de modo de teste e botão “Rodar demonstração SYNTHETIC de um clique”.](screenshots/demo.png)

### `/care` — painel do cuidador após o fluxo SYNTHETIC

**Rótulo da origem: SYNTHETIC** (incidente `input:SYNTHETIC`, sem heartbeat v2 nesta sessão).

![Painel do cuidador /care: aviso “SEM COBERTURA”, cobertura por dispositivo v1.2 com agregado NO_COVERAGE e incidente CHECK_IN criado pelo fluxo SYNTHETIC de um clique, com evidência marcada input:SYNTHETIC.](screenshots/care.png)

### `/monitor` — replay IMU com fixture sintética

**Rótulo da origem: SYNTHETIC** (fixture autoral `synthetic-imu-impact.csv`, identificada pelo
manifesto).

![Tela /monitor: replay local da fixture IMU sintética com selo SYNTHETIC, janela analisada pela regra imu-rules-v1 e estado de entrega ao backend.](screenshots/monitor.png)

## Espaço previsto para vídeo e foto da placa (adicionados pelo PO fora do Git)

Os arquivos de vídeo e foto **não** estão neste repositório público. O PO adiciona o vídeo
(narração humana, entrada real) e a foto da placa ESP32-C3 + MPU-6050 por fora do Git e pode
referenciá-los aqui ou na submissão. A página não quebra se os arquivos estiverem ausentes:
os textos alternativos abaixo permanecem legíveis e não há `<img>` apontando para arquivo
inexistente.

- **Vídeo da demo:** [PREENCHER PELO PO: link externo do vídeo] — texto alternativo:
  “Vídeo de demonstração do FallGuard — protótipo experimental em modo de teste; sem
  validação clínica; entrada real e fluxo SYNTHETIC identificados em tela.”
- **Foto da placa ESP32-C3 + MPU-6050:** [PREENCHER PELO PO: link externo da foto] — texto
  alternativo: “Placa experimental ESP32-C3 com sensor MPU-6050 ligada para o protótipo
  FallGuard; montagem de bancada, não validada como dispositivo médico.”

## Modo avaliação (rc9)

A Home e a `/demo` passam a mostrar o botão “Entrar como cuidador de demonstração” e o menu de testes rápidos (LIVE/REPLAY/SYNTHETIC) quando `VITE_V12_UX=1`; o `/care` ganha “Parear celular” com QR/link que abre `/capture.html` já preenchida (token só no fragmento, apagado no carregamento). As capturas acima continuam sendo do fluxo **SYNTHETIC**; nenhuma captura LIVE de pessoa/sensor real é versionada.

## Fluxo rc10

A Home passou a ser linear (âncoras “Como funciona”, “Teste em 1 minuto” e “Segurança”; dois papéis: cuidador e pessoa monitorada) e o cabeçalho fixo mostra a sessão atual. As capturas SYNTHETIC existentes continuam válidas como referência de tela; nenhuma foto/vídeo real é versionado.

## Landing e modal Sensor (rc11, 18/12/2026)

Capturas locais com `VITE_V12_UX=1` (fluxo/landing; nenhuma pessoa real, nenhum dado pessoal):

![Landing v1.2 no desktop: menu curto, promessa honesta, botão Entrar na plataforma e ilustração de esqueleto de pontos.](screenshots/landing-desktop.png)

![Landing v1.2 no celular (390 px): menu curto e botão Entrar na plataforma.](screenshots/landing-mobile.png)

![Modal Sensor no /care: título “Sem sensor por perto? Simule no celular”, QR e link de pareamento.](screenshots/care-sensor-modal.png)

## Posicionamento (18/12/2026)

A landing abre pelo problema da lacuna (“Detectores de queda falham em silêncio.”), inclui “Por que mais um?” e FAQ com dois DOIs como contexto do problema (Fleming & Brayne, BMJ 2008; Nyman & Victor, Ageing & Society 2012), deixando explícito que o FallGuard não foi validado clinicamente. O roteiro do vídeo (`DEMO_SCRIPT.md`) tem como momento central desligar a placa ao vivo e o painel ir de Disponível → Degradado → Sem cobertura (C06/C07, LIVE), seguido do ciclo do alerta. As capturas em `docs/screenshots/` são esquemas e telas SYNTHETIC, sem pessoas reais.

> Comparações lado a lado com a página de referência foram mantidas apenas fora do Git (`~/fallguard-artifacts/landing-ref-etapa1/`); o repositório guarda só prints do FallGuard.

## Identidade FallGuard na landing (etapa 3)

Tokens de cor da landing trocados para a identidade FallGuard (verde-petróleo, âmbar só atenção, vermelho só alerta/sem cobertura); prints atualizados em `docs/screenshots/landing-desktop.png` e `landing-mobile.png`. Comparações com a página de referência permanecem só fora do Git.

## Plataforma v1.2 (rc13)

Prints do FallGuard (dados de teste, nenhuma imagem de referência):

![Diário da pessoa acompanhada no desktop, sem alerta.](screenshots/platform-care-desktop.png)

![Diário no celular (390 px), sem alerta.](screenshots/platform-care-mobile.png)

![Diário no desktop com alerta em andamento.](screenshots/platform-care-alert-desktop.png)

![Diário no celular (390 px) com alerta em andamento.](screenshots/platform-care-alert-mobile.png)

![Página de sensores com cartões por aparelho.](screenshots/platform-sensors-desktop.png)

![Página de incidente com ciclo recebido → reconhecido → resolvido.](screenshots/platform-incident-desktop.png)


## v1.2 rc14 — validade da sessão a partir de `expires_at`

Capturas do FallGuard (dados de teste, sem pessoa real): chip do cuidador e modal Sensor mostrando “Válida até <data/hora>”.

![Chip do cuidador com a validade da sessão.](screenshots/rc14-validade-chip.png)

![Modal Sensor com a validade da sessão.](screenshots/rc14-validade-modal.png)

## v1.2 rc15 — atividade e mobilidade (experimental)

Capturas do Diário com dados **SYNTHETIC** gerados pela própria captura web (caminhada simulada), sem pessoa real:

![Diário com o cartão Atividade e mobilidade (experimental) no desktop.](screenshots/rc15-mobilidade-desktop.png)

![Diário com o cartão Atividade e mobilidade (experimental) no celular (390 px).](screenshots/rc15-mobilidade-mobile.png)

## v1.2 rc16 — aviso ao cuidador fora da tela

Capturas do FallGuard com dados de teste (canal **SIMULADO** — nenhum envio real), sem pessoa real:

![Diário com alerta ativo e status do aviso fora da tela (simulado, enviado).](screenshots/rc16-aviso-diario.png)

![Diário no celular (390 px) com o status do aviso fora da tela.](screenshots/rc16-aviso-diario-mobile.png)

![Página do incidente com o status do aviso no topo.](screenshots/rc16-aviso-incidente.png)
## v1.2 rc17 — câmera ambiente e timeline v2

Capturas do FallGuard com câmera **fake** do Chromium (sem pessoa) e dados **SYNTHETIC** de teste, sem pessoa real:

![Câmera ambiente no /spike.html com cômodo "Sala", indicador de câmera ativa e status v2.](screenshots/rc17-camera-ambiente.png)

![Página de Sensores com o cartão "Câmera — Sala".](screenshots/rc17-sensores-camera.png)

![Timeline do incidente com evidências v2 (Câmera — Sala e Celular) e "Sinais combinados".](screenshots/rc17-incidente-timeline.png)

## v1.2 rc20 — imagens ilustrativas da landing (geradas por IA pelo PO)

As 10 imagens da landing (`web/public/images/landing/`, AVIF + WebP com variantes `-sm`)
foram **geradas por IA pelo PO** em 19/12/2026 e entregues no pacote
`fallguard_visual_assets.zip`; somente os `production_assets/images/landing/*.webp|*.avif`
foram copiados para o repositório (masters e `.md` do pacote não foram commitados; o PO
informa que os arquivos não têm EXIF). São imagens **ilustrativas** de cenários fictícios,
não fotos de pessoas reais e não comprovam uso real nem validação clínica; `how2`/`how3`
são visualizações conceituais. Mapa slot→arquivo: `production_assets/asset-manifest.json`
(01 hero; 02–05 Como funciona; 06–10 Casos de uso), reproduzido em `web/src/landing/images.ts`.
A imagem da escada (`how1`) mantém o selo “experimental” e o caso 3 (relógio fora do pulso)
indica “Relógio inteligente em teste”. Mesma origem (CSP `img-src 'self'`), sem CDN.


## v1.2 rc20 — simplificação visual e imagens ilustrativas

Capturas do FallGuard com dados de teste (sem pessoa real); imagens da landing são ilustrações
geradas por IA pelo PO:

![Landing com imagens ilustrativas de IA no desktop.](screenshots/rc20-landing-desktop.png)

![Landing com imagens ilustrativas de IA no celular (390 px).](screenshots/rc20-landing-mobile.png)

![Diário da Dona Lúcia sem alerta no desktop.](screenshots/rc20-care-sem-alerta-desktop.png)

![Diário da Dona Lúcia sem alerta no celular (390 px).](screenshots/rc20-care-sem-alerta-mobile.png)

![Diário da Dona Lúcia com alerta em andamento no desktop.](screenshots/rc20-care-com-alerta-desktop.png)

![Diário da Dona Lúcia com alerta em andamento no celular (390 px).](screenshots/rc20-care-com-alerta-mobile.png)

![Tela simples de captura no celular (390 px).](screenshots/rc20-capture-mobile.png)


## v1.2 rc21 — landing visível por padrão e "Como funciona" sincronizado

Capturas da landing em 1920 px e 2560 px (imagens ilustrativas geradas por IA pelo PO; sem pessoa real):

![Landing em 1920 px com seções visíveis e "Como funciona" sincronizado.](screenshots/rc21-landing-1920.png)

![Landing em 2560 px com seções visíveis e "Como funciona" sincronizado.](screenshots/rc21-landing-2560.png)

## v1.2 rc23 — plataforma portada (Diário + Insights)

Capturas do FallGuard em 1920 px e 390 px (dados de teste; sem pessoa real):

![Diário da Dona Lúcia em 1920 px.](screenshots/rc23-care-1920.png)

![Diário da Dona Lúcia em 390 px.](screenshots/rc23-care-390.png)

![Insights da Dona Lúcia em 1920 px.](screenshots/rc23-insights-1920.png)

![Insights da Dona Lúcia em 390 px.](screenshots/rc23-insights-390.png)

![Captura de movimento em 1920 px.](screenshots/rc23-capture-1920.png)

![Captura de movimento em 390 px.](screenshots/rc23-capture-390.png)

## v1.2 rc24 — polimento final

Capturas do FallGuard em 1920 px e 390 px (dados de teste; sem pessoa real):

![Incidente com título humano e linha do tempo humana em 1920 px.](screenshots/rc24-incident-1920.png)

![Incidente em 390 px.](screenshots/rc24-incident-390.png)

![Câmera ambiente simples em 1920 px.](screenshots/rc24-spike-1920.png)

![Câmera ambiente simples em 390 px.](screenshots/rc24-spike-390.png)

![Insights em 1920 px.](screenshots/rc24-insights-1920.png)

![Insights em 390 px.](screenshots/rc24-insights-390.png)

![Diário em 1920 px.](screenshots/rc24-care-1920.png)

![Diário em 390 px.](screenshots/rc24-care-390.png)

## v1.2 rc26 — nova narrativa da home (história antes da tecnologia)

Capturas da landing com os textos novos (imagens ilustrativas geradas por IA pelo PO; sem pessoa real):

![Landing rc26 em 1280 px.](screenshots/rc26-landing-1280.png)

![Landing rc26 em 1920 px.](screenshots/rc26-landing-1920.png)

![Landing rc26 em 2560 px.](screenshots/rc26-landing-2560.png)

![Landing rc26 no celular (390 px).](screenshots/rc26-landing-390.png)

## v1.2 rc27 — /benchmark no visual da plataforma (1280 e 390)

![Benchmark rc27 em 1280 px.](screenshots/rc27-benchmark-1280.png)

![Benchmark rc27 no celular (390 px).](screenshots/rc27-benchmark-390.png)

## v1.2 rc28 — auditoria: carregamento do /care e consistência dos Insights (1280 px)

![Carregando… no /care antes da primeira resposta.](screenshots/rc28-care-loading-1280.png)

![Insights com 3 quedas (LIVE/SYNTHETIC/REPLAY) e 1 pedido de ajuda, totais/origem/gráfico coerentes.](screenshots/rc28-insights-1280.png)

## v1.2 rc29 — personagem da demonstração: Dona Cleusa (1280 px)

![Diário da Dona Cleusa no /care.](screenshots/rc29-care-1280.png)

## v1.2 rc30 — agentes determinísticos visíveis (1280 e 390 px)

![Incidente com "Como o FallGuard decidiu" aberto em 1280 px.](screenshots/rc30-incident-agents-1280.png)

![Incidente com "Como o FallGuard decidiu" aberto no celular (390 px).](screenshots/rc30-incident-agents-390.png)

![Insights com "O que os agentes fizeram nesta semana" em 1280 px.](screenshots/rc30-insights-1280.png)

![Insights no celular (390 px).](screenshots/rc30-insights-390.png)

## v1.2 rc31 — camada técnica: home e /technology (1280 e 390 px)

![Home com "A inteligência por trás do cuidado" e faixa "Construído para ser verificável" em 1280 px.](screenshots/rc31-home-intel-1280.png)

![Home no celular (390 px).](screenshots/rc31-home-intel-390.png)

![/technology em 1280 px.](screenshots/rc31-technology-1280.png)

![/technology no celular (390 px).](screenshots/rc31-technology-390.png)

## v1.2 rc35 — chip de aparelhos no cabeçalho (1280 e 390 px)

Capturas do FallGuard com dados de teste (heartbeat v2 sintético; sem pessoa real):

![Cabeçalho com Placa, Celular e Relógio ativos e pontos verdes em 1280 px.](screenshots/rc35-care-active-1280.png)

![Cabeçalho no celular (390 px) com os ícones e pontos dos aparelhos ativos.](screenshots/rc35-care-active-390.png)

![Aparelhos parados: pontos cinza e selo âmbar "Sem cobertura" em 1280 px.](screenshots/rc35-care-no-coverage-1280.png)

![Aparelhos parados no celular (390 px): ícones com pontos cinza e selo âmbar "Sem cobertura".](screenshots/rc35-care-no-coverage-390.png)

## v1.2 rc36 — chip de Sensores por tipo e legibilidade ativo/inativo (1280, 1440, 1920 e 390 px)

Capturas do FallGuard com dados de teste (heartbeat v2 sintético; sem pessoa real): dois celulares
(um ativo, um inativo), relógio inativo e câmera ativa.

![Chip por tipo em 1280 px: ícones e pontos (Celular ativo, Relógio vazado, Câmera ativo).](screenshots/rc36-care-1280.png)

![Chip por tipo em 1440 px: "Celular ×2", "Relógio" e "Câmera" com nomes e pontos.](screenshots/rc36-care-1440.png)

![Chip por tipo em 1920 px: "Celular ×2", "Relógio" e "Câmera" com nomes e pontos.](screenshots/rc36-care-1920.png)

![Chip por tipo no celular (390 px): somente os pontos.](screenshots/rc36-care-390.png)

## v1.2 rc37 — manual do usuário visual (/manual, 1280 e 390 px)

Capturas do manual em PT com dados de teste; as imagens internas (WebP, ≤300 KB) ficam em
`web/public/manual/` e são regeneradas por `npm run manual:shots` (QR de exemplo inválido; sem
token). A tela do app Android é uma ilustração declarada, não uma captura real.

![Manual do usuário em 1280 px com índice, seções, diagramas e prints anotados.](screenshots/rc37-manual-1280.png)

![Manual do usuário no celular (390 px) com lista numerada abaixo dos prints.](screenshots/rc37-manual-390.png)
