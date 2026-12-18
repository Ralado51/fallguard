# FallGuard Intelligence — experimental prototype

> **English translation of the Portuguese original; the Portuguese version is the reference. Not reviewed by a native speaker.**

> **Warning:** experimental prototype for detecting possible falls and coordinating response.
> Not a medical device, does not prevent falls, does not trigger real emergency services and
> has no clinical validation. Everything runs in **test mode**. Requirements:
> [docs/PRD.md](docs/PRD.md) (official source, in Portuguese).

**Proposal:** combine visual evidence (pose estimated locally in the browser) and inertial
evidence (wrist IMU), with a deterministic late-fusion engine, per-modality coverage and an
incident lifecycle (received ≠ acknowledged ≠ resolved).

**Honest status:** requirement-by-requirement status, files and tests are in
[docs/TRACEABILITY.md](docs/TRACEABILITY.md); human validations still pending are in
[docs/HUMAN_VALIDATION_BACKLOG.md](docs/HUMAN_VALIDATION_BACKLOG.md); known limitations
(including everything not verified, synthetic-only tests and pending hardware) are in
[docs/LIMITATIONS.md](docs/LIMITATIONS.md) — a summarized English version is in
[docs/LIMITATIONS.en.md](docs/LIMITATIONS.en.md). Gates G0 and G1 are **not approved**.
No dataset is approved or downloaded; automated tests use authorial **SYNTHETIC** fixtures or
a **fake** camera; the ESP32-C3 firmware is experimental and was only partially exercised in
hardware (heartbeat v2 accepted; LIVE evidence not exercised); the Android/Wear apps and the
LIVE APKs were never run on a physical device.

**Run locally (no Docker):** prerequisites Node ≥ 20 and [uv](https://docs.astral.sh/uv/)
with Python ≥ 3.12. Backend: `cd backend && uv sync && ./run-dev.sh --reload` (local
disposable PostgreSQL via `tools/devdb`). Web: `cd web && npm install && npm run fixtures &&
npm run dev`, then open <http://localhost:5173/>. Tests: `cd backend && uv run pytest`;
`cd web && npm test && npx tsc -b --noEmit && npm run lint && npm run e2e`.

**Portuguese documentation (reference):** [README.md](README.md) ·
[docs/TRACEABILITY.md](docs/TRACEABILITY.md) ·
[docs/LIMITATIONS.md](docs/LIMITATIONS.md) ·
[docs/HUMAN_VALIDATION_BACKLOG.md](docs/HUMAN_VALIDATION_BACKLOG.md) ·
[docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md) ·
[docs/DEMO_SCRIPT.en.md](docs/DEMO_SCRIPT.en.md) ·
[docs/SUBMISSION_DRAFT.md](docs/SUBMISSION_DRAFT.md) ·
[docs/SUBMISSION_DRAFT.en.md](docs/SUBMISSION_DRAFT.en.md) ·
[docs/BUILD_EVIDENCE.md](docs/BUILD_EVIDENCE.md) · [deploy/README.md](deploy/README.md).

---

# FallGuard Intelligence — protótipo experimental

> **Aviso:** protótipo experimental de detecção de possíveis quedas e coordenação de resposta.
> Não é um dispositivo médico, não previne quedas, não aciona serviços de emergência reais e
> não tem validação clínica. Todo funcionamento é em **modo de teste**. Requisitos:
> [docs/PRD.md](docs/PRD.md) (fonte oficial).

**Proposta (PRD):** combinar evidências visuais (pose estimada localmente no navegador) e
inerciais (IMU de pulso), com um motor determinístico de fusão tardia, cobertura por modalidade
e ciclo de vida do incidente (recebido ≠ reconhecido ≠ resolvido).

## Estado atual (honesto)

Status de cada requisito, com arquivos e testes: **[docs/TRACEABILITY.md](docs/TRACEABILITY.md)**.
Validações que dependem de pessoas reais: [docs/HUMAN_VALIDATION_BACKLOG.md](docs/HUMAN_VALIDATION_BACKLOG.md).
Limitações conhecidas: **[docs/LIMITATIONS.md](docs/LIMITATIONS.md)**.
Evidências de construção (M10, esqueleto): **[docs/BUILD_EVIDENCE.md](docs/BUILD_EVIDENCE.md)**.
Roteiro do vídeo: [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md). Deploy: [deploy/README.md](deploy/README.md) e [docs/TLS_GUIDE.md](docs/TLS_GUIDE.md).

| Área | Situação |
|---|---|
| Pose local no navegador (MediaPipe), CSP sem conexões externas | Implementado; validado tecnicamente com entrada **sintética** e câmera **fake** |
| Qualidade de tracking (RF05) e detector visual por regras | Implementado; validado só com landmarks **sintéticos**; validação humana pendente |
| Sessões de demo, evidências (validação de formato e semântica), incidente CHECK_IN, timeline | Implementado sobre PostgreSQL |
| Painel do cuidador `/care` em tempo real (SSE) | Implementado: cobertura, timeline, check-in, alerta de teste, recebimento, reconhecimento e resolução (RF13–RF19) |
| Replay IMU (RF06/RF07) e fusão tardia determinística (RF08–RF10) | Implementado e validado só com fixture **SINTÉTICA**; sem dataset pareado |
| Cobertura por modalidade e heartbeat (RF11/RF12) | Implementado; IMU alimentada pelo replay sintético |
| Rotas `/`, `/demo`, `/monitor`, `/care`, `/incidents/{id}`, `/benchmark` | Implementadas; página inicial pública com avisos e privacidade |
| Benchmark sintético reproduzível (RF26) | Implementado só com cenários **SYNTHETIC** autorais |
| Papéis de demo (RF25), rate limiting e acessibilidade técnica | Implementados (tokens SUBJECT/CAREGIVER; 120/min por IP; testes a11y em Chromium headless) |
| Reinício da demo e limpeza de sessões expiradas | Implementado |
| Deploy público (RF01) | Artefatos em `deploy/` (preflight, Docker Compose, Caddy/HTTPS, smoke); **não executado nem verificado** (depende de host/domínio do PO) |
| Fluxo ponta a ponta com entrada humana real (G1) | **Não verificado** (HV-01) |

Gates G0 e G1: **não aprovados** (ver TRACEABILITY).

## As 4 camadas

```
1. Pessoa acompanhada        Galaxy [LIVE] · Watch [em teste] · FallGuard Edge [LIVE]
        ↓
2. Fusão multimodal          Visão [LIVE] · movimento [LIVE] · contexto [experimental]
        ↓
3. FallGuard Intelligence    Mobilidade e tendências [sintético · experimental] · Incidentes [LIVE]
        ↓
4. Cuidador                  Informações compreensíveis e evidências rastreáveis [LIVE]
```

Legenda: **LIVE** = funcionou com aparelho real · **em teste / experimental / sintético** = ainda não validado em uso real.
FallGuard Edge = placa ESP32-C3 + GY-521.

## Estrutura

```
web/        React + TypeScript + Vite: /, /demo, /monitor, /care, /incidents/{id}, /benchmark, /spike.html
backend/    FastAPI único sobre PostgreSQL: gateway, cobertura, fusão, incidentes, timeline, SSE, benchmark
contracts/  Contrato de evidência gerado pelo cliente e verificado pelo backend
deploy/     preflight.sh, smoke.sh, Docker Compose + Caddy (HTTPS), guia de VPS Ubuntu
samples/    Catálogo de entradas autorizadas (só metadados; mídia fora do Git)
tools/      Geradores de fixtures sintéticas (vídeo e IMU); PostgreSQL local de desenvolvimento
docs/       PRD, ADRs, rastreabilidade, backlog humano, limitações, BUILD_EVIDENCE, DEMO_SCRIPT, TLS, auditoria, datasets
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

Abra <http://localhost:5173/> (página inicial), `/demo` (sessão isolada), `/spike.html`
(pose local), `/monitor` (replay IMU), `/care` (painel do cuidador), `/benchmark`.
Se `npm run fixtures` não rodar, o replay IMU/vídeo sintético fica indisponível, mas webcam e
pedido manual continuam funcionando.

Fluxo implementado: `/spike.html` cria uma sessão de demo, roda a pose localmente e, se o
detector por regras gerar uma evidência candidata, envia **só as features** ao backend, que abre
um incidente `CANDIDATE`; `/care` (mesmo navegador) o recebe em tempo real. **Esse fluxo ainda não
foi exercitado com uma entrada humana real** (HV-01): nos testes automatizados, a evidência
chega ao backend pela API.

### API atual

| Método | Rota | O que faz |
|---|---|---|
| POST | `/v1/demo/sessions` | Cria sessão efêmera (24 h) com sujeito fictício e credenciais Bearer distintas: sujeito (`token`) e cuidador (`caregiver_token`) |
| DELETE | `/v1/demo/session` | Encerra a sessão e apaga todos os dados dela (RF24) |
| POST | `/v1/evidence` | Ingestão idempotente por `(session_id, event_id)`, validação semântica e fusão tardia: 201 nova, 200 duplicata, 409 conflito, 422 incoerente |
| POST | `/v1/coverage/heartbeat` · GET `/v1/coverage` | Heartbeat e cobertura por modalidade (RF11/RF12) |
| POST | `/v1/incidents/manual` | Pedido manual de ajuda em modo TESTE (RF13) |
| GET | `/v1/incidents` · GET `/v1/incidents/{id}/timeline` | Incidentes da própria sessão e timeline (outra sessão → 404) |
| POST | `/v1/incidents/{id}/check-in` · `/receipt` · `/ack` · `/resolve` | Check-in, recebimento técnico, reconhecimento e resolução (RF15–RF19) |
| GET | `/v1/events/stream` | SSE da sessão: snapshot ao conectar, incidentes/cobertura em tempo real, heartbeat |

Todas as rotas do PRD §8.5 existem, mais `GET /v1/benchmark`. Rate limiting por IP nas
rotas `/v1` (padrão 120/min; 20/min para criar sessão; `429` com `Retry-After`).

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
- [ADR-0002](docs/ADR/0002-fusao-tardia-deterministica.md) — fusão tardia determinística (ainda não implementada).
- [ADR-0003](docs/ADR/0003-privacidade-minimizacao.md) — minimização, sessões efêmeras, assets self-hosted, CSP.
- [ADR-0004](docs/ADR/0004-persistencia-postgresql-local.md) — PostgreSQL; execução local sem Docker.

## Captura e pose

Em <http://localhost:5173/spike.html>:

- **Escolher vídeo** — replay local. O rótulo (`SYNTHETIC`/`REPLAY`), o ID e a proveniência vêm
  do **manifesto** (hash do arquivo contra `samples/catalog.json`). Arquivo fora do manifesto é
  `REPLAY` de **fonte não verificada**.
- **Habilitar webcam** — captura ao vivo (`LIVE`) após permissão explícita; "Parar" libera a câmera.

O wasm e o modelo do MediaPipe são servidos pela própria origem (`npm run assets`, com SHA-256
fixado). A CSP `connect-src 'self'` bloqueia conexões externas, inclusive a telemetria do
MediaPipe (ADR-0003).

As únicas amostras catalogadas são **sintéticas** (figura animada e série IMU, `tools/fixtures/`).
A figura animada **não** aciona o detector de ponta a ponta; a série IMU exercita RF06–RF10 em
`/monitor`. Nenhuma é validação em humanos.

## Dados

Nenhum dataset é versionado ou redistribuído aqui. As licenças dos candidatos foram verificadas
na fonte em 16/12/2026, mas nenhum dataset foi aprovado nem obtido pelo PO:
[docs/DATASET_CANDIDATES.md](docs/DATASET_CANDIDATES.md).

## Segurança e privacidade

Câmera só com permissão explícita (liberada ao parar), sem áudio, sem gravação de vídeo bruto,
nome de arquivo nunca sai do navegador, sujeitos fictícios, segredos fora do Git. A URL pública
da demo ainda não foi publicada: os artefatos estão em `deploy/` (ver `deploy/README.md`).
