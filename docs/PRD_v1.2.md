# FallGuard — PRD v1.2 (rascunho)

**Status:** rascunho elaborado pelo engenheiro a partir da decisão oficial do PO
(`docs/PO_DECISION_v1.2.md`, 17/12/2026). **Não substitui** `docs/PRD.md` v1.1, que permanece
como baseline histórica e fonte oficial da versão submetida até aprovação explícita do PO.
Este documento não altera prioridades nem requisitos da v1.1 (P0 continua P0, P1 continua P1);
acrescenta os requisitos RF31–RF38 da v1.2.

Produto experimental em modo TEST. **Não é dispositivo médico.** Sem validação clínica, sem
alegação de prevenção, eficácia ou superioridade. Nenhuma queda humana é provocada.

## 1. Princípios

1. **Segurança primeiro e LLM fora do caminho crítico.** Detecção, fusão, incidente, alerta e
   escalonamento são determinísticos e auditáveis. O LLM (Gemini, opcional) só gera texto de
   contexto a partir de fatos estruturados já registrados; não controla incidentes, não cancela
   alertas, não classifica risco e não diagnostica.
2. **Toda entrada é rotulada** `LIVE`, `REPLAY` ou `SYNTHETIC`, com proveniência separada
   (entrada física, fixture sintética autoral, dataset licenciado). Replay e fixture nunca são
   apresentados como captura real.
3. **Cada dispositivo declara o que tem e o que não tem.** Ausência de sensor, de posição ou de
   sincronização de relógio é dado explícito (cobertura adaptativa), nunca inferida.
4. **Feature flag desligada por padrão.** Todo código v1.2 fica atrás de flag (`FG_V12_*`,
   `VITE_V12_*`), isolado, e o comportamento padrão é idêntico à v1.1 (`v1.1-stable`).
5. **Privacidade por padrão.** Sem localização contínua; localização é opcional, com
   consentimento explícito e política de retenção separada. Sem nome, vídeo ou dado pessoal
   enviado a provedor externo. Chaves só no servidor, nunca em arquivo versionado, log ou chat.
6. **Honestidade de evidência.** Nada de métricas, altitude, localização, sensores ou
   desempenho inventados. Medidas de marcha e escadas são **candidatas/experimentais**, sem
   rótulo clínico nem alegação preditiva.
7. **Não regressão P0.** A suíte completa da v1.1 permanece verde em cada integração.

## 2. Matriz de capacidades por dispositivo

Capacidades **declaradas** pelo dispositivo (contrato `contracts/v1.2/capabilities.v2.json`).
O backend trata capacidade ausente como indisponível; nunca presume sensor.

| Dispositivo (`device_kind`) | Sensores | Posição corporal (`body_position`) | Relógio | Transporte | Limites conhecidos |
|---|---|---|---|---|---|
| `PHONE_ANDROID` (Galaxy) | acelerômetro, giroscópio, barômetro se existir | `POCKET`/`HAND`/`UNKNOWN` (declarada) | relógio do aparelho + `clock_state` | HTTPS direto, fila local idempotente, foreground service | Android limita coleta em segundo plano; depende de permissão do usuário |
| `WEAR_OS` (Galaxy Watch) | acelerômetro via `SensorManager`; giroscópio se disponível; **sem** Samsung Health Sensor SDK (exige parceria) | `WRIST` | relógio do relógio + `clock_state` | direto à rede ou via celular (fila idempotente) | bateria e segundo plano limitam amostragem contínua; evento nativo de queda vem do Health Services e é rotulado "algoritmo do relógio, não do FallGuard" |
| `ESP32_C3_MPU6050` | acelerômetro + giroscópio (MPU-6050, I2C 0x68) | `TRUNK`/`CHEST`/`WAIST` (montagem declarada) | NTP + `clock_state` | Wi-Fi + HTTPS com validação de certificado, heartbeat 2 s | NÃO TESTADO em hardware até HV-09; botões e buzzer locais |
| `WEBCAM` (navegador) | pose visual (não IMU) | `FULL_BODY` (quadro inteiro) | relógio do navegador | eventos pelo mesmo gateway | sem barômetro (não está na lista de sensores web do Chrome); processamento local |
| `REPLAY`/`SYNTHETIC` | conforme fixture/dataset | declarada no manifesto | conforme fixture | offline/replay | rotulado; nunca comprova captura real |

**Cobertura adaptativa:** o estado de cobertura (UNKNOWN/AVAILABLE/DEGRADED/UNAVAILABLE/
NO_COVERAGE) passa a ser avaliado por dispositivo + sensor + posição. Um dispositivo sem
barômetro não gera "sensor ausente" falso; gera capacidade "não suportada".

## 3. Arquitetura

- **Mesmo processo FastAPI, sem microserviços.** Módulos: gateway (envelope v2 validado),
  detecção/semântica, **agentes determinísticos orientados a eventos** (`backend/app/agents/`),
  fusão (`fusion-rules-v1` preservada; `fusion-rules-v2` pulso+tronco atrás de flag),
  cobertura adaptativa, incidentes/alertas, mobilidade (`backend/app/mobility/`), geo
  (`backend/app/geo/`, opcional, flag desligada), resumo (`summary.py` determinístico +
  provedor LLM opcional), benchmark.
- **Barramento de eventos:** os agentes assinam eventos de evidência/ciclo de vida no mesmo
  processo; memória compartilhada é o PostgreSQL (append-only na timeline). Idempotência por
  `(session_id, event_id)`. Cada decisão registra `regra+versão` na timeline.
- **Prevenção de contagem duplicada:** um mesmo evento físico visto por dois caminhos (ex.:
  celular e relógio, ou evento nativo do relógio e detector do FallGuard) é deduplicado por
  `(session_id, event_id)` e por chave de correlação temporal declarada na regra.
- **Flags:** backend por variáveis `FG_V12_AGENTS`, `FG_V12_MOBILITY`, `FG_V12_GEO`,
  `FG_LLM_ENABLED` (todas desligadas por padrão); web por `VITE_V12_*`. Com flag desligada, o
  comportamento é o da v1.1.
- **Contratos congelados:** `contracts/v1.2/*.json` + testes de contrato
  (`backend/tests/test_contracts_v12.py`). Alteração de contrato exige registro em
  `docs/V12_PLAN.md` e revisão da frente de QA.

## 4. Requisitos v1.2 (RF31–RF38)

Critérios de aceite verificáveis; nenhum status acima de 4 sem validação humana. Os itens que
dependem de hardware físico ficam marcados **HV** e não bloqueiam os demais.

### RF31 — Celular como fonte IMU LIVE (P1, flag `FG_V12_*` / app Android)
O app Android coleta acelerômetro/giroscópio (e barômetro se existir) e envia o envelope v2
por HTTPS com heartbeat, fila local idempotente e foreground service.
- Critérios: envelope v2 aceito pelo gateway v1.2 validado pelo contrato; idempotência por
  `(session_id, event_id)` sem duplicata; fila local persiste e reenvia após queda de rede;
  `provenance` distingue entrada física de fixture; posição corporal declarada; `clock_state`
  presente; heartbeat alimenta cobertura adaptativa. No ambiente sem JDK/Android SDK: código e
  testes unitários versionados, **"não compilado"** registrado, validação em aparelho = HV-11.
- Fora de escopo: declarar captura LIVE sem aparelho físico.

### RF32 — Fusão multissensor (P1, flag `FG_V12_AGENTS`)
`fusion-rules-v2` combina pulso (`WRIST`) + tronco (`TRUNK`/`CHEST`) e webcam, com janela
temporal, mesma sessão/sujeito, qualidade VALID, e evidência de qualidade divergente sem
cancelamento automático.
- Critérios: regra+versão (`fusion-rules-v2`) na timeline; divergência registrada sem fechar
  incidente; sem duplicação de incidente para o mesmo evento físico; testes com fixtures
  SINTÉTICAS; nenhuma alegação de ganho validado (H02).

### RF33 — Adaptação a qualquer combinação de dispositivos (P1, flag `FG_V12_AGENTS`)
Cobertura adaptativa por dispositivo + sensor + posição; ausência de sensor é capacidade não
suportada, não falha; combinações (só celular, só webcam, celular+webcam, celular+relógio,
placa isolada) produzem estado de cobertura coerente.
- Critérios: tabela de capacidades do contrato; testes para cada combinação; `UNKNOWN` até
  primeiro heartbeat; `NO_COVERAGE` só quando nenhuma fonte disponível; regra+versão na timeline.

### RF34 — Escadas como candidato (P1, flag `FG_V12_MOBILITY`)
Detecção **candidata/experimental** de subida/descida usando acelerômetro + barômetro quando
houver; sem barômetro, candidato com confiança limitada ou ausente.
- Critérios: evento `STAIR_CANDIDATE` no contrato v1.2 com refs de evidência; validado offline
  com fixtures SINTÉTICAS; dataset UCI HAR só se licença confirmada na fonte oficial e
  registrada em `DATASET_CANDIDATES.md`; dataset fora do Git; sem rótulo clínico; escadas reais
  = HV-13.

### RF35 — Marcha como candidato (P1, flag `FG_V12_MOBILITY`)
Passos, cadência, regularidade, oscilações, candidatos de tropeço (`STUMBLE_CANDIDATE`),
`GAIT_WINDOW_SUMMARY`, atividade/inatividade (`ACTIVITY_SEGMENT`), referência individual e
tendências — tudo candidato/experimental.
- Critérios: eventos no contrato v1.2 com refs e versão de regra; duplicidade de contagem
  evitada entre fontes; sem rótulo clínico nem alegação preditiva; fixtures SINTÉTICAS;
  validação humana de marcha = HV-12.

### RF36 — Perfil individual e tendências (P1, flag `FG_V12_MOBILITY`)
Referência individual (baseline da própria sessão/sujeito) e tendências de mobilidade
apresentadas como observação candidata, nunca diagnóstico.
- Critérios: baseline só com dados do próprio sujeito; sem comparação populacional inventada;
  UI pt-BR e EN com aviso de experimental; testes determinísticos; sem dados reais de pessoas.

### RF37 — Wear OS (P1, flag, `wear/`)
App Kotlin para Galaxy Watch via `SensorManager`; envio direto ou via celular; evento nativo de
queda do Health Services rotulado "algoritmo do relógio, não do FallGuard"; posição `WRIST`;
limites de bateria/segundo plano documentados.
- Critérios: código e testes unitários versionados; **não compilado** neste ambiente sem
  JDK/SDK; validação em relógio físico = HV-07; nunca apresentar evento do relógio como
  algoritmo do FallGuard.

### RF38 — LLM de contexto (P1, opcional, flag `FG_LLM_ENABLED` desligada)
Gemini opcional (Q1(b) autorizada): flag, tetos de consumo/custo, timeout, validação de saída,
referências de evidência obrigatórias, fallback determinístico, política explícita de dados
(somente fatos estruturados de sessões de demonstração; sem nome/vídeo), rótulo "gerado por IA".
- Critérios: chave só no servidor (nunca versionada/logada); nenhuma chamada de rede com flag
  desligada; saída validada pelo contrato (`llm-summary.v1.json`) rejeitando campo não
  suportado, afirmação sem referência e ação/diagnóstico/classificação; timeout e falha caem no
  resumo determinístico ou `OMITTED` sem afetar o incidente; teto de chamadas/dia e por sessão
  aplicado; testes com provedor falso identificado como mock de contrato; provedor real pago =
  aprovação e custo do PO (Q10).

## 5. Estratégia de validação

- **Automatizada:** suíte completa v1.1 (pytest, Vitest, Playwright) verde em cada integração;
  testes novos por frente; testes de contrato dos JSON em `contracts/v1.2/`.
- **Offline com fixtures SINTÉTICAS:** mobilidade, fusão, geo (trajetos sintéticos).
- **Datasets licenciados:** só após confirmação da licença na fonte oficial e registro em
  `DATASET_CANDIDATES.md`, baixados fora do Git. UCI HAR (CC BY 4.0 a confirmar na fonte);
  FallAllD (verificar disponibilidade e licença; indício de indisponibilidade em 03/03/2026).
- **Humana (backlog):** celular (HV-11), marcha (HV-12), escadas (HV-13), rotas (HV-14), além
  de HV-07/HV-09/HV-10 já existentes. Nenhuma queda física provocada.

## 6. Riscos

| Risco | Mitigação |
|---|---|
| LLM gerar texto incorreto ou parecer diagnóstico | fora do caminho crítico; entrada só de fatos estruturados com refs; validador rejeita ação/diagnóstico; rótulo "gerado por IA"; fallback determinístico |
| Custo/abuso de provedor externo | flag desligada por padrão; teto por sessão/dia; sem chave no repositório; aprovação do PO antes de ligar |
| Privacidade de localização | opcional, flag desligada, consentimento explícito, retenção separada, sem localização contínua; provedores de mapa só com aprovação (Q11) |
| Regressão P0 | flags desligadas por padrão; suíte v1.1 em cada integração; QA independente |
| Alegação clínica indevida | linguagem candidata/experimental; revisão de claims pela frente de QA |
| Hardware não disponível | código pronto e marcado HV; "não compilado" explícito; nada declarado LIVE sem aparelho |
| Dataset indisponível/licença incerta | confirmar na fonte; usar só fixtures SINTÉTICAS até lá |
| Duplicação de eventos/atividades | idempotência por `(session_id, event_id)` + correlação declarada |

## 7. Plano por frentes e proprietários de diretório

| Frente | Branch | Dono do diretório | Depende de |
|---|---|---|---|
| Android Mobile | `feat/android-mobile` | `android/` | contratos v1.2 |
| Wear OS | `feat/wear-os` | `wear/` | contratos v1.2 |
| Firmware ESP32 | `feat/esp32-firmware` | `firmware/` | contratos v1.2 |
| Agentes e fusão | `feat/agents-fusion` | `backend/app/agents/`, `backend/app/fusion*.py`, `backend/app/coverage*.py` | contratos v1.2, gateway v2 |
| Mobilidade | `feat/mobility` | `backend/app/mobility/`, `docs/DATASET_CANDIDATES.md` (seção v1.2) | contratos v1.2 |
| Geo e rotas | `feat/geo` | `backend/app/geo/` | contratos v1.2, aprovação Q11 |
| LLM e UX | `feat/llm-ux` | `backend/app/llm/`, `web/src/` (UX v1.2 atrás de flag) | contratos v1.2, Q1(b)/Q10 |
| QA e auditoria | `feat/qa-audit` (sem worktree de código) | `docs/audit/` | todas |

Detalhes de integração em `docs/V12_PLAN.md`.
