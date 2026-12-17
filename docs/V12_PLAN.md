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
| `FG_V12_AGENTS` | backend | `0` | valida envelope v2, agentes determinísticos, `fusion-rules-v2`, cobertura adaptativa |
| `FG_V12_MOBILITY` | backend | `0` | eventos candidatos de mobilidade (passos, cadência, tropeço, escadas, atividade, tendências) |
| `FG_V12_GEO` | backend | `0` | comparação de trajetos com consentimento explícito (fixtures sintéticas até Q11) |
| `FG_LLM_ENABLED` | backend | `0` | resumo opcional via Gemini (requer chave no servidor e aprovação de custo Q10) |
| `VITE_V12_UX` | web | — (não implementada) | **Corte registrado:** a UX web v1.2 (cobertura por dispositivo, linha do tempo, tendências pt-BR/EN) não foi entregue nesta rodada; ver `docs/LIMITATIONS.md` e `docs/TRACEABILITY.md` |

## Bloqueios e perguntas ao PO

- `docs/QUESTIONS_FOR_PO.md`: Q10 (Gemini: custo/tetos/modelo), Q11 (fontes de mapa/elevação,
  licença e custo), Q12 (proposta de mudança do CLAUDE.md para citar a v1.2 como fonte do
  trabalho novo). Nada disso foi decidido pelo engenheiro.
