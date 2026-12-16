# FallGuard Intelligence — protótipo experimental

> **Aviso:** protótipo experimental de detecção de possíveis quedas e coordenação de resposta.
> Não é um dispositivo médico, não previne quedas, não aciona serviços de emergência reais e
> não tem validação clínica. Todo funcionamento é em **modo de teste**. Ver [docs/PRD.md](docs/PRD.md).

Combina evidências visuais (pose estimada **localmente** no navegador, sem upload de frames) e
inerciais (replay), com um motor determinístico de fusão tardia, sinalização de cobertura por
modalidade e trilha de auditoria de incidentes (recebido ≠ reconhecido ≠ resolvido).

## Estrutura

```
web/       React + TypeScript + Vite (demo de frontend; spike de pose em /spike)
backend/   FastAPI único (app/main.py — esqueleto; módulos chegam no G1)
docs/      PRD, ADRs e verificação de datasets
```

## Rodar localmente (sem Docker)

Pré-requisitos: Node ≥ 20 e [uv](https://docs.astral.sh/uv/) com Python ≥ 3.12.

```bash
# backend (http://localhost:8000, docs em /docs)
cd backend
uv sync
uv run uvicorn app.main:app --reload

# web (http://localhost:5173)
cd web
npm install
npm run dev
```

## Decisões-chave

- [ADR-0001](docs/ADR/0001-captura-pose-local.md) — pose local no navegador com MediaPipe; nenhum frame sai do cliente.
- [ADR-0002](docs/ADR/0002-fusao-tardia-deterministica.md) — late fusion determinística, só com associação temporal confirmada; ausência de sinal é `unknown`, não zero.
- [ADR-0003](docs/ADR/0003-privacidade-minimizacao.md) — minimização, sessões efêmeras, zero imagem no servidor.

## Dados

Nenhum dataset é versionado ou redistribuído aqui. Candidatos e pendências de licença:
[docs/DATASET_CANDIDATES.md](docs/DATASET_CANDIDATES.md). Amostras de vídeo usadas no
desenvolvimento são autorais/sintéticas e ficam fora do Git (`*.mp4` ignorado).

## Segurança / privacidade

Sem câmera sem permissão explícita (e liberada ao parar), sem áudio, sem gravação de vídeo
bruto, sem dados pessoais na demo pública, segredos fora do Git (`.env*` ignorado).
