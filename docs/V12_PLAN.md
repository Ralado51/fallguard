# Plano de execução e integração — FallGuard v1.2

Decisão do PO: `docs/PO_DECISION_v1.2.md`. PRD rascunho: `docs/PRD_v1.2.md`.
Baseline congelada: tag `v1.1-stable` em `aa89b03` (não mover). A `main` **não** é alterada
até aprovação explícita do PO de merge/deploy.

## Branches e worktrees

| Frente | Branch | Worktree | Dono do diretório | Flag (padrão) |
|---|---|---|---|---|
| Fundação (Passo 0) | `integration/v1.2` | repo principal | `contracts/v1.2/`, `docs/` (PO_DECISION, PRD_v1.2, V12_PLAN), `backend/tests/test_contracts_v12.py` | — |
| 1 Android Mobile | `feat/android-mobile` | `../fg-android-mobile` | `android/` | app desligado por padrão (sem envio automático) |
| 2 Wear OS | `feat/wear-os` | `../fg-wear-os` | `wear/` | app desligado por padrão |
| 3 Firmware ESP32 | `feat/esp32-firmware` | `../fg-esp32-firmware` | `firmware/` | compilação/gravação manual |
| 4 Agentes e fusão | `feat/agents-fusion` | `../fg-agents-fusion` | `backend/app/agents/`, `backend/app/fusion*.py`, `backend/app/coverage*.py`, `backend/app/gateway*.py` | `FG_V12_AGENTS=0` |
| 5 Mobilidade | `feat/mobility` | `../fg-mobility` | `backend/app/mobility/`, `docs/DATASET_CANDIDATES.md` (seção v1.2) | `FG_V12_MOBILITY=0` |
| 6 Geo e rotas | `feat/geo` | `../fg-geo` | `backend/app/geo/` | `FG_V12_GEO=0` |
| 7 LLM e UX | `feat/llm-ux` | `../fg-llm-ux` | `backend/app/llm/`, `web/src/` (UX v1.2), `web/src/i18n/` (chaves novas) | `FG_LLM_ENABLED=0`, `VITE_V12_UX=0` |
| 8 QA e auditoria | `feat/qa-audit` | (sem worktree de código) | `docs/audit/` | — |

As worktrees das frentes partem do commit de fundação em `integration/v1.2` (que é
`v1.1-stable` + documentos e contratos congelados do Passo 0), e não diretamente de
`v1.1-stable`, para que os contratos compartilhados e seus testes existam em cada frente.
Nenhum arquivo de contrato pode ser alterado por uma frente; mudança de contrato exige
registro aqui, atualização dos testes `backend/tests/test_contracts_v12.py` e revisão da
frente 8.

Regra de conflito: cada frente só adiciona/edita arquivos do seu diretório dono. `main.py`,
`store.py`, `models.py`, `docs/TRACEABILITY.md`, `docs/LIMITATIONS.md` e
`docs/HUMAN_VALIDATION_BACKLOG.md` são editados **na integração** (ou por quem integrar),
nunca simultaneamente em duas frentes.

## Dependências

```
fundação (contratos v1.2)
 ├── frontes 1, 2, 3 (apps/firmware)  ── dependem só dos contratos; validação física = HV
 ├── frente 4 (agentes/fusão/gateway v2) ── depende dos contratos; habilita eventos derivados
 │    ├── frente 5 (mobilidade) ── consome envelope v2 / publica eventos derivados
 │    └── frente 6 (geo) ── independente; provedores externos bloqueados por Q11
 ├── frente 7 (LLM/UX) ── depende dos contratos (llm-summary.v1.json); provedor real bloqueado por Q10
 └── frente 8 (QA/auditoria) ── revisa todas as integrações
```

## Critérios de integração (por frente, em `integration/v1.2`)

1. Suíte completa v1.1 verde: `uv run pytest -q` (backend), `npm test` (Vitest), `npx
   playwright test` (E2E) e `npm run lint` + `npx tsc -b --noEmit`.
2. Testes da frente verdes; testes de contrato v1.2 verdes.
3. Flag nova desligada por padrão; com flag desligada, resposta/comportamento igual à v1.1.
4. Nenhum P0 regride; nenhum segredo, `.env`, dataset, print ou vídeo versionado.
5. Linguagem sem alegação clínica/eficácia/prevenção; entradas rotuladas LIVE/REPLAY/SYNTHETIC
   com proveniência; "não compilado"/"não testado" explícito quando for o caso.
6. Relatório curto da frente (o que foi verificado / o que não foi) anexado à descrição do
   merge/commit ou em `docs/audit/`.
7. Revisão da frente 8 (QA) sem achados bloqueantes abertos.

## Ordem de integração sugerida

1. Frente 4 (gateway v2/agentes/fusão/cobertura adaptativa) — base para 5.
2. Frente 5 (mobilidade) e frente 7 (LLM/UX) — independentes entre si.
3. Frentes 1, 2, 3 (código de dispositivo; "não compilado" neste ambiente).
4. Frente 6 (geo; só fixtures sintéticas até Q11).
5. Frente 8 (auditoria final e regressão completa) e atualização de TRACEABILITY/LIMITATIONS/
   HUMAN_VALIDATION_BACKLOG na integração.

## Flags

| Flag | Onde | Padrão | Efeito quando ligada |
|---|---|---|---|
| `FG_V12_AGENTS` | backend | `0` | gateway v2 (`POST /v1/v2/evidence`, `POST /v1/v2/coverage/heartbeat`, `GET /v1/v2/coverage`), agentes determinísticos, `fusion-rules-v2`, cobertura adaptativa, eventos SSE `v2_evidence`/`v2_coverage`; também exigida por `/v1/v2/mobility/analyze` |
| `FG_V12_MOBILITY` | backend | `0` | `POST /v1/v2/mobility/analyze` (caminho de produção consulta a flag): eventos candidatos de mobilidade persistidos via gateway v2 |
| `FG_V12_GEO` + `FG_GEO_PROVIDER=google` | backend | `0` / `synthetic` | provedor Google Maps Platform (Elevation + Routes pedestre), chave só no servidor `GOOGLE_MAPS_API_KEY`, tetos diário/mensal, cache TTL ≤ 30 dias; qualquer chamada real exige aprovação do PO (Q11) |
| `FG_LLM_ENABLED` | backend | `0` | campo `ai` no `GET /v1/incidents/{id}/summary` (Gemini opcional; sem chave → fallback determinístico); com a flag desligada a resposta é idêntica à v1.1 |
| `VITE_V12_UX` | web | `0` | cartão de cobertura por dispositivo (`/care`), eventos v1.2 com fonte/dispositivo e rótulo "gerado por IA" só quando `ai.kind == AI_GENERATED` (fallback determinístico destacado) |

Decisão de ordem de erros do gateway v2: com a flag desligada, as rotas `/v1/v2/*`
respondem **404 antes de 401** (não expõem dados nem exigem credencial; apenas indicam que a
capacidade v1.2 está desligada). Com a flag ligada: 401 sem token, 403 papel errado, 409
conflito de idempotência, 422 contrato inválido.

## Bloqueios e perguntas ao PO

- `docs/QUESTIONS_FOR_PO.md`: Q10 (Gemini: custo/tetos/modelo), Q11 (fontes de mapa/elevação,
  licença e custo), Q12 (proposta de mudança do CLAUDE.md para citar a v1.2 como fonte do
  trabalho novo). Nada disso foi decidido pelo engenheiro.

## Trabalho futuro — câmera ambiente (rc17, 19/12/2026)

- **RTSP/ONVIF:** câmeras IP e ONVIF não são suportadas nesta entrega (sem gateway novo, sem
  contrato novo). O processamento de pose continua 100% no navegador; um gateway RTSP/ONVIF
  exigiria decisão de arquitetura, processamento no servidor e política de privacidade próprias.
- **Múltiplas câmeras:** hoje cada câmera ambiente é um dispositivo `WEBCAM` identificado por
  `camera:<cômodo>` (um heartbeat/envelope por página aberta). Várias câmeras simultâneas por
  sessão, correlação entre cômodos e troca de câmera sem recarregar ficam para depois.
- **Política de câmera ambiente:** posicionamento fixo voltado à área de circulação, aviso
  visível (“Câmera ativa · só pontos do corpo · nenhum vídeo sai do aparelho”), nenhum frame
  ou vídeo enviado, consentimento de quem é filmado, onde instalar e por quanto tempo manter
  os pontos derivados são decisões de produto/privacidade que o PO ainda precisa fixar antes
  de uso com pessoas reais. Nada disso foi decidido pelo engenheiro.
