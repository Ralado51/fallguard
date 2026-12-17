# Arquitetura do FallGuard (protótipo experimental, modo TESTE)

Documento descritivo do que está implementado hoje. Fonte oficial de requisitos:
`docs/PRD.md`. Limitações: `docs/LIMITATIONS.md`.

## Visão geral

```
Navegador (web/)                         VPS (deploy/)
┌──────────────────────────────┐        ┌─────────────────────────────────────────┐
│ Captura local                │        │ Traefik compartilhado (TLS)             │
│  /spike.html  MediaPipe pose │        │   └ web (nginx: SPA + proxy /v1/SSE)    │
│  /monitor     replay IMU     │ HTTPS  │   └ backend (FastAPI) ── PostgreSQL 16  │
│  /demo /care /incidents      │───────►│        evidências, fusão, cobertura,    │
│  /benchmark                  │  /v1   │        incidentes, timeline, SSE        │
└──────────────────────────────┘        └─────────────────────────────────────────┘
```

## Fluxo de dados e o que sai do navegador

1. **Captura local (visão)** — `/spike.html` carrega MediaPipe Pose Landmarker self-hosted
   (wasm/modelo da própria origem, CSP `connect-src 'self'`). Vídeo/webcam são processados no
   navegador; a qualidade do tracking (`quality-v1`, RF05) classifica cada frame. O detector
   por regras (`vision-rules-v1`) emite evidências candidatas com **features resumidas**.
   **Nenhum frame, imagem, áudio ou nome de arquivo sai do navegador.**
2. **Replay IMU** — `/monitor` lê uma série CSV rotulada pelo manifesto (hoje só a fixture
   SINTÉTICA autoral), normaliza unidades, marca janelas inválidas (gap/unidade desconhecida)
   e gera evidências `imu-rules-v1` (também só features).
3. **O que vai ao servidor** — apenas: evidências resumidas (tipo, features numéricas,
   qualidade, detector/versão, modo LIVE/REPLAY/SYNTHETIC, proveniência, sequência, horários),
   heartbeats de cobertura (modalidade, qualidade, stream/sequência), ações de sessão
   (pedido manual, check-in, recebimento, reconhecimento, resolução) e leitura da timeline/SSE.
4. **Backend FastAPI** (`backend/app/`) sobre PostgreSQL:
   - `validation.py`: validação de formato/semântica (`evidence-validation-v1`), rejeita
     incoerência, NaN/Infinity, strings vazias/controle, payload > 16 KiB em streaming.
   - `store.py`: sessões efêmeras (24 h, dois tokens hasheados SUBJECT/CAREGIVER), ingestão
     idempotente por `(session_id, event_id)`, timeline append-only, expurgo periódico.
   - `fusion.py`: fusão tardia determinística (`fusion-rules-v1`) — associa VISION+IMU na
     mesma sessão/sujeito, qualidade válida, janela ±2 s; divergência mantém o incidente e
     registra incerteza (RF10).
   - `coverage.py`: cobertura por modalidade (`coverage-rules-v1`): UNKNOWN → AVAILABLE →
     DEGRADED (≥ 6 s) → UNAVAILABLE (≥ 12 s ou fonte parada); agregado `NO_COVERAGE`.
   - `incidents.py`: ciclo de vida CANDIDATE → CHECK_IN → ALERT_PENDING → ALERT_SENT →
     RECEIVED → ACKNOWLEDGED → RESOLVED, com transições validadas, timeout de check-in de
     demo e nenhum contato real.
   - `events.py`: SSE por sessão via PostgreSQL LISTEN/NOTIFY, snapshot na reconexão e
     heartbeat.
   - `benchmark.py`: benchmark reproduzível só com cenários SINTÉTICOS autorais.
   - `ratelimit.py`: janela deslizante por IP (último salto confiável atrás do proxy).
5. **Interface do cuidador** — `/care` e `/incidents/{id}` consomem SSE/REST same-origin;
   recebem incidentes, cobertura, timeline e evidências; ações de cuidador usam o token
   CAREGIVER.

## Diagrama (Mermaid)

```mermaid
flowchart TD
  subgraph Browser["Navegador (processamento local)"]
    V["/spike.html — vídeo/webcam"] --> P["MediaPipe Pose (local)"]
    P --> Q["Qualidade RF05 (quality-v1)"]
    Q --> D["Detector visual (vision-rules-v1)"]
    I["/monitor — replay IMU CSV (manifesto)"] --> N["Normalização/unidades (imu-rules-v1)"]
    D --> EV["Evidência v1 (só features)"]
    N --> EV
    Q -. heartbeat 2 s .-> HB["Heartbeat de cobertura"]
    N -. heartbeat .-> HB
    UI["/demo, /care, /incidents/{id}, /benchmark"]
  end

  EV -- "POST /v1/evidence (HTTPS, 16 KiB)" --> G["Gateway de evidências (validação semântica)"]
  HB -- "POST /v1/coverage/heartbeat" --> COV["Cobertura por modalidade (coverage-rules-v1)"]
  G --> ST["PostgreSQL: evidências idempotentes + timeline append-only"]
  G --> FUS["Fusão tardia (fusion-rules-v1): sessão+sujeito+janela ±2 s"]
  FUS --> INC["Incidentes: CANDIDATE → CHECK_IN → ALERT_PENDING → ALERT_SENT → RECEIVED → ACKNOWLEDGED → RESOLVED"]
  COV --> UI
  ST --> SSE["SSE /v1/events/stream (snapshot + tempo real)"]
  INC --> SSE
  SSE --> UI
  UI -- "ações (pedido manual, check-in, receipt, ack, resolve)" --> INC
  G --> BM["Benchmark SYNTHETIC (GET /v1/benchmark)"]
```

## Cobertura e ciclo do incidente (estados)

- **Cobertura:** calculada na leitura com relógio do servidor; heartbeats fora de ordem são
  ignorados; cobertura nunca resolve/altera incidentes (RF12).
- **Incidente:** cada transição é validada e registrada na timeline com ator, regra e versão;
  evidência tardia não regride estado já reconhecido/resolvido; um sinal divergente não
  cancela automaticamente um alerta.

## Implantação

`deploy/docker-compose.yml` (modo Caddy alternativo) e
`deploy/docker-compose.traefik.yml` (Traefik compartilhado: só `web`/nginx na rede externa
`proxy`, backend/db em rede interna, sem portas publicadas). Operação e backup:
`docs/OPERATIONS.md`. Segurança/TLS: `docs/TLS_GUIDE.md`.
