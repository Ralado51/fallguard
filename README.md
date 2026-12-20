# FallGuard Intelligence — experimental prototype

> **English translation of the Portuguese original; the Portuguese version is the reference. Not reviewed by a native speaker.**

> **Warning:** experimental prototype for detecting possible falls and coordinating response.
> Not a medical device, does not prevent falls, does not trigger real emergency services and
> has no clinical validation. Everything runs in **test mode**. Product state on 20/12/2026:
> [docs/PRD_v1.3.md](docs/PRD_v1.3.md) (official source, in Portuguese); technical reference:
> [docs/PRD_v1.2.md](docs/PRD_v1.2.md) and [docs/PO_DECISION_v1.2.md](docs/PO_DECISION_v1.2.md);
> [docs/PRD.md](docs/PRD.md) v1.1 remains the historical baseline.

**Official site:** <https://fallguard-v12.jjnetwork.com.br> · **Demo video:** [link do vídeo]

**Why FallGuard.** Cleusa is 73 and lives alone; she is Raquel's mother, from the team, and
authorized her story to be told. The question that motivated FallGuard: if she falls and
cannot reach her phone, how will the family know? Cleusa did not use the prototype; the
demonstration carries her name and uses records from tests run by the team.

**Proposal:** combine signals from several devices (phone in the browser and Android app,
ambient camera, FallGuard Edge board, Wear OS watch), show coverage and when monitoring
stops, explain each decision, and close the loop with a person through email and WhatsApp
alerts and a cycle of received ≠ seen ≠ resolved. The ambient camera processes pose locally;
no image is sent to the server.

**Official links:** [site](https://fallguard-v12.jjnetwork.com.br) · video [link do vídeo] ·
[PRD v1.3](docs/PRD_v1.3.md) · [traceability](docs/TRACEABILITY.md) ·
[human validation backlog](docs/HUMAN_VALIDATION_BACKLOG.md) · [limitations](docs/LIMITATIONS.md)
(English summary: [docs/LIMITATIONS.en.md](docs/LIMITATIONS.en.md)).

**Honest status:** requirement-by-requirement status, files and tests are in
[docs/TRACEABILITY.md](docs/TRACEABILITY.md); human validations still pending are in
[docs/HUMAN_VALIDATION_BACKLOG.md](docs/HUMAN_VALIDATION_BACKLOG.md). Gates G0 and G1 are
**not approved**. No dataset is approved or downloaded; automated tests use authorial
**SYNTHETIC** fixtures or a **fake** camera. The ESP32-C3 firmware is experimental and was
only partially exercised in hardware (Wi-Fi, NTP and heartbeat v2 accepted; LIVE evidence not
exercised). The Android app was installed on a **Galaxy A36** on 20/12/2026, paired by the
dashboard QR code and shown as active in Sensors, but its debug APK was compiled without
`-PfgLiveCapture=true`, so its evidence is labeled **SYNTHETIC** — this is not a validated
LIVE capture. The Wear OS app was installed on a **Galaxy Watch7** on 20/12/2026; collection
is still to be confirmed. The PO recorded on 20/12/2026 the acceptance (status 6) of the P0
requirements that depended on the PO, based on the team's real tests (see PRD v1.3); the
traceability matrix keeps the technical status and pending human validations.

## The 4 layers

```
1. Person being monitored
   Smartphone (browser and Android app) · ambient camera (pose on the device)
   FallGuard Edge board with help buttons · Wear OS watch
        ↓
2. Multimodal fusion
   Gateway v2 with versioned contracts, validation and idempotency
   Coverage and fusion agents with recorded traces
        ↓
3. FallGuard Intelligence
   Confirmation with the person, alert rule, incident with timeline
   Mobility and trends (experimental) · incident summary
        ↓
4. Caregiver
   Panel: Diary, Insights, Sensors, incident with "How FallGuard decided"
   Alerts by WhatsApp and email · received ≠ seen ≠ resolved
```

Each layer can work with any combination of devices; when one stops, layer 2 records the
missing coverage and the caregiver sees it in the panel. Stack: React/TypeScript and MediaPipe
in the browser; FastAPI and PostgreSQL 16 with LISTEN/NOTIFY and SSE; ESP32-C3 firmware;
Kotlin apps for Android and Wear OS.

## Visible agents, alerts and technology

- **Visible agents:** the incident timeline shows “How FallGuard decided”, with the coverage
  and fusion agents' recorded traces; the home page has an intelligence section and a
  verifiable strip; the `/technology` page explains how the prototype works without claiming
  AI. The AI layer (LLM) is implemented and off by default (`FG_LLM_ENABLED=0`).
- **Alerts outside the screen:** when an incident opens, the caregiver receives test alerts
  by email (SMTP Hostinger) and WhatsApp (official 360dialog sandbox; Meta, Twilio and Nvoip
  discarded). The PO received real email and sandbox WhatsApp messages on 19/12/2026. Real
  alerts only reach team addresses/numbers; the WhatsApp sandbox has no delivery guarantee,
  and production WhatsApp requires its own number and verified business account. Status is
  shown as queued/sent/failed with a human reason; “sent” never becomes “received” or
  “acknowledged”.
- **Caregiver panel (`/care`):** Diary, Insights, Sensors and incident pages, with live
  coverage, timeline, check-in, test alert, receipt, acknowledgement and resolution. The
  `/demo` and `/monitor` routes remain accessible by URL for technical replay.
- **Mobile apps:** Android and Wear OS Kotlin apps (debug builds, not published in app
  stores). See [android/README.md](android/README.md) and [wear/README.md](wear/README.md).

## Current status (honest)

| Area | Situation |
|---|---|
| Local pose in the browser (MediaPipe), CSP without external connections | Implemented; technically validated with **synthetic** input and a **fake** camera; human validation pending |
| Tracking quality (RF05) and rule-based visual detector | Implemented; validated only with **synthetic** landmarks; human validation pending |
| Demo sessions, evidence (format and semantic validation), CHECK_IN incident, timeline | Implemented on PostgreSQL; v1.2 demo sessions last 30 days |
| Caregiver panel `/care` in real time (SSE) | Implemented: coverage, timeline, check-in, test alert, receipt, acknowledgement and resolution (RF13–RF19), with the v1.2 Diary/Insights/Sensors interface |
| IMU replay (RF06/RF07) and deterministic late fusion (RF08–RF10) | Implemented and validated only with **SYNTHETIC** fixtures; no paired dataset |
| Multisensor fusion v2 (RF32) and adaptive coverage v2 (RF33) | Implemented; PRD v1.3 records real team tests on 20/12/2026 and PO acceptance (status 6) |
| Coverage by modality and heartbeat (RF11/RF12) | Implemented; v1 IMU fed by synthetic replay; v2 coverage uses real devices in team tests |
| Routes `/`, `/demo`, `/monitor`, `/care`, `/incidents/{id}`, `/benchmark`, `/technology`, `/sensors`, `/insights`, `/capture.html`, `/spike.html` | Implemented; public home page with notices, Cleusa story and privacy text |
| Reproducible synthetic benchmark (RF26) | Implemented only with authorial **SYNTHETIC** scenarios |
| Demo roles (RF25), rate limiting and technical accessibility | Implemented (SUBJECT/CAREGIVER tokens; 120/min per IP; Chromium headless a11y tests) |
| Demo restart and cleanup of expired sessions | Implemented |
| Public deployment | v1.2 live at <https://fallguard-v12.jjnetwork.com.br> |
| End-to-end flow with real human input (G1) | **Not verified** (HV-01); automated tests use synthetic evidence |
| Alerts by email and WhatsApp | Implemented; PO evidence on 19/12/2026 for email and 360dialog sandbox; production WhatsApp pending |
| Visible agents and `/technology` | Implemented and live since rc31; PO review pending |
| Android app (RF31, P1) | Debug APK built; **installed on a Galaxy A36 on 20/12/2026**, paired by the dashboard QR code, phone shown as active in Sensors (PO-declared evidence). APK compiled without `-PfgLiveCapture=true` → evidence labeled **SYNTHETIC**, not a validated LIVE capture (HV-11 partial) |
| Wear OS app (RF37, P1) | Debug APK built; **installed on a Galaxy Watch7 on 20/12/2026**; collection still to be confirmed (HV-07 partial) |
| FallGuard Edge board (RF27, P1) | Experimental firmware; Wi-Fi, NTP and heartbeat accepted in hardware on 17/12/2026; LIVE evidence and physical buttons pending (HV-09) |
| Mobility and trends (RF34–RF36, P1) | Experimental; validated with synthetic data only; real people pending (HV-12) |
| Mobility in native apps | Out of scope; demonstrated only in the browser |
| AI layer (RF30/RF38) and geointelligence | Implemented and off; provider decisions pending (Q10/Q11) |

Gates G0 and G1: **not approved** (see TRACEABILITY).

## Structure

```
web/        React + TypeScript + Vite: /, /care, /incidents/{id}, /technology, /sensors, /insights, /demo, /monitor, /benchmark, /capture.html, /spike.html
backend/    FastAPI on PostgreSQL: gateway, coverage, fusion, incidents, timeline, SSE, benchmark, agents, mobility, geo, notifications
contracts/  Evidence and v1.2 contracts generated by clients and verified by the backend
android/    Kotlin Android app (QR pairing, foreground capture, idempotent queue, watch relay)
wear/       Kotlin Wear OS app (session received from the phone, round screen, direct/relay transport)
firmware/   ESP32-C3 + GY-521 experimental firmware
deploy/     preflight.sh, smoke.sh, Docker Compose + Caddy (HTTPS), VPS guide
samples/    Authorized input catalog (metadata only; media outside Git)
tools/      Synthetic fixture generators (video and IMU); local development PostgreSQL
docs/       PRDs, ADRs, traceability, human backlog, limitations, BUILD_EVIDENCE, DEMO_SCRIPT, TLS, audit, datasets
```

## Run locally (no Docker)

Prerequisites: Node ≥ 20 and [uv](https://docs.astral.sh/uv/) with Python ≥ 3.12 (and
`python3` to generate the IMU fixture). No secret is required; the local database is
disposable.

```bash
# backend (http://localhost:8000, docs at /docs) — PostgreSQL required (ADR-0004)
cd backend
uv sync
./run-dev.sh --reload        # starts local development PostgreSQL (tools/devdb) and uvicorn
# or, with your own PostgreSQL:  FG_DATABASE_URL=postgresql://… ./run-dev.sh
# stop local PostgreSQL:        uv run --no-project --python 3.12 --with pgserver python ../tools/devdb/pg.py stop

# web (http://localhost:5173) — /v1 goes through a proxy to the backend (same origin)
cd web
npm install
npm run fixtures             # generates local SYNTHETIC fixtures in data/samples/ (outside Git)
npm run dev                  # predev also downloads pinned MediaPipe assets (npm run assets)
```

Open <http://localhost:5173/> (home), `/demo` (isolated session), `/capture.html` (phone
capture), `/spike.html` (local pose/ambient camera), `/monitor` (IMU replay), `/care`
(caregiver panel), `/benchmark`, `/technology`. If `npm run fixtures` does not run, synthetic
IMU/video replay is unavailable, but webcam and manual request still work.

Android and Wear OS builds require JDK 17 and Android SDK; commands and verified results are
in [android/README.md](android/README.md) and [wear/README.md](wear/README.md). APKs are
debug builds and are not committed.

## Tests

```bash
cd backend && uv run pytest     # API on real PostgreSQL (disposable database per run; no database = failure)
cd web && npm test              # Vitest: quality, detector, IMU, manifest, SSE, contract
cd web && npx tsc -b --noEmit   # types
cd web && npm run lint          # oxlint
cd web && npx playwright install chromium && npm run e2e   # Playwright: privacy, camera, /care, routes, failures, a11y (~4 min)
```

- No test is skipped for a missing fixture: its absence is a **failure**.
- Fixtures are synthetic or use a fake camera and **do not** count as human validation.
- Only the Playwright test server raises rate limits (`web/playwright.config.ts`); production
  and local use the defaults (120/min per IP; 20/min to create a session).
- Limitations and what was not verified: [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

## Key decisions

- [ADR-0001](docs/ADR/0001-captura-pose-local.md) — local pose in the browser; no frame leaves the client.
- [ADR-0002](docs/ADR/0002-fusao-tardia-deterministica.md) — deterministic late fusion.
- [ADR-0003](docs/ADR/0003-privacidade-minimizacao.md) — minimization, ephemeral sessions, self-hosted assets, CSP.
- [ADR-0004](docs/ADR/0004-persistencia-postgresql-local.md) — PostgreSQL; local execution without Docker.

## Data

No dataset is versioned or redistributed here. Candidate licenses were checked at the source
on 16/12/2026, but no dataset was approved or obtained by the PO:
[docs/DATASET_CANDIDATES.md](docs/DATASET_CANDIDATES.md).

## Security and privacy

Camera only with explicit permission (released when stopped), no audio, no raw video
recording, filename never leaves the browser, fictional subjects, secrets outside Git. The
ambient camera processes pose locally and sends no image to the server. Tokens are not placed
in alert links. The public v1.2 site is at <https://fallguard-v12.jjnetwork.com.br>; deploy
artifacts are in `deploy/` (see `deploy/README.md`).

**Portuguese documentation (reference):** [README.md](README.md) ·
[docs/PRD_v1.3.md](docs/PRD_v1.3.md) · [docs/PRD_v1.2.md](docs/PRD_v1.2.md) ·
[docs/PO_DECISION_v1.2.md](docs/PO_DECISION_v1.2.md) ·
[docs/TRACEABILITY.md](docs/TRACEABILITY.md) ·
[docs/LIMITATIONS.md](docs/LIMITATIONS.md) ·
[docs/HUMAN_VALIDATION_BACKLOG.md](docs/HUMAN_VALIDATION_BACKLOG.md) ·
[docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md) ·
[docs/DEMO_SCRIPT.en.md](docs/DEMO_SCRIPT.en.md) ·
[docs/SUBMISSION_DRAFT.md](docs/SUBMISSION_DRAFT.md) ·
[docs/SUBMISSION_DRAFT.en.md](docs/SUBMISSION_DRAFT.en.md) ·
[docs/BUILD_EVIDENCE.md](docs/BUILD_EVIDENCE.md) · [deploy/README.md](deploy/README.md) ·
[android/README.md](android/README.md) · [wear/README.md](wear/README.md).

---

# FallGuard Intelligence — protótipo experimental

> **Aviso:** protótipo experimental de detecção de possíveis quedas e coordenação de resposta.
> Não é um dispositivo médico, não previne quedas, não aciona serviços de emergência reais e
> não tem validação clínica. Todo funcionamento é em **modo de teste**. Estado do produto em
> 20/12/2026: [docs/PRD_v1.3.md](docs/PRD_v1.3.md) (fonte oficial, em português); referência
> técnica: [docs/PRD_v1.2.md](docs/PRD_v1.2.md) e
> [docs/PO_DECISION_v1.2.md](docs/PO_DECISION_v1.2.md); [docs/PRD.md](docs/PRD.md) v1.1
> permanece como baseline histórica.

**Site oficial:** <https://fallguard-v12.jjnetwork.com.br> · **Vídeo da demonstração:**
[link do vídeo]

**Por que o FallGuard existe.** Cleusa tem 73 anos e mora sozinha; é mãe da Raquel, da equipe,
e autorizou contar sua história. A pergunta que motivou o FallGuard: se ela cair e não
alcançar o celular, como a família vai saber? A Cleusa não usou o protótipo; a demonstração
leva o nome dela e usa registros de testes feitos pela equipe.

**Proposta:** combinar sinais de vários aparelhos (celular no navegador e no app Android,
câmera ambiente, placa FallGuard Edge, relógio Wear OS), mostrar a cobertura e quando o
monitoramento para, explicar cada decisão e fechar o ciclo com uma pessoa por avisos de
e-mail e WhatsApp, com o ciclo recebido ≠ visto ≠ resolvido. A câmera ambiente analisa a
postura no aparelho; nenhuma imagem vai ao servidor.

**Links oficiais:** [site](https://fallguard-v12.jjnetwork.com.br) · vídeo
[link do vídeo] · [PRD v1.3](docs/PRD_v1.3.md) ·
[rastreabilidade](docs/TRACEABILITY.md) ·
[backlog de validação humana](docs/HUMAN_VALIDATION_BACKLOG.md) ·
[limitações](docs/LIMITATIONS.md) (resumo EN: [docs/LIMITATIONS.en.md](docs/LIMITATIONS.en.md)).

**Estado honesto:** status de cada requisito, com arquivos e testes, em
[docs/TRACEABILITY.md](docs/TRACEABILITY.md); validações humanas ainda pendentes em
[docs/HUMAN_VALIDATION_BACKLOG.md](docs/HUMAN_VALIDATION_BACKLOG.md). Gates G0 e G1:
**não aprovados**. Nenhum dataset foi aprovado ou baixado; os testes automatizados usam
fixtures **SYNTHETIC** autorais ou câmera **fake**. O firmware ESP32-C3 é experimental e foi
exercitado só parcialmente em hardware (Wi-Fi, NTP e heartbeat v2 aceitos; evidência LIVE não
exercitada). O app Android foi instalado em um **Galaxy A36** em 20/12/2026, pareado pelo QR
do painel e apareceu como ativo em Sensores, mas o APK de debug foi compilado sem
`-PfgLiveCapture=true`, então as evidências do app saem rotuladas **SYNTHETIC** — não é uma
captura LIVE validada. O app Wear OS foi instalado em um **Galaxy Watch7** em 20/12/2026; a
coleta ainda está a confirmar. O PO registrou em 20/12/2026 o aceite (status 6) dos requisitos
P0 que dependiam dele, com base em testes reais da equipe (ver PRD v1.3); a matriz de
rastreabilidade mantém o status técnico e as validações humanas pendentes.

## As 4 camadas

```
1. Pessoa acompanhada
   Celular (navegador e app Android) · câmera ambiente (pose no aparelho)
   Placa FallGuard Edge com botões de ajuda · relógio Wear OS
        ↓
2. Fusão multimodal
   Gateway v2 com contratos versionados, validação e idempotência
   Agentes de cobertura e de fusão com rastros gravados
        ↓
3. FallGuard Intelligence
   Confirmação com a pessoa, regra de alerta, incidente com linha do tempo
   Mobilidade e tendências (experimental) · resumo do incidente
        ↓
4. Cuidador
   Painel: Diário, Insights, Sensores, incidente com "Como o FallGuard decidiu"
   Avisos por WhatsApp e e-mail · recebido ≠ visto ≠ resolvido
```

Cada camada pode funcionar com qualquer combinação de aparelhos; quando um deles para, a
camada 2 registra a falta de cobertura e o cuidador vê isso no painel. Stack:
React/TypeScript e MediaPipe no navegador; FastAPI e PostgreSQL 16 com LISTEN/NOTIFY e SSE;
firmware ESP32-C3; apps Kotlin para Android e Wear OS.

## Agentes visíveis, avisos e tecnologia

- **Agentes visíveis:** a timeline do incidente mostra “Como o FallGuard decidiu”, com os
  rastros gravados dos agentes de cobertura e fusão; a home tem seção de inteligência e faixa
  verificável; a página `/technology` explica como o protótipo funciona sem citar IA. A camada
  de IA (LLM) está implementada e desligada por padrão (`FG_LLM_ENABLED=0`).
- **Avisos fora da tela:** quando um incidente abre, o cuidador recebe avisos de teste por
  e-mail (SMTP Hostinger) e WhatsApp (sandbox oficial da 360dialog; Meta, Twilio e Nvoip
  descartados). O PO recebeu e-mail real e mensagens do sandbox WhatsApp em 19/12/2026.
  Avisos reais só chegam a endereços/números da equipe; o sandbox do WhatsApp não tem
  garantia de entrega, e o WhatsApp de produção exige número próprio e conta empresarial
  verificada. O status aparece como na fila/enviado/falhou com motivo humano; “enviado” nunca
  vira “recebido” nem “reconhecido”.
- **Painel do cuidador (`/care`):** Diário, Insights, Sensores e páginas de incidente, com
  cobertura ao vivo, linha do tempo, check-in, alerta de teste, recebimento, reconhecimento e
  resolução. As rotas `/demo` e `/monitor` continuam acessíveis por URL para replay técnico.
- **Apps nativos:** apps Kotlin Android e Wear OS (builds de depuração, não publicados em
  lojas de aplicativos). Ver [android/README.md](android/README.md) e
  [wear/README.md](wear/README.md).

## Estado atual (honesto)

| Área | Situação |
|---|---|
| Pose local no navegador (MediaPipe), CSP sem conexões externas | Implementado; validado tecnicamente com entrada **sintética** e câmera **fake**; validação humana pendente |
| Qualidade de tracking (RF05) e detector visual por regras | Implementado; validado só com landmarks **sintéticos**; validação humana pendente |
| Sessões de demo, evidências (validação de formato e semântica), incidente CHECK_IN, timeline | Implementado sobre PostgreSQL; sessões de demonstração da v1.2 duram 30 dias |
| Painel do cuidador `/care` em tempo real (SSE) | Implementado: cobertura, timeline, check-in, alerta de teste, recebimento, reconhecimento e resolução (RF13–RF19), com a interface v1.2 Diário/Insights/Sensores |
| Replay IMU (RF06/RF07) e fusão tardia determinística (RF08–RF10) | Implementado e validado só com fixture **SINTÉTICA**; sem dataset pareado |
| Fusão multissensor v2 (RF32) e cobertura adaptativa v2 (RF33) | Implementados; PRD v1.3 registra testes reais da equipe em 20/12/2026 e aceite do PO (status 6) |
| Cobertura por modalidade e heartbeat (RF11/RF12) | Implementado; IMU v1 alimentada pelo replay sintético; cobertura v2 com aparelhos reais nos testes da equipe |
| Rotas `/`, `/demo`, `/monitor`, `/care`, `/incidents/{id}`, `/benchmark`, `/technology`, `/sensors`, `/insights`, `/capture.html`, `/spike.html` | Implementadas; página inicial pública com avisos, história da Cleusa e texto de privacidade |
| Benchmark sintético reproduzível (RF26) | Implementado só com cenários **SYNTHETIC** autorais |
| Papéis de demo (RF25), rate limiting e acessibilidade técnica | Implementados (tokens SUBJECT/CAREGIVER; 120/min por IP; testes a11y em Chromium headless) |
| Reinício da demo e limpeza de sessões expiradas | Implementado |
| Deploy público | v1.2 no ar em <https://fallguard-v12.jjnetwork.com.br> |
| Fluxo ponta a ponta com entrada humana real (G1) | **Não verificado** (HV-01); testes automatizados usam evidências sintéticas |
| Avisos por e-mail e WhatsApp | Implementados; evidência do PO em 19/12/2026 para e-mail e sandbox 360dialog; WhatsApp de produção pendente |
| Agentes visíveis e `/technology` | Implementados e no ar desde rc31; revisão do PO pendente |
| App Android (RF31, P1) | APK de debug compilado; **instalado no Galaxy A36 em 20/12/2026**, pareado pelo QR do painel e celular aparecendo como ativo em Sensores (evidência declarada pelo PO). APK compilado sem `-PfgLiveCapture=true` → evidências rotuladas **SYNTHETIC**, não é captura LIVE validada (HV-11 parcial) |
| App Wear OS (RF37, P1) | APK de debug compilado; **instalado no Galaxy Watch7 em 20/12/2026**; coleta a confirmar (HV-07 parcial) |
| Placa FallGuard Edge (RF27, P1) | Firmware experimental; Wi-Fi, NTP e heartbeat aceitos em hardware em 17/12/2026; evidência LIVE e botões físicos pendentes (HV-09) |
| Mobilidade e tendências (RF34–RF36, P1) | Experimental; validada só com dados sintéticos; pessoas reais pendentes (HV-12) |
| Mobilidade nos apps nativos | Fora de escopo; demonstrada só pelo navegador |
| Camada de IA (RF30/RF38) e geointeligência | Implementadas e desligadas; decisões de provedor pendentes (Q10/Q11) |

Gates G0 e G1: **não aprovados** (ver TRACEABILITY).

## Estrutura

```
web/        React + TypeScript + Vite: /, /care, /incidents/{id}, /technology, /sensors, /insights, /demo, /monitor, /benchmark, /capture.html, /spike.html
backend/    FastAPI sobre PostgreSQL: gateway, cobertura, fusão, incidentes, timeline, SSE, benchmark, agentes, mobilidade, geo, notificações
contracts/  Contratos de evidência v1 e v1.2 gerados pelos clientes e verificados pelo backend
android/    App Android Kotlin (pareamento por QR, captura em foreground, fila idempotente, relay do relógio)
wear/       App Wear OS Kotlin (sessão recebida do celular, tela redonda, transporte direto/relay)
firmware/   Firmware experimental ESP32-C3 + GY-521
deploy/     preflight.sh, smoke.sh, Docker Compose + Caddy (HTTPS), guia de VPS
samples/    Catálogo de entradas autorizadas (só metadados; mídia fora do Git)
tools/      Geradores de fixtures sintéticas (vídeo e IMU); PostgreSQL local de desenvolvimento
docs/       PRDs, ADRs, rastreabilidade, backlog humano, limitações, BUILD_EVIDENCE, DEMO_SCRIPT, TLS, auditoria, datasets
```

## Como rodar localmente (sem Docker)

Pré-requisitos: Node ≥ 20 e [uv](https://docs.astral.sh/uv/) com Python ≥ 3.12 (e `python3` para
gerar a fixture IMU). Nenhum segredo é necessário; o banco local é descartável.

```bash
# backend (http://localhost:8000, docs em /docs) — PostgreSQL obrigatório (ADR-0004)
cd backend
uv sync
./run-dev.sh --reload        # inicia o PostgreSQL local de dev (tools/devdb) e o uvicorn
# ou, com um PostgreSQL seu:  FG_DATABASE_URL=postgresql://… ./run-dev.sh
# parar o PostgreSQL local:   uv run --no-project --python 3.12 --with pgserver python ../tools/devdb/pg.py stop

# web (http://localhost:5173) — /v1 vai por proxy ao backend (mesma origem)
cd web
npm install
npm run fixtures             # gera as fixtures SINTÉTICAS locais em data/samples/ (fora do Git)
npm run dev                  # predev também baixa os assets fixados do MediaPipe (npm run assets)
```

Abra <http://localhost:5173/> (página inicial), `/demo` (sessão isolada), `/capture.html`
(captura do celular), `/spike.html` (pose local/câmera ambiente), `/monitor` (replay IMU),
`/care` (painel do cuidador), `/benchmark`, `/technology`. Se `npm run fixtures` não rodar, o
replay IMU/vídeo sintético fica indisponível, mas webcam e pedido manual continuam
funcionando.

Os builds Android e Wear OS exigem JDK 17 e Android SDK; comandos e resultados verificados
estão em [android/README.md](android/README.md) e [wear/README.md](wear/README.md). Os APKs
são builds de depuração e não são versionados.

## Como testar

```bash
cd backend && uv run pytest     # API sobre PostgreSQL real (banco descartável por execução; sem banco = falha)
cd web && npm test              # Vitest: qualidade, detector, IMU, manifesto, SSE, contrato
cd web && npx tsc -b --noEmit   # tipos
cd web && npm run lint          # oxlint
cd web && npx playwright install chromium && npm run e2e   # Playwright: privacidade, câmera, /care, rotas, falhas, a11y (~4 min)
```

- Nenhum teste é pulado por falta de fixture: a ausência dela é **falha**.
- As fixtures são sintéticas ou câmera fake e **não** valem como validação em humanos.
- Só o servidor de teste do Playwright sobe os limites de rate limiting (`web/playwright.config.ts`);
  produção/local usam os padrões (120/min por IP; 20/min para criar sessão).
- Limitações e o que não foi verificado: [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

## Decisões-chave

- [ADR-0001](docs/ADR/0001-captura-pose-local.md) — pose local no navegador; nenhum frame sai do cliente.
- [ADR-0002](docs/ADR/0002-fusao-tardia-deterministica.md) — fusão tardia determinística.
- [ADR-0003](docs/ADR/0003-privacidade-minimizacao.md) — minimização, sessões efêmeras, assets self-hosted, CSP.
- [ADR-0004](docs/ADR/0004-persistencia-postgresql-local.md) — PostgreSQL; execução local sem Docker.

## Dados

Nenhum dataset é versionado ou redistribuído aqui. As licenças dos candidatos foram verificadas
na fonte em 16/12/2026, mas nenhum dataset foi aprovado nem obtido pelo PO:
[docs/DATASET_CANDIDATES.md](docs/DATASET_CANDIDATES.md).

## Segurança e privacidade

Câmera só com permissão explícita (liberada ao parar), sem áudio, sem gravação de vídeo bruto,
nome de arquivo nunca sai do navegador, sujeitos fictícios, segredos fora do Git. A câmera
ambiente processa a pose localmente e não envia imagem ao servidor. Tokens não entram em
links de alerta. O site público da v1.2 está em <https://fallguard-v12.jjnetwork.com.br>; os
artefatos de deploy estão em `deploy/` (ver `deploy/README.md`).

**Documentação em português (referência):** [README.md](README.md) ·
[docs/PRD_v1.3.md](docs/PRD_v1.3.md) · [docs/PRD_v1.2.md](docs/PRD_v1.2.md) ·
[docs/PO_DECISION_v1.2.md](docs/PO_DECISION_v1.2.md) ·
[docs/TRACEABILITY.md](docs/TRACEABILITY.md) ·
[docs/LIMITATIONS.md](docs/LIMITATIONS.md) ·
[docs/HUMAN_VALIDATION_BACKLOG.md](docs/HUMAN_VALIDATION_BACKLOG.md) ·
[docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md) ·
[docs/DEMO_SCRIPT.en.md](docs/DEMO_SCRIPT.en.md) ·
[docs/SUBMISSION_DRAFT.md](docs/SUBMISSION_DRAFT.md) ·
[docs/SUBMISSION_DRAFT.en.md](docs/SUBMISSION_DRAFT.en.md) ·
[docs/BUILD_EVIDENCE.md](docs/BUILD_EVIDENCE.md) · [deploy/README.md](deploy/README.md) ·
[android/README.md](android/README.md) · [wear/README.md](wear/README.md).
