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
Limitações conhecidas: [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

| Área | Situação |
|---|---|
| Pose local no navegador (MediaPipe), CSP sem conexões externas | Implementado; validado tecnicamente com entrada **sintética** e câmera **fake** |
| Qualidade de tracking (RF05) e detector visual por regras | Implementado; validado só com landmarks **sintéticos**; validação humana pendente |
| Sessões de demo, evidências (validação de formato e semântica), incidente CANDIDATE, timeline | Implementado sobre PostgreSQL |
| Painel do cuidador `/care` em tempo real (SSE) | Implementado: lista e timeline; sem reconhecer/resolver ainda |
| Reinício da demo e limpeza de sessões expiradas | Implementado |
| Replay IMU, fusão, cobertura/heartbeat, check-in, alertas, ACK/resolução, benchmark | **Não implementado ainda** |
| Fluxo ponta a ponta com entrada humana real (G1) | **Não verificado** (HV-01) |

Gates G0 e G1: **não aprovados** (ver TRACEABILITY).

## Estrutura

```
web/        React + TypeScript + Vite: captura (/spike.html), painel do cuidador (/care)
backend/    FastAPI único sobre PostgreSQL: sessões, evidências, incidentes, timeline, SSE
contracts/  Contrato de evidência gerado pelo cliente e verificado pelo backend
samples/    Catálogo de entradas autorizadas (só metadados; mídia fora do Git)
tools/      Gerador de fixtures sintéticas; PostgreSQL local de desenvolvimento
docs/       PRD, ADRs, rastreabilidade, backlog humano, limitações, auditoria, datasets
```

## Rodar localmente (sem Docker)

Pré-requisitos: Node ≥ 20 e [uv](https://docs.astral.sh/uv/) com Python ≥ 3.12.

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
npm run fixtures             # gera a amostra SINTÉTICA local (opcional para uso manual)
npm run dev
```

Fluxo implementado: `/spike.html` cria uma sessão de demo, roda a pose localmente e, se o
detector por regras gerar uma evidência candidata, envia **só as features** ao backend, que abre
um incidente `CANDIDATE`; `/care` (mesmo navegador) o recebe em tempo real. **Esse fluxo ainda não
foi exercitado com uma entrada humana real** (HV-01): nos testes automatizados, a evidência
chega ao backend pela API.

### API atual

| Método | Rota | O que faz |
|---|---|---|
| POST | `/v1/demo/sessions` | Cria sessão efêmera (token Bearer, 24 h) com sujeito fictício |
| DELETE | `/v1/demo/session` | Encerra a sessão e apaga todos os dados dela (RF24) |
| POST | `/v1/evidence` | Ingestão idempotente por `(session_id, event_id)`, com validação semântica: 201 nova, 200 duplicata, 409 conflito, 422 incoerente |
| GET | `/v1/incidents` | Incidentes da própria sessão |
| GET | `/v1/incidents/{id}/timeline` | Evidências e transições (outra sessão → 404) |
| GET | `/v1/events/stream` | SSE da sessão: snapshot ao conectar, incidentes em tempo real, heartbeat |

As demais rotas do PRD §8.5 (heartbeat de cobertura, pedido manual, check-in, recebimento,
reconhecimento, resolução) ainda não existem.

### Testes

```bash
cd backend && uv run pytest     # API sobre PostgreSQL real (banco descartável por execução)
cd web && npm test              # qualidade, detector, manifesto, SSE, contrato (Vitest)
cd web && npx playwright install chromium && npm run e2e   # privacidade, câmera, /care (~4 min)
```

Nenhum teste é pulado por falta de fixture: a ausência dela é falha. As fixtures são sintéticas
ou câmera fake e **não** valem como validação em humanos.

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

A única amostra catalogada hoje é **sintética** (figura animada, `tools/fixtures/`); ela **não**
aciona o detector de ponta a ponta.

## Dados

Nenhum dataset é versionado ou redistribuído aqui. As licenças dos candidatos foram verificadas
na fonte em 16/12/2026, mas nenhum dataset foi aprovado nem obtido pelo PO:
[docs/DATASET_CANDIDATES.md](docs/DATASET_CANDIDATES.md).

## Segurança e privacidade

Câmera só com permissão explícita (liberada ao parar), sem áudio, sem gravação de vídeo bruto,
nome de arquivo nunca sai do navegador, sujeitos fictícios, segredos fora do Git. A URL pública
da demo ainda não existe.
