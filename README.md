# FallGuard Intelligence — protótipo experimental

> **Aviso:** protótipo experimental de detecção de possíveis quedas e coordenação de resposta.
> Não é um dispositivo médico, não previne quedas, não aciona serviços de emergência reais e
> não tem validação clínica. Todo funcionamento é em **modo de teste**. Ver [docs/PRD.md](docs/PRD.md).

Combina evidências visuais (pose estimada **localmente** no navegador, sem upload de frames) e
inerciais (replay), com um motor determinístico de fusão tardia, sinalização de cobertura por
modalidade e trilha de auditoria de incidentes (recebido ≠ reconhecido ≠ resolvido).

## Estrutura

```
web/       React + TypeScript + Vite: captura (/spike.html), painel do cuidador (/care)
backend/   FastAPI único: sessões de demo, evidências idempotentes, incidentes + timeline
docs/      PRD, ADRs, limitações e verificação de datasets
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
npm run dev
```

Fluxo do vertical slice (G1): `/spike.html` cria uma sessão de demo, roda a pose localmente e,
quando o detector por regras gera uma evidência candidata, envia **só as features** ao backend,
que abre um incidente `CANDIDATE`. `/care`, no mesmo navegador, mostra o incidente e a timeline.

### API (G1)

| Método | Rota | O que faz |
|---|---|---|
| POST | `/v1/demo/sessions` | Cria sessão efêmera (token Bearer, 24 h) com sujeito fictício |
| POST | `/v1/evidence` | Ingestão idempotente por `(session_id, event_id)`: 201 nova, 200 duplicata, 409 conteúdo diferente |
| GET | `/v1/incidents` | Incidentes da própria sessão |
| GET | `/v1/incidents/{id}/timeline` | Evidências e transições (outra sessão → 404) |

### Testes

```bash
cd backend && uv run pytest            # API sobre PostgreSQL real (banco descartável)
cd web && npm test                     # qualidade RF05 + detector + contrato (21)
cd web && npx playwright install chromium && npm run e2e   # privacidade + /care (8, ~4 min)
```

## Decisões-chave

- [ADR-0001](docs/ADR/0001-captura-pose-local.md) — pose local no navegador com MediaPipe; nenhum frame sai do cliente.
- [ADR-0002](docs/ADR/0002-fusao-tardia-deterministica.md) — late fusion determinística, só com associação temporal confirmada; ausência de sinal é `unknown`, não zero.
- [ADR-0003](docs/ADR/0003-privacidade-minimizacao.md) — minimização, sessões efêmeras, zero imagem no servidor.

## Captura e pose

Com o dev server do web rodando, abra <http://localhost:5173/spike.html>:

- **Escolher vídeo autorizado** — replay local de um arquivo de vídeo do seu computador.
- **Habilitar webcam** — captura ao vivo após permissão explícita; "Parar" libera a câmera.

O MediaPipe Pose Landmarker roda 100% no navegador. O wasm e o modelo são servidos pela própria
origem: `npm run assets` copia/baixa com SHA-256 fixado e roda sozinho antes de `dev`/`build`.
A CSP `connect-src 'self'` bloqueia qualquer conexão externa, inclusive a telemetria do
MediaPipe (ver ADR-0003 e `docs/LIMITATIONS.md`). Nenhum frame é enviado a servidor.

Amostra sintética autoral para exercitar o replay: `data/samples/synthetic-walk-fall.{mp4,webm}`
(fora do Git, ver `data/samples/MANIFEST.md`; rotulada SYNTHETIC). Ela **não** exercita o
detector de ponta a ponta; para captura real use um vídeo seu ou a webcam.

## Dados

Nenhum dataset é versionado ou redistribuído aqui. Candidatos e pendências de licença:
[docs/DATASET_CANDIDATES.md](docs/DATASET_CANDIDATES.md). Amostras de vídeo usadas no
desenvolvimento são autorais/sintéticas e ficam fora do Git (`*.mp4` ignorado).

## Segurança / privacidade

Sem câmera sem permissão explícita (e liberada ao parar), sem áudio, sem gravação de vídeo
bruto, sem dados pessoais na demo pública, segredos fora do Git (`.env*` ignorado).
