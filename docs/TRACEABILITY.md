# Matriz de rastreabilidade RF → código → testes → status

Fonte dos requisitos: `docs/PRD.md` v1.1 §7. Atualizada a cada mudança que afete um requisito.

**Escala:** 1 Não iniciado · 2 Em desenvolvimento · 3 Implementado · 4 Validado tecnicamente ·
5 Aguardando validação humana · 6 Aceito pelo PO (só o PO concede).

"Validado tecnicamente" = critério verificado por teste automatizado no escopo indicado, sem
humano. Testes sintéticos nunca contam como validação em humanos.

Pendências humanas: `docs/HUMAN_VALIDATION_BACKLOG.md` (HV-xx). Nenhum requisito está
acima de 4 enquanto houver validação humana pendente; o status 5 fica reservado para quando
a validação humana for executada e aguardar o PO (6 só o PO concede).

## Gates (PRD §11)

| Gate | Status | Motivo |
|---|---|---|
| G0 | **Não aprovado** | Licenças verificadas na fonte em 16/12 (FallAllD CC BY 4.0; UR Fall CC BY-NC-SA 4.0; UP-Fall, UMAFall, KFall sem licença; SisFall, FARSEEING não verificados), mas nenhum dataset aprovado e obtido pelo PO; captura validada só com sintético; nenhuma fonte humana autorizada; evidência Nexus não registrada |
| G1 | **Não aprovado** | Cadeia entrada → evidência → incidente → cuidador implementada, mas nenhuma entrada real passou por ela (HV-01) |

## Requisitos

| RF | Pri | Status | Arquivos | Testes | Pendente para aceite |
|---|---|---|---|---|---|
| RF01 | P0 | 3 | `backend/app/main.py`, `backend/app/store.py`, `web/src/api.ts`, `web/src/demo/DemoPage.tsx`, `web/src/App.tsx` | pytest `test_session_creation_*`; e2e `routes.spec` (`/demo` inicia sessão isolada sem login/dados pessoais; pedido manual; reinício) | URL pública: artefatos em `deploy/` prontos, mas deploy exige host/domínio/credenciais do PO e não foi executado/verificado |
| RF02 | P0 | 4 | `web/src/samples.ts`, `samples/catalog.json`, `web/scripts/build-sample-manifest.mjs`, `SpikePosePage.tsx` | `samples.test.ts`; e2e `replay com CSP…` (rótulo SYNTHETIC pelo manifesto), `arquivo fora do manifesto…` | Técnico ok: rótulo/ID/proveniência por hash do manifesto, sem escolha manual. Falta replay humano autorizado (HV-01) |
| RF03 | P0 | 4 | `SpikePosePage.tsx`; CSP em `web/index.html`, `web/spike.html` | e2e `privacy.spec` (replay), `webcam.spec` (câmera fake): 0 requisições externas, 0 uploads com mídia/>16 KiB (corpo HTTP e WebSocket inspecionados), trilhas `ended` ao parar, sem áudio | Técnico ok (Chromium headless, câmera fake). Falta webcam real (HV-02); Firefox/Safari não testados |
| RF04 | P0 | 4 | `SpikePosePage.tsx` (`cameraErrorMessage`) | e2e `camera-denied.spec` (permissão negada pela política do Chromium via CDP), `camera-absent.spec` (sem dispositivo) | Firefox/Safari não testados |
| RF05 | P0 | 4 | `web/src/pose/quality.ts` | `quality.test.ts` (sintético) | HV-03, HV-04 |
| RF06 | P0 | 4 | `web/src/imu/imu.ts` (`imu-rules-v1`), `web/src/imu/replay.ts`, `tools/fixtures/gen_synthetic_imu.py`, `samples/catalog.json`, `backend/app/validation.py` | Vitest `imu.test.ts`, `replay.test.ts`; pytest `test_rf06_*`, `test_imu_semantics_reject_incoherent_evidence` | Validado só com fixture SINTÉTICA autoral; replay de dataset real (M03) depende de licença/aprovação do PO |
| RF07 | P0 | 4 | `web/src/imu/imu.ts` (gap/unidade desconhecida → INVALID + motivo), `backend/app/validation.py` | Vitest `imu.test.ts` (gap, unidade desconhecida); pytest `test_rf07_*`, `test_rf06_unknown_unit_*` | — |
| RF08 | P0 | 4 | `backend/app/fusion.py` (`fusion-rules-v1`), `store._assess_fusion`/`_attach_fusion` | pytest `test_rf08_*` (fusão nos dois sentidos; regras na timeline), bordas: duplicata, tardia, fora de ordem entre modalidades | Só evidências SINTÉTICAS: não há dataset pareado licenciado (PRD §5); sem alegação de ganho validado (H02) |
| RF09 | P0 | 4 | `backend/app/main.py` (subject_ref da sessão), `backend/app/validation.py`, `backend/app/fusion.py` (sessão/sujeito/janela) | pytest `test_subject_must_belong_to_session`, `test_rf09_*` (fora da janela, outra sessão) | — |
| RF10 | P0 | 4 | `backend/app/fusion.py` (`fusion:divergent_signal`, `retains_incident`, `no_auto_cancel`), `store._attach_fusion` | pytest `test_rf10_*` (aberto, resolvido, ACKNOWLEDGED intocado; divergência fora da janela não anexa) | — |
| RF11 | P0 | 4 | `backend/app/coverage.py` (`coverage-rules-v1`), `backend/app/db/migrations/0002_coverage.sql`, `store.record_heartbeat`, `events.py`, `web/src/pose/heartbeat.ts`, `SpikePosePage.tsx`, `MonitorPage.tsx`, `CarePage.tsx` | pytest `test_coverage.py` (relógio virtual: limites 6/12 s exatos, recuperação, parada explícita, fora de ordem, novo stream, desvio de relógio; mutação no limite falha), `test_sse.py`; Vitest `heartbeat.test.ts`; e2e `RF11/RF12…`, `RF11: webcam (fake)…`, `routes.spec` (IMU sintético) | Compreensão pelo cuidador (HV-06); IMU vem de replay SINTÉTICO (sem dataset/relógio) |
| RF12 | P0 | 4 | `backend/app/coverage.py` (`aggregate` → NO_COVERAGE), `CarePage.tsx` (aviso SEM COBERTURA) | pytest `test_rf12_losing_all_coverage_keeps_incident_open`, `test_aggregate`; e2e `RF11/RF12…` (incidente segue aberto em CHECK_IN) | Revalidar com fontes reais (IMU vem de replay SINTÉTICO) |
| RF13 | P0 | 4 | `backend/app/main.py` (`POST /v1/incidents/manual`), `store.manual_incident`, `incidents.py` | pytest `test_rf13_*`; e2e `RF13/RF17/RF18/RF19…` | Pedido manual sem sensores vira alerta de TESTE (ALERT_SENT); botão também no /care e /demo |
| RF14 | P0 | 4 | `store._create_candidate` → `CHECK_IN` (`checkin-rules-v1`), `CarePage.tsx` | pytest `test_rf14_*`; e2e `RF14/RF16…` | Compreensão pelo usuário (HV-05) |
| RF15 | P0 | 4 | `store.check_in`, `store.apply_checkin_timeouts`, `_checkin_loop` (`FG_CHECKIN_TIMEOUT_S`=10 s), `incidents.py` | pytest `test_rf15_*`; e2e `RF13/RF17…` | Timeout validado com relógio injetado; nenhum contato real |
| RF16 | P0 | 4 | `store.check_in` (`user_reported_ok` → RESOLVED), `CarePage.tsx` | pytest `test_rf16_*`, `test_rf21_*`; e2e `RF14/RF16…` | — |
| RF17 | P0 | 4 | `store.receipt` (`receipt-rules-v1`), `CarePage.tsx` (confirmação técnica via SSE) | pytest `test_rf17_*`; e2e `RF13/RF17…` | — |
| RF18 | P0 | 4 | `store.acknowledge` (`ack-rules-v1`), `CarePage.tsx` | pytest `test_rf17_rf18_rf19_*`; e2e `RF13/RF17…` | — |
| RF19 | P0 | 4 | `store.resolve` (`resolve-rules-v1`), `CarePage.tsx` | pytest `test_rf17_rf18_rf19_*`; e2e `RF13/RF17…` | — |
| RF20 | P0 | 4 | `backend/app/store.py`, `backend/app/db/migrations/0001_initial.sql` | pytest idempotência; `test_postgres.py` (20 entregas simultâneas → 1 incidente; corrida de sequência; mutação sem locks falha); e2e care | Revalidar quando houver alertas (sem alerta duplicado) |
| RF21 | P0 | 4 | `backend/app/store.py` (`delay_s`, `ordering`), `backend/app/validation.py` | pytest `test_regressive_sequence_*`, `test_rf21_late_evidence_does_not_regress_resolved_incident` | Evento tardio não reabre nem regride incidente resolvido |
| RF22 | P0 | 4 | `web/src/care/CarePage.tsx`, `web/src/sse.ts`, `MonitorPage.tsx`, `DemoPage.tsx`, `SpikePosePage.tsx`, `backend/app/events.py` | e2e `backend indisponível…`, `SSE: após queda, reconecta…`, `SSE: sessão apagada…`, `failures.spec` (/demo, /monitor e /spike com backend fora → falha visível, sem confirmação falsa); pytest `test_sse.py` | — |
| RF23 | P0 | 4 | `store.py`, `CarePage.tsx`, `web/src/incidents/IncidentPage.tsx` | pytest timeline; e2e care; e2e `routes.spec` (`/incidents/{id}`); e2e `failures.spec` (evidência fora de ordem/atraso visível) | Cobertura `UNKNOWN` exibida como DESCONHECIDA (ausência de sinal ≠ segurança); compreensão pelo cuidador (HV-06) |
| RF24 | P0 | 4 | `backend/app/main.py` (`DELETE /v1/demo/session`, purgador), `backend/app/store.py`, `web/src/api.ts` (`restartDemo`), `CarePage.tsx` | pytest `test_cleanup.py` (cascata total, outra sessão intacta, purga só expiradas, purgador em background); e2e `RF24: reiniciar…`, `RF24: falha de rede…` | Botão também na rota `/demo` quando ela existir |
| RF25 | P0 | 4 | `backend/app/main.py` (`SubjectDep`/`CaregiverDep`), `backend/app/store.py` (`principal_for_token`), `backend/app/db/migrations/0003_demo_roles.sql`, `web/src/api.ts`, `web/src/sse.ts` | pytest `test_roles.py` (SUBJECT × CAREGIVER, 403 por papel, isolamento entre sessões); e2e `RF25` (rotas) e isolamento no `/care` | Sem contas reais: credenciais efêmeras de demo no mesmo navegador (`localStorage`) |
| RF26 | P0 | 4 | `backend/app/benchmark.py`, `backend/app/benchmark_scenarios.v1.json`, `backend/app/main.py` (`GET /v1/benchmark`), `web/src/benchmark/BenchmarkPage.tsx` | pytest `test_benchmark.py` (determinismo, matriz fecha, CLI, rota); e2e `routes.spec` (`/benchmark` com rótulo SYNTHETIC, denominadores, comando) | Só cenários SINTÉTICOS autorais; sem split por participante (não há participantes); benchmark em dataset licenciado depende do PO |
| RF27 | P1 | 2 (esqueleto) | `firmware/` (ESP32-C3 + MPU-6050, não compilado/não testado em hardware), `contracts/imu-evidence.v1.json` | pytest `test_contract.py` (envelope IMU LIVE aceito pelo backend) | Firmware não compilado, sem placa/firmware validados, sem captura LIVE real; HV-07/HV-09 pendentes |
| RF28 | P1 | 1 | — | — | — |
| RF29 | P1 | 1 | — | — | — |
| RF30 | P1 | 1 | — | — | — |


## Verificações transversais

| Item | Status | Arquivos | Testes |
|---|---|---|---|
| Validação semântica de evidências (`evidence-validation-v1`) | 4 | `backend/app/validation.py` | pytest `test_semantics.py` (19 rejeições + aceitações); sonda da auditoria: 10/10 rejeitadas |
| Contrato cliente ↔ backend | 4 | `contracts/vision-evidence.v1.json`, `contracts/imu-evidence.v1.json` | Vitest (gera visão) + pytest `test_contract.py` (backend aceita visão e envelope IMU LIVE; placa/firmware não validados) |
| Limpeza de sessões expiradas (PRD §10, ≤ 24 h) | 4 | `backend/app/main.py` (`_purge_loop`, `FG_PURGE_INTERVAL_S`=600 s), `store.purge_expired` | pytest `test_purge_*`, `test_background_purger_*` |
| Acessibilidade /care e /demo (PRD §10) | 4 (técnico) | `web/src/index.css`, `CarePage.tsx`, `DemoPage.tsx`, `SpikePosePage.tsx` | e2e `a11y.spec.ts` (teclado, foco visível, link de pulo, aria-live/alert) e `contrast.spec.ts` (todos os textos de todas as rotas ≥ 4,5:1; títulos grandes ≥ 3:1; tema escuro do sistema e celular; screenshots em test-results) | Leitor de tela real e teste com pessoa idosa (HV-05) pendentes |
| Uso no celular (PRD §10) | 4 (técnico) | `web/src/index.css` (responsivo/touch ≥ 44 px), páginas `/care`, `/demo`, `/monitor`, `/incidents/{id}` | e2e `mobile.spec.ts` (viewport 390×844, toque, sem rolagem horizontal, reconhecer/resolver alcançáveis) | Aparelho físico (iOS/Android) e leitor de tela não testados |
| Fluxo SYNTHETIC de um clique em /demo (demo gravada) | 4 (técnico) | `web/src/demo/DemoPage.tsx`, `syntheticFlow.ts`, `syntheticImu.ts`, `CarePage.tsx`, `IncidentPage.tsx` | e2e `demo-flow.spec.ts` (captura→fusão→/care, reinício, falha visível) | Só evidências SINTÉTICAS; não é detecção real nem validação humana |
| Segurança da superfície pública (PRD §10) | 4 (técnico) | `backend/app/main.py` (limite streaming, CORS ausente), `backend/app/models.py` (validação), `deploy/nginx.conf`, `deploy/Caddyfile`, `deploy/smoke.sh` | pytest `test_security.py` (payload chunked, NaN/Infinity, strings vazias/controle, CORS, logs sem tokens, expiração, config de headers/isolamento) | Tokens em `localStorage` (XSS), sem WAF/rate limit distribuído, logs de proxy podem conter IP; não é pentest |
| Página inicial pública `/` e identidade visual (PRD §10) | 4 (técnico) | `web/src/home/HomePage.tsx`, `web/src/ui/Brand.tsx`, `web/src/ui/InputModeBadge.tsx`, `web/src/ui/SiteHeader.tsx`, `web/src/ui/PoseSkeleton.tsx`, `web/src/ui/PrincipleIcons.tsx`, `web/src/ui/SiteFooter.tsx`, tokens em `web/src/index.css`, `web/public/logo.svg`, `logo-light.svg`, `favicon.svg` | e2e `routes.spec` (`/` com avisos, 3 passos, privacidade, links e selos LIVE/REPLAY/SYNTHETIC); `a11y.spec` (contraste/foco) | Revisão visual com pessoas e leitor de tela não realizadas |
| Roteiro do vídeo (PRD §14) | 3 (documentação) | `docs/DEMO_SCRIPT.md` | — | Gravação com narração humana e entrada real pendente (HV-01, HV-08) |
| Rate limiting (PRD §10) | 4 | `backend/app/ratelimit.py` (`build_rate_limiters`, `client_ip_from_forwarded`), middleware em `backend/app/main.py` | pytest `test_ratelimit.py` (janela deslizante, 429 + Retry-After, `/healthz` isento, padrões de produção, salto confiável da direita contra XFF forjado) | Só o ambiente E2E (`web/playwright.config.ts`) usa limites altos |
| Orientação de TLS e deploy (PRD §10, M10) | 3 (documentação) | `docs/TLS_GUIDE.md`, `deploy/VPS_UBUNTU.md`, `deploy/preflight.sh`, `deploy/smoke.sh`, `deploy/nginx.conf`, `docs/DEPLOY_CHECKLIST.md`, `docs/OPERATIONS.md`, `docs/ARCHITECTURE.md`, `docs/SUBMISSION_DRAFT.md`, `deploy/docker-compose.yml`, `deploy/docker-compose.traefik.yml`, `deploy/Caddyfile`, `deploy/Dockerfile.web`, `.env.example` | `bash -n` em preflight/smoke; preflight e smoke exercitados localmente com comandos simulados (inclui SSE/redirect/headers, sem vazar tokens); `nginx -t` em container validado; `docker compose config` validado; TLS/URL pública/smoke em host real **não verificados** |
| Firmware experimental (ESP32-C3 + MPU-6050) | 2 (esqueleto, não validado) | `firmware/README.md`, `firmware/platformio.ini`, `firmware/src/main.cpp`, `firmware/include/secrets.example.h` | — (não compilado; sem hardware) | Compilar, gravar e validar em bancada (HV-09); não declarar funcionando |
| Evidência de uso do Nexus (M10) | 2 (esqueleto) | `docs/BUILD_EVIDENCE.md`, `tools/collect_build_facts.sh` | script executa a suíte e coleta fatos do Git/versões (executado localmente com `--no-e2e` e com e2e na verificação final) | preencher com provas privadas fora do Git; G0 continua não aprovado |
| SSE por sessão (PRD §8.5) | 4 | `backend/app/events.py`, `web/src/sse.ts`, `CarePage.tsx` | pytest `test_sse.py` (uvicorn real: auth, snapshot, tempo real, heartbeat, isolamento — mutação vaza e falha —, reconexão, fim de sessão); Vitest `sse.test.ts`; e2e SSE (sem polling, recuperação, fim de sessão) |

## Desvios de arquitetura abertos (PRD §8)

| Desvio | Situação |
|---|---|
| Persistência em memória em vez de PostgreSQL | **Resolvido** (ADR-0004): PostgreSQL 16 real, migrações versionadas, timeline append-only no banco |
| Polling em vez de SSE | **Resolvido**: `GET /v1/events/stream` (LISTEN/NOTIFY, snapshot na (re)conexão, heartbeat, `session_ended`); /care sem polling |
| Backend não modular (gateway/coverage/detection/fusion/incidents/alerts/benchmark) | Em correção, módulo a módulo |
| Rotas `/demo`, `/monitor`, `/incidents/{id}` e `/benchmark` | Implementadas; `/spike.html` permanece como captura de pose |
| MediaPipe fora de Web Worker ("quando viável") | Não avaliado |
| `received_at` carimbado só pelo servidor (exemplo do §8.3 o inclui no payload) | Interpretação a confirmar com o PO |
