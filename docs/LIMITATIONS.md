# Limitações conhecidas

Documento vivo. Cada item diz o que **não** foi verificado ou o que o sistema **não** faz.
FallGuard é um protótipo experimental, sem validação clínica (PRD §2).

## Privacidade e rede (G1)

- **Telemetria do MediaPipe bloqueada, não removida.** `@mediapipe/tasks-vision` 1.4.0 tenta
  enviar logs a `odml.pa.googleapis.com/v1/log`. A CSP `connect-src 'self'` bloqueia o envio
  (verificado em Chromium headless, ver ADR-0003). O código do logger continua no bundle; a
  proteção depende da CSP estar presente.
- **CSP via `<meta>`.** Em produção deve ir também como cabeçalho HTTP (ainda não há servidor de
  produção). A meta tag não cobre `frame-ancestors` nem relatórios de violação.
- **Navegadores testados:** só Chromium headless 160 (Playwright). Firefox, Safari e Chrome
  com GPU real **não** foram testados.
- **Assets do MediaPipe fora do Git.** São gerados por `npm run assets` (roda em
  `predev`/`prebuild`), que **baixa o modelo do Google Storage uma vez** no build/instalação,
  com hash conferido. O navegador do usuário não acessa a CDN; a máquina que faz o build, sim.
- **HMR do Vite em headless:** o WebSocket de dev foi recusado pelo Chromium por
  *Local Network Access checks* (não pela CSP). Isso afeta só o recarregamento em dev.

## Pose (G0/G1)

- **Sem vídeo humano autorizado nos testes automatizados.** O teste usa uma figura palito
  sintética autoral, e o MediaPipe detectou "pose" em parte dos frames dela. Isso prova que o
  pipeline roda, **não** que a detecção em pessoas reais é adequada. Webcam/vídeo humano:
  verificação manual pendente.
- **Desempenho:** em headless com delegate CPU a vazão foi ~2–3 inferências/s; com WebGL por
  software (SwiftShader) cada inferência levou segundos. Os números não representam um
  navegador com GPU real e não servem como medida de latência (PRD §9.2.8).

## Qualidade (RF05) e detector visual (G1)

- **Regras de qualidade `quality-v1` e detector `vision-rules-v1` validados só com landmarks
  sintéticos** (testes unitários: queda rápida, deitar devagar, sentar, inclinar, levantar
  antes de 1 s, tracking degradado, duplicatas). **Não** foram validados com vídeo humano nem
  com a webcam. O caso "só a mão na câmera → DEGRADED" foi testado com esqueletos sintéticos
  que imitam o que o MediaPipe tende a produzir, mas falta conferir com uma mão real.
- **A figura palito sintética não exercita o detector ponta a ponta:** num teste exploratório,
  o MediaPipe alternou entre adequado, degradado e sem pessoa nos frames dela, e nenhuma
  evidência foi gerada.
- **Limiares de engenharia, não clínicos:** inclinação ≥ 60°, queda do quadril ≥ 0,5 tronco,
  transição ≤ 1,5 s, permanência ≥ 1 s, lacuna máxima 0,5 s. Precisam de calibração com dados
  licenciados (PRD §9.2: ajustar em treino/validação e congelar antes do teste).
- **Câmera monocular:** o detector não sabe onde fica o chão. "Quase horizontal + quadril
  desceu" é um evento candidato, não uma queda confirmada.
- **Taxa de quadros baixa** (ex.: CPU fraca) pode fazer a transição rápida passar despercebida
  (a lacuna > 0,5 s cancela a candidata). Isso gera falso negativo, nunca "pessoa segura".

## Backend (G1)

- **Persistência:** PostgreSQL (ADR-0004). Em desenvolvimento, servidor local via `pgserver`
  (só para dev/teste). Sessões expiram conforme `FG_SESSION_TTL_HOURS` (padrão 24 h; 1–720;
  v1.2 usa 720 h) e são apagadas (com todos os dados) por uma limpeza periódica (10 min,
  `FG_PURGE_INTERVAL_S`). Não há backup: apagar é definitivo.
- **Reinício em uma aba:** se a demo for reiniciada no /care, uma aba do spike aberta continua
  com a credencial antiga em memória; os envios dela passam a falhar com "FALHA NA ENTREGA"
  (visível, sem entrega falsa) até recarregar a página.
- **Agrupamento:** evidências VISION e IMU candidatas na mesma janela (±2 s, mesmo sujeito)
  fundem em um incidente (RF08); duas evidências da mesma modalidade ou fora da janela geram
  incidentes distintos. Duplicatas exatas são idempotentes.
- **Cobertura:** o módulo de cobertura existe (`backend/app/coverage.py`, migração
  `0002_coverage.sql`), com estados UNKNOWN/AVAILABLE/DEGRADED/UNAVAILABLE e agregado
  NO_COVERAGE (RF11, RF12). `coverage_snapshot` do incidente registra o estado conhecido no
  instante da criação; `UNKNOWN` significa "sem heartbeat recebido", nunca "coberto".
- **Papéis de demo (RF25):** duas credenciais efêmeras distintas por sessão — SUBJECT (pessoa
  monitorada: evidência, heartbeat, pedido manual, check-in) e CAREGIVER (painel: recebimento
  técnico, reconhecimento, resolução); leitura e stream aceitam ambos. Não são contas reais:
  as duas credenciais ficam no `localStorage` do mesmo navegador.
- **Rate limiting:** janela deslizante em memória por IP (`FG_RATE_LIMIT_RPM`=120/min nas
  rotas `/v1` na v1.1; o override v1.2 usa **600/min** por padrão, ajustável por
  `FG_RATE_LIMIT_RPM` no `deploy.env`; `FG_RATE_LIMIT_SESSION_RPM`=20/min em
  `POST /v1/demo/sessions`), 429 com `Retry-After`. Por processo/instância única; atrás de
  proxy confiável exige `FG_TRUST_PROXY=1`, e o IP do cliente é o **último salto confiável**
  contado da direita. No caminho atual **Traefik → nginx (web) → backend** há dois proxies
  confiáveis: `FG_TRUSTED_PROXY_HOPS=2` (compose base, mantido no override v1.2). Com 1 hop
  a chave do limitador seria o IP do Traefik e todos os clientes cairiam no mesmo balde
  (teste `test_client_ip_uses_trusted_hops_from_right`; cadeia real simulada: remote=nginx,
  `X-Forwarded-For: cliente, traefik` → hops 2 devolve o cliente; hops 1 devolve o Traefik).
  X-Forwarded-For forjado à esquerda é ignorado
  (`test_spoofed_first_xff_is_ignored_by_rate_limit`). Não substitui WAF nem proteção DDoS.
- **TLS e deploy:** orientação em `docs/TLS_GUIDE.md`; passo a passo de VPS Ubuntu em
  `deploy/VPS_UBUNTU.md` (ordem preflight → build na VPS → up → smoke); `deploy/preflight.sh`
  (DNS via dig, portas 80/443, docker/compose, nomes do env sem imprimir valores) e
  `deploy/smoke.sh` verificados só por sintaxe/execução local parcial (dig ausente neste
  ambiente). Healthchecks do Compose (db/backend/web) validados apenas por `docker compose
  config`; o certificado, o smoke em host real, os cabeçalhos servidos pelo Caddy e a URL
  pública **não foram verificados** (dependem de host/domínio do PO). `.env.example` tem só
  nomes; o `.gitignore` mantém `.env` e `.env.*` bloqueados com exceção estreita apenas para
  `/.env.example`.
- **CORS/cabeçalhos:** não há CORS permissivo (API só na mesma origem via nginx/Caddy).
  No modo Traefik (`docker-compose.traefik.yml`), o `web` é nginx (porta interna 8080) na
  rede externa `proxy` + rede interna; `backend`/`db` só na interna, sem portas publicadas,
  sem container privilegiado, sem `docker.sock` e sem expor PostgreSQL. O nginx envia CSP
  (com `'wasm-unsafe-eval'` para MediaPipe/WASM e `worker-src`/`media-src` para workers e
  vídeo local), HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` e
  `Permissions-Policy: camera=(self)` (obrigatório para a webcam), com proxy `/v1`/SSE sem
  buffer e timeout de 3600 s. O `Caddyfile` (modo alternativo) foi alinhado à mesma CSP.
  Validações feitas: `nginx -t` em container e `docker compose config`; **não** exercitados
  em Traefik/Caddy reais. O domínio público não é gravado no repositório: fica só em
  `FG_PUBLIC_HOST` no `.env` da VPS (e os nomes `FG_TRAEFIK_*` em `.env.example`, sem valores).
- **Traefik compartilhado:** o FallGuard não altera o Traefik; depende da rede externa
  `proxy`, entrypoint `websecure` e certresolver `leresolver` (configuráveis por
  `FG_TRAEFIK_*`). `preflight.sh` não exige 80/443 livres; checa DNS, resposta TLS do
  Traefik pelo host, certificado (aviso antes do primeiro up), rede externa e nomes do env.
  `smoke.sh` exige certificado válido, redirect HTTP→HTTPS, CSP/WASM/workers,
  `Permissions-Policy camera=(self)`, `nosniff`, `/healthz`, 401 sem token, sessão com dois
  papéis, benchmark SYNTHETIC e SSE chegando em ≤ N segundos (sem buffer; `FG_SMOKE_SSE_SECONDS`,
  padrão 5). Host do smoke é sempre argumento. Ambos foram testados só localmente com
  comandos simulados; nenhum foi executado contra a VPS real. Passo a passo genérico em
  `docs/DEPLOY_CHECKLIST.md` (placeholder `fallguard.exemplo.com.br`).
- **Rate limiting em produção:** padrões do backend são 120 req/min por IP e 20/min para
  criar sessão (`test_ratelimit.py::test_production_defaults_are_strict`); somente o servidor
  E2E do Playwright sobe os limites para 1000/min. O override v1.2 eleva o limite geral para
  600/min por padrão (`FG_RATE_LIMIT_RPM` no `deploy.env` permite outro valor, ex.: 6000),
  sem alterar a v1.1 (120/min). Validado com `docker compose config`: v1.2 padrão = 600,
  v1.2 com `FG_RATE_LIMIT_RPM=6000` = 6000, v1.1 = 120, e `FG_TRUSTED_PROXY_HOPS` = 2 em
  todos. O limite continua em memória, por processo/instância única; não foi exercitado sob
  carga real nem atrás do Traefik/nginx reais nesta rodada.
- Testes com `fastapi.testclient` (aviso de depreciação do Starlette sobre `httpx`; sem impacto
  funcional hoje).

## Painel /care (G1)

- **Fluxo completo vídeo humano → detector → backend → /care não testado automaticamente.**
  O E2E cobre /care com a evidência enviada pela API no mesmo formato do spike, e verifica que
  o spike cria a sessão no backend. O envio disparado por uma detecção real depende de vídeo
  humano (pendente; ver "Qualidade e detector").
- **Sessão no `localStorage`:** spike e /care precisam estar no mesmo navegador; o token do
  cuidador é separado do token do sujeito (RF25), mas não há login nem acesso de outro
  dispositivo. Sessões antigas sem `caregiver_token` são descartadas e uma nova é criada.
- **SSE:** cada painel aberto mantém uma conexão `LISTEN` dedicada no PostgreSQL (adequado à
  escala da demo; para muitos espectadores, trocar por um único ouvinte com fan-out). Fim de
  sessão é percebido no próximo heartbeat (até 15 s). Conexão silenciosamente morta é percebida
  em até 35 s (watchdog), ou na hora se o navegador sinalizar `offline`. A latência medida em
  teste local (notify → evento) foi < 1 s, sem valor de desempenho (PRD §9.2.8).
- **Ciclo de vida:** check-in, alerta de teste, recebimento técnico, reconhecimento e resolução existem (RF13–RF19), com papéis ainda não separados: o mesmo token de sessão faz todas as ações. O timeout de check-in (padrão 10 s, `FG_CHECKIN_TIMEOUT_S`) é de demonstração. Recebimento é confirmado pelo próprio painel ao ver o alerta via SSE; reconhecer não registra atendimento.
- **Rotas em produção:** o fallback SPA existe no Vite dev/preview e no Caddy de `deploy/`.
  O deploy público **não foi executado nem verificado** (exige host/domínio/credenciais do PO).

## Evidências de construção (M10)

- `docs/BUILD_EVIDENCE.md` é apenas um **esqueleto**: nenhum uso do Nexus, consumo, screenshot
  privado ou vídeo foi registrado ainda. O G0 continua não aprovado por esse motivo.
- `tools/collect_build_facts.sh` coleta só fatos reprodutíveis e não sensíveis (Git, versões,
  contagem de testes ao executar a suíte); não coleta uso do Nexus, desempenho nem validação
  humana e não substitui evidências privadas.

## Logo em produção v1.2 e APKs LIVE (18/12/2026)

- **Logo/favicon 403 no host v1.2:** em 18/12/2026 o host respondia `403` em `/logo.svg`,
  `/logo-light.svg` e `/favicon.svg` (enquanto HTML/assets gerados pelo Vite respondiam 200),
  quebrando o logo no cabeçalho de `/demo`. Causa provada: os arquivos existiam no `/srv`
  (ausentes cairiam no fallback SPA 200), mas o worker nginx não conseguia lê-los; o
  `COPY --from=build /app/web/dist /srv` preserva permissões restritivas do checkout. Fix no
  repo: `chmod -R a+rX /srv` nos estágios nginx/Caddy do `deploy/Dockerfile.web` e checagem
  de logo/favicon no `deploy/smoke.sh`. **Ainda não deployado no host v1.2** (exige aprovação
  do PO); até reconstruir a imagem web, o logo segue 403 em produção.
- **APKs LIVE fora do Git:** gerados em 18/12/2026 `~/fallguard-artifacts/live-apks/`
  (`fallguard-android-live-debug.apk`, `-PfgLiveCapture=true`, 2.905.152 bytes;
  `fallguard-wear-debug.apk`, 6.939.843 bytes) com `SHA256SUMS`. **Não instalados nem
  executados em aparelho/relógio** — nunca exercitados; validação = HV-11/HV-07.

## Polimento v1.2 (18/12/2026, `feat/v12-polish`)

- **`FG_NOINDEX`:** o cabeçalho `X-Robots-Tag: noindex, nofollow` é gerado pelo entrypoint do
  nginx quando `FG_NOINDEX=1` (padrão 0, v1.1 inalterada); o modo Caddy alternativo
  (`deploy/Caddyfile`) não recebe esse cabeçalho. `robots.txt`, `sitemap.xml` e as tags de
  origem (canonical/OG/Twitter) são gerados no build a partir de `VITE_PUBLIC_ORIGIN` (vazio
  por padrão: sem canonical/og:url/sitemap e com `og:image` relativo); com `FG_NOINDEX=1` o
  sitemap não é publicado.
- **Traduções EN:** `README.md` (bloco), `docs/SUBMISSION_DRAFT.en.md`,
  `docs/LIMITATIONS.en.md` (resumo fiel) e `docs/DEMO_SCRIPT.en.md` foram traduzidos pelo
  engenheiro (Claude Code via Nexus) e **não revisados por falante nativo** (HV-10).
- **Capturas e diagramas:** capturas de `/demo`, `/care` e `/monitor` são do fluxo
  **SYNTHETIC** (host v1.2, 18/12/2026); não há captura LIVE de pessoa nem de sensor real.

## Itens P1/P2 ainda não iniciados

- **M13 — classificador leve (Random Forest):** não iniciado. Depende de Q5 (dataset com
  licença confirmada e aprovado pelo PO); sem dados reais, um classificador treinado em
  fixture sintética não teria valor e não foi inventado. Nenhuma métrica de classificação.
- **M16 — pesquisa de alterações funcionais, near-falls, avaliação de risco e prevenção:**
  não iniciado; exige pesquisa com profissionais e dados humanos, fora do escopo do
  engenheiro e sujeito às regras de não alegação clínica/preditiva.

## Casos de falha (PRD §11/§12)

- **Câmera negada/ausente:** mensagem compreensível no spike e replay continua disponível
  (e2e `camera-denied.spec`, `camera-absent.spec`; Chromium headless; Firefox/Safari não testados).
- **Backend fora:** `/care` mostra "Comunicação indisponível" e nunca lista vazia (e2e
  `care.spec`); `/demo` mostra erro sem criar sessão falsa; `/monitor` mostra
  "FALHA NA ENTREGA" sem confirmar envio (e2e `failures.spec`). No `/spike.html`, o botão
  "Simular evidência SINTÉTICA de teste (entrega, sem detecção)" envia uma evidência
  explicitamente rotulada SYNTHETIC para exercitar o estado de entrega sem depender do
  detector (e2e de falha e de aceite em `failures.spec`); não é detecção real nem validação.
- **Queda do SSE:** reconexão com backoff, snapshot ao reconectar e watchdog de heartbeat
  (e2e `care.spec`: queda, reconexão com incidente criado no intervalo, fim de sessão).
- **Evidência duplicada/tardia:** reenvio idempotente não duplica incidente (pytest
  idempotência/concorrência; e2e `/care`); evidência fora de ordem/atrasada registra atraso e
  não regride incidente resolvido (pytest `test_rf21_*`), visível na timeline como "fora de
  ordem" (e2e `failures.spec`).
- Nenhum destes testes substitui validação humana (HV-01…HV-08).

## Firmware da placa (EXPERIMENTAL, NÃO VALIDADO)

- `firmware/` contém apenas um **esqueleto** PlatformIO/Arduino para ESP32-C3 + MPU-6050
  (I2C SDA=GPIO4, SCL=GPIO5, endereço 0x68; GPIO8/9 evitados), com cálculo local esboçado
  das features de `contracts/imu-evidence.v1.json`, NTP (`clock_state`), POST HTTPS com
  validação de certificado (`setCACert`), heartbeat de 2 s, dois botões e buzzer.
- **Compilado** com PlatformIO Core 6.2.0 (platform espressif32 9.0.0, framework Arduino
  4.40000.0; 17/12/2026, toolchain fora do repositório): `esp32c3` SUCCESS (Flash 91,2%,
  RAM 13,1%) e `esp32c3_bench_synthetic` SUCCESS (Flash 89,8%, RAM 12,8%). **Não gravado e
  não testado em hardware**; a placa física ainda não foi validada e **não há firmware
  testado**. Nenhuma fonte IMU LIVE real está em uso; o contrato é só envelope aceito pelo
  backend (teste de contrato).
- **Sonda I2C isolada** (`firmware/probe/main.cpp`, env `esp32c3_i2c_probe`;
  `docs/I2C_PROBE_GUIDE.md`): primeiro teste em hardware da ESP32-C3
  Super Mini com MPU-6050, sem Wi-Fi/rede/segredos; compila (SUCCESS, RAM 4,7%, Flash
  23,9%). **Executada em hardware pelo agente em 17/12/2026 (pendente de aceite do PO):**
  gravação via usbipd em `/dev/ttyACM0` OK; o scan I2C 0x01..0x7F não encontrou **nenhum**
  dispositivo (nem 0x68 nem 0x69) na 1ª captura nem na 2ª (após o PO refazer a solda do G),
  portanto não houve `WHO_AM_I`, CSV, taxa efetiva, repouso ou ruído — logs locais fora do
  Git em `~/fallguard-artifacts/i2c-probe/serial-2026-12-17.log` e `serial-2026-12-17-2.log`.
  O modo de diagnóstico `esp32c3_i2c_diag` (executado em hardware em 17/12/2026; log
  `~/fallguard-artifacts/i2c-probe/serial-diag-2026-12-17.log`) achou pull-up externo em
  GPIO2,4,5 e resposta em `sda=4 scl=5 addr=0x68` com `who_am_i=0x70` (clone; valor apenas
  informado). A diferença em relação ao `NENHUM` das capturas da sonda não foi explicada;
  CSV, taxa efetiva, repouso e ruído ainda não foram medidos.
- **Sonda com sensor lido (17/12/2026):** `esp32c3_i2c_probe` agora lista `0x68` e lê
  `WHO_AM_I=0x70` (log local `~/fallguard-artifacts/i2c-probe/serial-2026-12-17-3.log`);
  CSV a 10,0 Hz (197 linhas/19,6 s); repouso |a|=0,997 g (ax 0,890, ay -0,203, az -0,400 g;
  Z não ≈1 g porque a placa não está com Z para cima), giroscópio médio |g|=2,2 °/s;
  ruído σ ≈0,007–0,009 g e 0,6–1,5 °/s em 20 s sem calibração. **Módulo vendido como
  MPU-6050 com `WHO_AM_I=0x70`** — valor corresponde ao ID do MPU-6500 em
  `RM-MPU-6500A-00` rev. 2.1 (§4.38; MPU-6000/6050 = 0x68 em `RM-MPU-6000A-00` rev. 4.0);
  **o chip não está confirmado** além do WHO_AM_I. Registradores usados e sensibilidades
  (±4 g = 8.192 LSB/g; ±500 °/s = 65,5 LSB/(°/s), `PS-MPU-6500A-01` rev. 1.1) são
  compatíveis com o mapa do MPU-6500. O firmware principal agora lê `WHO_AM_I` (0x75) e
  registra no log (`[fg] mpu_who_am_i=0x..`), sem rejeitar 0x70 e sem alterar o payload v2
  (os contratos v2 proíbem campos extras); os ambientes `esp32c3` e
  `esp32c3_bench_synthetic` passaram a usar `ARDUINO_USB_MODE=1` +
  `ARDUINO_USB_CDC_ON_BOOT=1` (log serial no USB-C nativo da Super Mini; esp32c3 Flash
  91,4%, sobram 112.237 bytes; bench Flash 90,0%). Firmware principal **gravado em
  /dev/ttyACM0 em 17/12/2026** (upload SUCCESS, hash verificado): boot ok, sensor em 0x68
  com `mpu_who_am_i=0x70`. Com `secrets.h` só com o modelo (campos vazios), o log mostrou
  `Wi-Fi indisponível; operação local apenas`; nada foi enviado ao gateway. Depois de o PO
  preencher o `secrets.h` (17/12/2026, 2ª gravação, Flash 91,6%), o Wi-Fi **continuou sem
  conectar** (`wifi:sta is connecting, return error` nas reconexões); `GET /v1/v2/coverage`
  com `caregiver_token` → HTTP 200, `aggregate=NO_COVERAGE`, `coverage=[]`. Causa não
  provada (SSID configurado não corresponde à única rede visível no Windows, 5 GHz; ESP32-C3
  só opera em 2,4 GHz). 3ª tentativa em 17/12/2026 após o PO corrigir o Wi-Fi no
  `secrets.h` (recompilado; `serial-redacted-3.log`): Wi-Fi continua sem conectar. Em
  17/12/2026, após correção do SSID para rede 2,4 GHz (`serial-redacted-4.log`): Wi-Fi
  conectou, NTP `SYNCED`, heartbeat.v2 aceito e `GET /v1/v2/coverage` mostrou
  `ESP32_C3_MPU6050`/`ACCEL`+`GYRO` `AVAILABLE` (age_s=0.18). Evidência v2 `LIVE`
  (`POST /v1/v2/evidence`) **não exercitada** (sem impacto candidato; placa não agitada).
  Ainda sem captura com inclinação manual para comparar.
  A sonda re-varre a cada 5 s quando não há sensor; falta conferir fisicamente alimentação/
  fiação (ver `docs/I2C_PROBE_GUIDE.md` §5).
- **Achado de USB da Super Mini:** o USB-C é o USB Serial/JTAG nativo (GPIO18/19); o env da
  sonda usa `ARDUINO_USB_MODE=1` + `ARDUINO_USB_CDC_ON_BOOT=1` para `Serial` sair pela USB.
  Os ambientes `esp32c3`/`esp32c3_bench_synthetic` do firmware principal também receberam
  essas flags; em hardware (17/12/2026) o log do sketch apareceu na USB (boot, sensor e
  aviso de Wi-Fi vistos na serial).
- Limiares de impacto/queda livre são heurísticos de engenharia, não clínicos nem calibrados;
  sem fila/retry persistente, sem OTA e sem pinning além da CA raiz. Segredos ficam em
  `firmware/include/secrets.h` (fora do Git; `.gitignore`); `secrets.example.h` só tem nomes.

## Fluxo SYNTHETIC de um clique em /demo

- O botão “Rodar demonstração SYNTHETIC de um clique” gera evidências **SINTÉTICAS**
  explicitamente rotuladas (visual + IMU na mesma janela), envia ao backend real para
  demonstrar a fusão e abre `/care`. **Não é detecção real** nem validação em humanos; serve
  para a demo gravada e para o teste E2E do fluxo completo (`demo-flow.spec.ts`).
- “Reiniciar demo” limpa a sessão e o estado do fluxo; erro de backend aparece como alerta
  visível sem navegar para `/care`.

## Qualidade e auditoria de dependências

- Suíte completa executada **3 vezes seguidas** (backend pytest com PostgreSQL real, Vitest
  e Playwright E2E) em 16/12/2026: sem falhas nas três execuções (backend 154, Vitest 43,
  E2E 42 a cada rodada); nenhum teste foi alterado para mascarar instabilidade. Após o fluxo
  SYNTHETIC de um clique, a suíte completa rodou de novo: backend 154, Vitest 43, E2E 45
  passed.
- `pip-audit` (backend): **No known vulnerabilities found**. `npm audit` (web): **0
  vulnerabilities**. Nenhuma dependência precisou ser atualizada; auditorias refletem o
  estado do dia da execução e não garantem ausência futura de vulnerabilidades.

## Revisão de segurança da superfície pública

Correções feitas e cobertas por `backend/tests/test_security.py`:
- **Payload:** limite de 16 KiB aplicado em streaming (cobre `Content-Length` ausente/chunked),
  sem bufferizar o corpo inteiro; mídia/JSON grande → 413.
- **Validação de entrada:** `NaN`/`Infinity` em features e strings vazias/controle em
  identificadores são rejeitados com 422 (resposta de validação sanitizada para não gerar 500).
- **CORS:** nenhum CORS permissivo (sem `Access-Control-Allow-Origin`); API só same-origin.
- **CSP:** `deploy/nginx.conf` e `deploy/Caddyfile` com `'wasm-unsafe-eval'`, `worker-src
  'self' blob:`, `media-src 'self' blob:` (MediaPipe/WASM e vídeo local) e `connect-src 'self'`;
  a CSP `<meta>` do HTML é mínima de propósito (o Vite dev injeta script inline; a CSP estrita
  vai no cabeçalho do proxy em produção).
- **Logs:** backend não registra tokens nem `Authorization` (teste com `caplog`); preflight/smoke
  não imprimem valores.
- **Sessão/tokens:** efêmeros (validade configurável por `FG_SESSION_TTL_HOURS`, padrão 24 h), só hash SHA-256 no banco, papéis SUBJECT/CAREGIVER
  separados, expiração validada; limpeza/expurgo mantidos como já implementados (sem nova
  política de retenção).

O que **não** foi corrigido / segue em aberto:
- Tokens de sessão ficam no `localStorage` (expostos a XSS); não há cookie `HttpOnly` nem
  contas reais — aceitável só para demo com dados fictícios.
- Rate limiting é em memória e por processo (instância única), sem WAF nem proteção DDoS.
- Logs de acesso do proxy/uvicorn podem conter IP do cliente; não há anonimização/expurgo de
  logs configurado.
- Sem monitoramento de tentativas de abuso nem alerta de segurança; CORS/CSP de produção só
  foram validados por config (`nginx -t`, teste estático), não contra o Traefik real.
- Revisão não é pentest nem auditoria independente.

## Identidade visual e página inicial

- Tokens CSS em `web/src/index.css` (`--fg-*`, paleta escuro-teal para o hero e superfícies
  claras para as rotas internas; trocar a paleta só pelos tokens). Hero da home com degradê
  teal, ilustração SVG **original** de esqueleto de pose (pontos/linhas, sem fotos, pessoas
  reais ou logotipos de terceiros), trio de ícones SVG originais, cartões com leve vidro
  (`backdrop-filter`) e faixa de fatos estáticos verdadeiros — sem números inventados,
  depoimentos, avaliações ou selos. Brilhos/neon são decorativos (`aria-hidden`) e as
  animações respeitam `prefers-reduced-motion`; o contraste é fixado por tokens e não muda
  com `prefers-color-scheme`. Cabeçalho (logo) e rodapé (somente texto) consistentes nas
  rotas; `/spike.html` também importa o CSS global. **Sem revisão visual com pessoas**; a
  comparação foi feita por capturas de tela em Chromium headless (desktop tema escuro e
  celular 390×844), fora do Git. A identidade (cabeçalho escuro-teal com navegação, rodapé
  com links ao repositório público, botões primário/secundário/perigo com ícone+texto,
  cartões, tabelas e timelines) foi aplicada em todas as rotas (`/`, `/demo`, `/care`,
  `/monitor`, `/incidents/{id}`, `/benchmark`, `/spike.html`); o conteúdo operacional segue
  em fundo claro de alto contraste. **Sem revisão com pessoas** nem leitor de tela.
- Tokens CSS em `web/src/index.css` (`--fg-*`); logo/favicon SVG originais em `web/public/`.
  Rótulos LIVE/REPLAY/SYNTHETIC usam selos com cor, ícone e texto. A página inicial `/`
  descreve o que o código faz hoje (sessão efêmera com validade configurável, padrão 24 h, limpeza periódica, reinício
  apaga a própria sessão); **não define política de retenção** — isso segue como decisão em
  aberto do PO. Sem revisão visual com pessoas reais; contraste verificado só nos banners/
  alertas principais por teste automatizado; `contrast.spec.ts` verifica todos os textos
  visíveis em todas as rotas (desktop no tema escuro do sistema e celular 390×844) e gera
  screenshots de comparação em `web/test-results/` (fora do Git). Regressão corrigida:
  tokens legados do tema escuro (`--text-h` claro) aplicados sobre fundo claro em h1/h2, e
  line-height herdado que sobrepunha linhas de títulos grandes no `/spike.html`.

## Celular / responsividade

- Layout responsivo verificado em Chromium headless com viewport 390×844 e toque simulado
  (`mobile.spec.ts`): sem rolagem horizontal em `/care`, `/demo`, `/monitor` e
  `/incidents/{id}`; botões/inputs com alvo ≥ 44 px; reconhecer e resolver alcançáveis.
  **Não** testado em aparelho físico iOS/Android nem com leitor de tela.

## Acessibilidade

- Verificado tecnicamente em Chromium headless (`a11y.spec.ts`): navegação por teclado, foco
  visível, link de pulo, nomes acessíveis, `aria-live`/`role=alert` nos avisos e contraste
  calculado ≥ 4,5 nos banners/alertas principais. **Não** houve teste com leitor de tela real
  (NVDA/VoiceOver), zoom de 200% ou pessoa idosa (HV-05 pendente).

## Rotulagem de entradas e testes de câmera (correção pós-auditoria)

- **Rotulagem por manifesto (RF02):** só arquivos cujo SHA-256 consta em `samples/catalog.json`
  (+ mídia local em `data/samples/`) recebem rótulo e proveniência do catálogo. Qualquer outro
  arquivo é `REPLAY` de **fonte não verificada**. O catálogo tem hoje só a amostra SINTÉTICA. Não
  há gravação humana autorizada (HV-01).
- **Câmera nos testes é FAKE** (padrão gerado pelo Chromium, sem pessoa): prova processamento
  local, ausência de upload e liberação da câmera, não detecção em humanos (HV-02).
- **Negação de permissão:** testada no Chromium completo (new headless) via política de
  permissão (CDP). O *headless shell* reduzido reporta a mesma negação como
  `NotSupportedError`, que também tem mensagem própria. Firefox e Safari não foram testados.
- **Fixtures:** geradas por `npm run fixtures` (gerador versionado em `tools/fixtures/`, requer
  `uv`). Fixture ausente faz o teste **falhar**, não pular.

## Validação semântica (correção pós-auditoria)

- **Limiares do detector espelhados:** o backend confere se a evidência respeita as regras
  declaradas pela própria versão do detector (`vision-rules-v1`). Os valores estão duplicados
  em `web/src/pose/detector.ts` e `backend/app/validation.py`; mudar um exige nova versão nos
  dois lados. O teste de contrato (`contracts/vision-evidence.v1.json`) detecta divergência de
  formato, mas não de limiar.
- **Plausibilidade temporal:** tolerância de 5 min sobre o relógio do servidor (futuro) e
  sobre o início da sessão (passado). Não há medição de desvio de relógio do cliente (PRD §8.3,
  modo LIVE).
- **Validação não prova veracidade:** um cliente que siga o contrato consegue forjar uma
  evidência coerente. A validação barra incoerência, não fraude.

## IMU e fusão (RF06–RF10)

- **Sem dataset licenciado:** o replay IMU usa apenas a fixture SINTÉTICA autoral
  (`tools/fixtures/gen_synthetic_imu.py`, rotulada SYNTHETIC pelo manifesto). Nenhum dataset
  foi aprovado/obtido pelo PO (ver `docs/DATASET_CANDIDATES.md`); não há dados pareados reais.
- **Limiares de engenharia, não clínicos:** magnitude ≥ 25 m/s² e velocidade angular ≥ 3 rad/s
  para `POSSIBLE_IMPACT_TRANSITION` (`imu-rules-v1`). Não foram transferidos de cintura para
  pulso com calibração; precisam de dataset licenciado.
- **Fusão tardia só com associação confiável:** mesma sessão e sujeito, ambas com qualidade
  VALID, fontes distintas, janela de ±2 s (`FG_FUSION_WINDOW_S`). Fora disso, evidências viram
  incidentes separados. Não há fusão de três fontes nem fusão com relógio real (P1).
- **Divergência não cancela:** um sinal IMU válido sem impacto registra incerteza na timeline
  (`fusion:divergent_signal`) e mantém o incidente aberto (RF10).
- **Desempenho:** a fixture sintética prova regras e contrato; não mede acurácia nem recall.
- **Contrato de hardware (`contracts/imu-evidence.v1.json`):** define o envelope LIVE
  (`source=IMU`, `kind=POSSIBLE_IMPACT`, features `boot_id`, `clock_state`, `window_s`,
  `sample_rate_hz`, `accel_unit`, `peak_accel_g`, `free_fall_s`, `post_impact_still_s`,
  `orientation_change_deg`, `detector_version=imu-rules-v1`). O backend aceita o envelope e
  o teste de contrato cobre formato/coerência básica, **mas a placa física ainda não foi
  validada e não há firmware testado**; nenhuma fonte IMU LIVE real está implementada
  (relógio/placa é P1, RF27). Não há alegatória de aquisição ao vivo.

## Benchmark (RF26)

- **Somente cenários SINTÉTICOS autorais** (`backend/app/benchmark_scenarios.v1.json`): 12
  cenários (6 FALL / 6 ADL) exercitam as regras determinísticas `vision-rules-v1`,
  `imu-rules-v1` e `fusion-rules-v1`. Os números medem coerência das regras sobre a fixture,
  **não** desempenho clínico, e não substituem avaliação em dataset licenciado.
- **Sem split por participante:** não há participantes reais. O protocolo do PRD §9.2.2 só se
  aplica quando houver dataset autorizado.
- **Latência não medida** (`latency.status = not_measured`); métricas derivadas de contagens
  TP/FP/FN/TN, denominadores explícitos, seed 0 e nenhuma aleatoriedade.
- **Reprodução:** `cd backend && uv run python -m app.benchmark [saida.json]`; o relatório inclui
  commit (ou `unknown` se fora de um checkout Git), hash da fixture e configuração das regras.
- **Alerta de TESTE da fusão no benchmark:** qualquer modalidade candidata (OR); não alega
  ganho de fusão (H02).

## Cobertura (RF11, RF12)

- **IMU sem fonte:** não há replay IMU nem relógio ainda, então a modalidade fica
  `DESCONHECIDA` (nunca "ok") e o agregado nunca chega a `COVERED`.
- **Cobertura de visão vem da aba do navegador:** se a aba do spike for para segundo plano, o
  navegador pausa a captura (`requestAnimationFrame`) e reduz os timers. A cobertura cai para
  degradada/indisponível, refletindo que a câmera deixou de ser processada.
- **Câmera fake nos testes** aparece como `DEGRADADA` (sem pessoa): prova o pipeline de
  heartbeat, não a cobertura com uma pessoa real.
- **Limites (2 s / 6 s / 12 s)** são de engenharia para demo (PRD §8.2). Os E2E usam 3 s / 5 s
  para caberem no tempo do teste.
- **`coverage_snapshot` do incidente** é o estado conhecido no instante da criação; heartbeats
  atrasados não o alteram depois (append-only).

## Resumo determinístico de incidente (RF29/RF30)

- **Não há LLM real.** O resumo exibido é montado por regras determinísticas
  (`incident-summary-deterministic-v1`) só com fatos estruturados da timeline e referências
  internas (`event_id` das evidências; `incident:<id>` quando o incidente não tem evidência de
  sensor, como o pedido manual). O rótulo é sempre "Resumo determinístico (não é IA)".
- **Provedor externo desligado por padrão (v1.2):** `DisabledSummaryProvider` segue padrão;
  o provedor Gemini opcional (`backend/app/llm/gemini.py`, RF38) existe atrás de
  `FG_LLM_ENABLED=0`, exige chave só no servidor e tetos persistidos; **nenhuma chamada real
  ao Gemini foi feita ou testada** (Q10 pendente: modelo/teto/chave do PO). Testes usam
  provedor falso identificado como mock de contrato.
- **Validador de saída:** rejeita campo não suportado, afirmação sem referência de evidência
  (ou referência desconhecida) e ação/classificação/diagnóstico (por nome de campo e por lista
  de termos proibidos em português/inglês). É uma checagem estrutural/heurística, não uma
  prova semântica; provedores falsos nos testes são mocks de contrato.
- **Falha/timeout do provedor:** cai para o resumo determinístico (ou `OMITTED` se nem o
  determinístico puder ser montado); o incidente e a timeline não são alterados. O timeout
  (`timeout_s`, padrão 2 s) não bloqueia o fluxo crítico, mas uma thread lenta do provedor
  pode continuar em segundo plano até terminar (não há cancelamento forçado de thread em Python).
- **Idioma:** fatos/limites do resumo são localizados pelo backend conforme o
  `Accept-Language` enviado pelo cliente (`en` → inglês; padrão pt-BR idêntico à v1.1); o
  payload e o rótulo do contrato não mudam. O campo `ai` (LLM opcional, desligado) continua
  em pt-BR; /care e /incidents/{id} têm textos completos em pt-BR e EN (tradução sem revisão
  de falante nativo, HV-10).

## Fila experimental de entrega no cliente (RF28, P1)

- **Experimental e local ao navegador:** `web/src/outbox.ts` guarda evidências em
  `localStorage` quando a rede/backend cai, reenvia com o mesmo `event_id` (idempotência no
  servidor) e só marca "ENTREGUE" após a resposta do servidor. **Não é o transporte
  relógio–celular real** do navegador. O canal relógio–Android (M12) tem receptor
  experimental no app Android (`WearRelayListenerService` + `RelayInbox` persistente, drenado
  pelo `CaptureService` para a fila idempotente; rota por item no outbox), testado só em JVM
  (`RelayInboxTest`, 7 testes) e compilado (`assembleDebug`); **não validado em relógio ou
  celular físicos** (HV-07/HV-11), sem entrega garantida.
- **Limites de engenharia:** 50 itens na fila, 16 KiB por item (igual ao limite do backend),
  idade máxima de 15 min (depois vira "FALHOU"), backoff exponencial de 1 s até 8 s, itens
  4xx (exceto 429) viram "FALHOU" sem retentar. Se o `localStorage` estiver indisponível, a
  fila fica só em memória.
- **Só enquanto a página está aberta:** a retentativa roda por timer/eventos `online`,
  `storage` e `visibilitychange` da página (sincroniza estado entre abas via `reload()`); não
  há service worker nem background sync. Recarregar a página preserva os itens pendentes
  (lidos do `localStorage`), mas fechar o navegador interrompe as tentativas.
- **M15 (P2):** a parte de software de persistência offline/sincronização entre abas e a
  simulação de 24 h em teste unitário estão implementadas; **testes de bateria e longa duração
  em aparelho físico** (e segundo plano real) não foram executados — HV-16 pendente.
- **Sem limpeza automática de finalizados:** itens entregues/falhados permanecem no
  armazenamento até o limite de 50 (os finalizados mais antigos são descartados ao enfileirar)
  ou até `clearFinalized` ser chamado; o painel filtra pela sessão atual.
- **Testado** em Vitest (unidade, relógio/rede falsos) e E2E em Chromium headless com backend
  local (queda via rota abortada e retorno); não testado em rede celular real nem com
  múltiplas abas disputando a mesma fila.

## Modularização do backend (PRD §8)

- Refatoração sem mudança de comportamento: `detection.py` (especificações dos detectores e
  validação semântica; `validation.py` mantém reexportação de compatibilidade),
  `gateway.py` (limite de payload e ingestão validada), `coverage.py` (regras + casos de uso
  HTTP), `alerts.py` (ações de alerta/ciclo de vida), `incidents.py` (regras + ledger),
  `fusion.py` (regras + persistência da fusão), `benchmark.py`, `summary.py`, `events.py`.
  `store.py` compõe mixins e mantém sessões, cobertura (persistência) e ingestão no banco.
- A extração foi mecânica; nenhum teste exigiu mudança de comportamento. `main.py` continua
  concentrando rotas e dependências HTTP.

## Robustez operacional

- Testes em `backend/tests/test_robustness.py` usam PostgreSQL (`pgserver`) e uvicorn reais em
  subprocessos com diretório descartável:
  - **Reinício do banco com SSE ativo:** o stream SSE aberto termina quando o banco cai; o
    processo do backend permanece vivo e `/healthz` continua respondendo; ao voltar o banco, o
    pool reabre conexões, a sessão e a timeline persistem e uma nova conexão SSE recebe o
    snapshot e volta a receber eventos. Enquanto o banco está fora, requisições que dependem
    do banco falham (comportamento esperado; o cliente reconecta).
  - **Reinício do backend com sessões abertas:** token, sessão, incidentes e timeline
    sobrevivem (estão no PostgreSQL); nova conexão SSE recebe snapshot.
  - **50 sessões concorrentes:** verifica só ausência de erro (todas criam sessão, enviam
    evidência e consultam cobertura). **Não** mede latência, vazão ou capacidade; o pool padrão
    é de 10 conexões (`FG_DB_POOL_MAX`) e cada stream SSE mantém uma conexão LISTEN dedicada —
    escala de demo, não de produção. Não testado com múltiplos workers uvicorn/instâncias.

## MediaPipe em Web Worker

- Avaliado em `docs/ADR/0005-mediapipe-web-worker.md` e **não implementado**. Continua na
  thread principal; nenhum ganho de desempenho foi medido ou alegado. Reavaliar só com
  medição em hardware real e prova de compatibilidade do tasks-vision em worker, mantendo
  verdes os testes de privacidade, webcam, câmera negada/ausente e contraste.

## Internacionalização (opcional)

- pt-BR continua padrão; o seletor visível no cabeçalho alterna para inglês (persistido em
  `localStorage`). Textos em `web/src/i18n/messages.ts`.
- Cobertura: home, `/demo`, `/care`, cabeçalho, rodapé, avisos de protótipo/não é dispositivo
  médico e cartão de resumo (rótulo). **Não traduzidos:** corpo de `/monitor`, `/benchmark`,
  `/incidents/{id}` (exceto cabeçalho/rodapé), `/spike.html` e mensagens de erro detalhadas do
  backend; fatos/limites do resumo determinístico continuam em pt-BR.
- Traduções EN feitas pelo engenheiro; **sem revisão humana** (HV-10). Contraste AA verificado
  em EN na home, `/demo` e `/care`; rotas testadas nos dois idiomas (pt-BR padrão e EN).

- **Cobertura no /care com `VITE_V12_UX=1`:** o painel principal "Cobertura dos sensores"
  passa a mostrar o agregado v2 (`coverage-rules-v2`) e os sensores por dispositivo/posição
  da mesma fonte do cartão v1.2; sem sinal continua sendo alerta "SEM COBERTURA" e nunca
  "seguro". Com `VITE_V12_UX=0` (v1.1) o painel v1 permanece inalterado. A atualização ao
  vivo depende do evento SSE `v2_coverage` (emitido no heartbeat v2) e de um GET de cobertura.

- **Passada de clareza (18/12/2026, `feat/v12-polish`):** textos e hierarquia visual do
  front foram simplificados (frase de estado no topo, nomes humanos de sensores/dispositivos,
  timeline em frases simples, detalhes técnicos recolhidos em “Ver detalhes técnicos”).
  **Não houve mudança** em regras de cobertura/fusão/incidente, contratos de API, backend ou
  firmware; com `VITE_V12_UX=0` a v1.1 mantém o comportamento funcional atual (a camada de
  texto/detalhes recolhidos também aparece onde o componente é compartilhado). A legibilidade
  percebida por um cuidador/familiar leigo e a tradução EN **não foram revisadas por pessoa
  nativa** (HV-10); testes automatizados cobrem textos, teclado/aria-expanded e overflow no
  mobile, mas não substituem essa avaliação humana.

- **Modo avaliação (`VITE_V12_UX=1`, rc9):** botão “Entrar como cuidador de demonstração”
  cria uma sessão nova via `POST /v1/demo/sessions` (sem endpoint novo; rate limit e TTL
  configurável por `FG_SESSION_TTL_HOURS`, padrão 24 h; v1.2 usa 720 h), e o menu de testes
  rápidos apenas liga rotas/fluxos já existentes.
  **Pareamento celular:** o link/QR abre `/capture.html#pair=<base64url>`; o token vai só no
  fragmento (não é enviado ao servidor nem em Referer), é lido no carregamento e o fragmento
  é apagado com `history.replaceState`; a página de captura mantém o token só em memória e
  não grava novas chaves em `localStorage`. Limites: o QR/link fica visível na tela do
  cuidador (quem fotografar pode parear enquanto a sessão de teste valer) e o token existiu
  na barra de endereço até o `replaceState`; por isso a sessão continua efêmera (validade
  definida pelo servidor em `expires_at`, exibida no chip do cuidador e no modal Sensor).
  Dependência nova: `qrcode-generator` 2.0.4 (MIT, bundle local, sem chamada externa).
  Com `VITE_V12_UX=0` a v1.1 não mostra o modo avaliação.

- **Captura no celular — investigação “só 1 impacto” (rc10):** não existe cooldown/debounce
  entre impactos no cliente nem no backend; para o mesmo dispositivo/posição um incidente
  aberto **não** absorve novas evidências (a fusão v2 exige dispositivo/posição distintos; a
  via v1 cria um candidato por evidência). A captura fecha uma janela a cada 1500 ms e só
  classifica `POSSIBLE_IMPACT` com pico ≥ 2,5 g **e** queda livre acumulada ≥ 0,05 s (soma
  dos intervalos com |a| < 0,35 g, cada dt < 1 s); o incidente só é criado se a qualidade
  da janela for VALID (≥ 5 amostras e taxa efetiva ≥ 10 Hz). Quedas com amostragem baixa
  (ex.: 10–20 Hz com perda de amostras) ou queda livre curta/cortada na borda da janela
  viram `NO_IMPACT_OBSERVED`/DEGRADED e não geram incidente — causa mais provável do
  “só 1 evento”, não absorção por incidente aberto. O gráfico da aba Ao vivo roda em
  `requestAnimationFrame` limitado a ~10 fps fora do estado React; nenhuma regra foi
  alterada. A taxa efetiva real do celular do PO não foi medida por instrumentação.
- **Câmera (rc10):** o spike pede `facingMode: environment` (ideal) com fallback para
  frontal e botão “Trocar câmera”; o vídeo não é exibido (só pontos/ligações sobre fundo
  preto). Testado com câmera fake do Chromium; **câmera traseira real em celular físico não
  verificada**.

- **Landing v1.2 (`VITE_V12_UX=1`, rc11):** a rota `/` vira landing com menu curto,
  “Como funciona” em 4 passos (ilustração própria; observador de rolagem só em telas
  estreitas e `prefers-reduced-motion` desliga rolagem suave/animações), casos com rótulos
  LIVE/REPLAY/SYNTHETIC, mock do cuidador, 8 FAQ e menu técnico apenas no rodapé. Com
  `VITE_V12_UX=0` a Home anterior permanece. “Entrar na plataforma” reaproveita sessão
  válida ou cria uma isolada (`ensureSession`) e abre `/care` com nomes “Pessoa monitorada
  (fictícia)” e “Cuidador (fictício)”. O antigo painel de pareamento foi substituído pelo
  botão **Sensor** + modal acessível (foco preso no diálogo, Esc fecha, devolve foco) com o
  mesmo QR/link de fragmento do rc9 (a URL não é exibida em texto; botão “Copiar link”) (token não vai ao servidor; limites de QR visível e
  fragmento até `replaceState` permanecem). Ilustrações de “Como funciona” são SVG próprio por passo (pessoa com sensor, esqueleto inclinado, cobertura com lacuna, cartão recebido→reconhecido→resolvido), sem pessoa real. **Não verificado:** teste de 5 segundos com
  pessoa externa (HV-17) e revisão EN por falante nativo (HV-10).

- **Landing v1.2 — etapa 1 (reprodução da estrutura de referência MIT, branch `feat/v12-landing-nolie`):** layout e
  animações portados da referência MIT (crédito em `licenses/nolie-MIT.txt` e comentário
  `/*! ... */` no componente principal; sem crédito visível no site). Paleta na
  identidade FallGuard (verde-petróleo; âmbar só atenção; vermelho só alerta/sem cobertura),
  centralizada em tokens em `web/src/landing/landing.css`; fontes atuais mantidas. Imagens são **placeholders cinza** com legenda `imagem: ...` (10 slots em
  documento de slots mantido fora do Git em `~/fallguard-artifacts/landing-ref-etapa1/`); nenhuma imagem de terceiros foi copiada. Reset escopado em `.fg-landing` (sem preflight global). Tailwind v4 sem preflight
  (tema + utilitários) e `motion`; `npm audit` sem vulnerabilidades. Fontes Onest/Newsreader
  (OFL) auto-hospedadas em `web/public/fonts/`. `VITE_V12_UX=0` mantém a Home anterior;
  `/care`, `/capture`, `/spike`, `/monitor` e `/benchmark` não usam Tailwind. A seção “As 4 camadas” (Pessoa acompanhada, Fusão multimodal, FallGuard Intelligence,
  Cuidador) exibe selos conforme a evidência do `TRACEABILITY.md` (Galaxy/FallGuard Edge/Visão/
  movimento/Incidentes/Cuidador LIVE; Watch em teste; contexto experimental; Mobilidade e
  tendências sintético·experimental). **Não verificado:** etapa 2 (imagens), HV-17 e HV-10.

- **Plataforma v1.2 (`VITE_V12_UX=1`, rc13):** `/care` vira “Diário da pessoa acompanhada
  (fictícia)” com filtros, faixa da semana e linha do tempo montados **só com dados reais da
  sessão** (incidentes; dias sem dados = 0; nenhum histórico inventado); cabeçalho com abas,
  botão “Sensores ●” (abre o modal de pareamento com estado por aparelho), chip do cuidador
  com Trocar sessão/idioma; `/incidents/{id}` com ciclo recebido → reconhecido → resolvido;
  página `/sensors` com cartões por aparelho (Celular, FallGuard Edge, Câmera, Watch) e
  detalhes técnicos recolhidos; rodapé “Dados de teste. Não substitui o 192.” e links
  técnicos. Tailwind v4 escopado em `.fg-app` (sem preflight global) e tokens/fontes da
  landing rc12. Falha de consulta de cobertura mostra aviso de estado possivelmente
  desatualizado (nunca `AVAILABLE` como atual) e 429 aparece como texto humano. Com
  `VITE_V12_UX=0` as telas da v1.1 permanecem. Ajustes rc13: `/care` sem seções duplicadas (um único “Ver detalhes técnicos” recolhido), ordem título → faixa MODO TESTE → estado → alerta → filtros → semana → Hoje → detalhes → rodapé; contagem coerente (pedidos de ajuda e incidentes abertos/resolvidos contam como alerta); alerta em andamento com título por origem (“Pedido de ajuda (teste) · aguardando alguém reconhecer” / “Possível queda (teste) · aguardando alguém reconhecer” / “Reconhecido · aguardando resolução”), com o rótulo técnico só na timeline do incidente. **Não verificado:** HV-17/HV-10 e uso em
  aparelho físico real; sem backend/contratos/limites/token/detector alterados.

## v1.2 (branch `integration/v1.2`, rascunho — não é a versão submetida)

A versão submetida continua sendo `v1.1-stable` (`aa89b03`); a `main` não foi alterada.
Todas as flags v1.2 estão desligadas por padrão (`FG_V12_AGENTS`, `FG_V12_MOBILITY`,
`FG_V12_GEO`, `FG_LLM_ENABLED`, `VITE_V12_UX`). Nenhum item v1.2 foi validado em hardware,
pessoas ou provedor externo real. Auditorias: `docs/audit/2026-12-17-v1.2.md` e
`docs/audit/2026-12-17-v1.2-followup.md`.

- **Contratos v1.2:** JSON Schema em `contracts/v1.2/` (envelope v2, eventos, capacidades/
  cobertura, resumo LLM, heartbeat v2) com testes de contrato (`test_contracts_v12.py`).
- **Gateway v2 (itens 1):** `POST /v1/v2/evidence`, `POST /v1/v2/coverage/heartbeat`,
  `GET /v1/v2/coverage` e `POST /v1/v2/mobility/analyze`, todos atrás de `FG_V12_AGENTS=0`
  (mobilidade exige também `FG_V12_MOBILITY=1`). Com a flag desligada as rotas respondem
  **404 antes de 401** (documentado em `V12_PLAN.md`). Idempotência `(session_id, event_id)`
  em PostgreSQL (201/200/409); estado dos agentes em `v2_agent_state`; traces em
  `v2_agent_traces`; cobertura em `v2_heartbeats`; SSE `v2_evidence`/`v2_coverage`. Limites:
  os agentes ainda são recarregados por sessão a cada evento (estado limitado a 200
  evidências recentes); as rotas `/v1/v2/agents/*` antigas continuam com estado em memória;
  corpo limitado a 16 KiB (128 KiB só em `/v1/v2/mobility/analyze`, até 1200 amostras);
  concorrência/deadlock sob carga não medidos; eventos v2 vinculados a um incidente entram
  na timeline como entradas `V2_EVIDENCE` (append-only; o resumo determinístico cita o
  evento com ref), e o SSE `v2_evidence` inclui `source`/`source_id`; a fusão v2 não
  persiste vínculo adicional além do `incident_id` em `v2_evidence`.
- **Android (RF31):** `assembleDebug` OK e testes JUnit passaram com JDK 17.0.21 +
  Android SDK 35 + Gradle 8.9 (17/12/2026; toolchain fora do repositório, script
  `android/scripts/install_toolchain_wsl.sh`). Rotas alinhadas ao gateway v1.2
  (`POST /v1/v2/evidence` e `POST /v1/v2/coverage/heartbeat`) e heartbeat no contrato
  congelado `contracts/v1.2/heartbeat.v2.json`. **Não verificado:** aparelho físico,
  emulador, captura LIVE, envio real ao gateway, FGS/Doze/bateria, permissões reais; APK só
  em `build/` ignorado — HV-11.
- **Wear OS (RF37):** `assembleDebug` OK e testes JUnit passaram (17/12/2026); correção
  de backoff (1ª falha = 1 s) e expectativa de teste ajustada de 2000 para 3000 ms (correção
  aritmética, revisada pela auditoria). Rotas alinhadas ao gateway v1.2
  (`POST /v1/v2/evidence` e `POST /v1/v2/coverage/heartbeat`) e heartbeat no contrato
  congelado `contracts/v1.2/heartbeat.v2.json`. Heartbeat passou de 15 s para **2 s** para
  não deixar a cobertura stale (6 s) / unavailable (12 s): mais wake-ups de rádio e maior
  consumo de bateria, trade-off não medido em relógio físico. **Não verificado:** relógio
  físico (HV-07), emulador, Health Services real (esqueleto desligado), transporte via
  celular sem receptor no app Android, FGS/AOD/bateria.
- **Firmware ESP32:** envelope v2 em `POST /v1/v2/evidence` e heartbeat v2 em
  `POST /v1/v2/coverage/heartbeat` (`contracts/v1.2/heartbeat.v2.json`; `session_id` de
  `FG_SESSION_ID`, sensores ACCEL/GYRO sem `note`, build de bancada envia `DEGRADED` +
  `["synthetic_fixture_mode"]`). **Compilado** (PlatformIO Core 6.2.0 / espressif32 9.0.0:
  `esp32c3` e `esp32c3_bench_synthetic` SUCCESS, Flash ~90%), **NÃO gravado e NÃO TESTADO em
  hardware**; HV-09 pendente; fixtures v2 validadas com jsonschema. Sem fallback para
  heartbeat v1 quando `FG_V12_AGENTS=0` (rota v2 responde 404).
- **Agentes e fusão (RF32/RF33):** `fusion-rules-v2` e `coverage-rules-v2` testados só com
  fixtures SINTÉTICAS; sem dataset pareado real (H02).
- **Mobilidade (RF34–RF36):** regras determinísticas **experimentais/candidatas**, não
  calibradas com pessoas reais; sem rótulo clínico nem alegação preditiva. Testes só com
  fixtures SINTÉTICAS autorais; nenhum dataset baixado. UCI HAR (CC BY 4.0) e FallAllD
  (CC BY 4.0) consultados online em 17/12/2026 (ver `docs/DATASET_CANDIDATES.md`), não
  aprovados nem usados. Validação real = HV-12/HV-13. Caminho de produção:
  `POST /v1/v2/mobility/analyze` (flag `FG_V12_MOBILITY`; erro de entrada → 422). Leitura:
  `GET /v1/v2/mobility/trends` (escopo da sessão do token; exige `FG_V12_AGENTS=1` e
  `FG_V12_MOBILITY=1`; 404 antes de 401 com flag desligada) devolve até 20 janelas
  `GAIT_WINDOW_SUMMARY` com `input_mode` preservado e uma tendência candidata mínima
  (`mobility_trend`, métrica `cadence_spm`) da janela mais recente contra a baseline das
  janelas anteriores do mesmo sujeito na mesma sessão; com menos de 2 janelas, baseline e
  tendência são `null` (nada é inventado).
- **Geo e rotas:** `FG_V12_GEO=0` por padrão; provedor padrão sintético. Provedor Google
  Maps Platform (Elevation + Routes pedestre) implementado atrás de `FG_GEO_PROVIDER=google`,
  com chave só no servidor (`GOOGLE_MAPS_API_KEY`), tetos diário/mensal persistidos em
  PostgreSQL (`provider_call_counters`, migração `0005`) quando `FG_DATABASE_URL` está
  definida — contador em memória só sem banco —, timeout/backoff, TTL por entrada ≤ 30 dias,
  ≤ 512 locais por requisição,
  escadas marcadas "desconhecido (fonte)" e consentimento explícito versionado. **Nenhuma
  chamada real ao Google foi feita** (testes com MOCK, sockets bloqueados); a primeira
  chamada real exige aprovação do PO (Q11). Elevação fica com cache TTL 0 por padrão porque
  os termos não trazem permissão expressa de cache (rota: até 30 dias). Sem trilhas brutas;
  provedor não exposto em rota HTTP; cache em memória por processo (não compartilhado entre
  instâncias); retenção definitiva é decisão do PO; HV-14 pendente. Política em
  `docs/GEO_DATA_POLICY.md`.
- **LLM (RF38):** provedor Gemini atrás de `FG_LLM_ENABLED=0`; **nenhuma chamada real** ao
  Gemini foi feita (sem chave; Q10 pendente para modelo/teto/chave). O campo `ai` do resumo
  só aparece com a flag ligada; sem chave cai em `DETERMINISTIC_FALLBACK` (a UI mostra
  fallback destacado e nunca "gerado por IA" nesse caso). Custo/consumo reais não medidos e
  não estimados; tetos por sessão/dia persistidos em PostgreSQL (`provider_call_counters`)
  quando `FG_DATABASE_URL` está definida — contador em memória só sem banco (testes).
- **Roteiro de teste em aparelho:** `docs/DEVICE_TEST_GUIDE.md` descreve os passos e
  critérios de passa/falha para captura web (HV-15), APK Android (HV-11), Wear OS (HV-07) e
  ESP32 (HV-09). É um roteiro para execução do PO: **nenhum desses testes foi executado em
  hardware real**.
- **Captura web LIVE (item 2):** `web/capture.html` lê DeviceMotion/Generic Sensor e envia
  envelope v2 com heartbeat e fila idempotente; mostra taxa efetiva e cobertura. **Só
  funciona com a página aberta em primeiro plano — sem alegação de segundo plano.** E2E usa
  sensor simulado rotulado SYNTHETIC; sensor real em Galaxy/HTTPS e DeviceMotion não foram
  verificados. Fila em `localStorage` (itens finalizados não são limpos automaticamente).
- **UX web v1.2 (item 3, `VITE_V12_UX=0`):** cartão de cobertura por dispositivo no `/care`,
  eventos v1.2 via SSE com dispositivo/posição, cartão de tendências mínimas de mobilidade
  (`MobilityTrendCard`, janelas com rótulo LIVE/REPLAY/SYNTHETIC e tendência candidata em
  texto, sem gráfico, com aviso "candidato/experimental, sem rótulo clínico"), e rótulo
  "gerado por IA" só com `ai.kind == AI_GENERATED` (fallback determinístico destacado).
  As tendências de mobilidade são **candidatas/experimentais**, não validadas em pessoas
  reais (HV-12), sem alegação clínica, preventiva ou preditiva; só aparecem com
  `VITE_V12_UX=1` e flags de servidor ligadas. Eventos v2 exibem
  `source`/`source_id` quando presentes no SSE; traduções EN sem revisão humana (HV-10). Com `VITE_V12_UX=0` o
  painel é o da v1.1.


## rc14 — validade configurável e fusão v2 na timeline (19/12/2026, `feat/v12-rc14-backend`)

- **`FG_SESSION_TTL_HOURS`:** padrão 24 h; faixa 1–720; valor inválido/fora da faixa cai em 24 h com aviso no log (`backend/app/store.py`). O deploy v1.2 usa 720 h via override `deploy/v12/docker-compose.v12.yml`; a v1.1 não usa o override e o `docker compose config` da v1.1 não define a variável. **Não verificado em deploy** (sem deploy nesta rodada).
- **Textos de validade:** chip do cuidador e modal Sensor mostram “Válida até <data/hora>” a partir de `expires_at` da API (PT/EN); removido “24 h” fixo de `pairing.ts`, `secrets.h.example`, FAQ da landing e destas limitações. Tradução EN sem revisão humana (HV-10).
- **Fusão v2 na timeline:** `ingest_v2_envelope` registra `TimelineEntry(type="FUSION", rule_version="fusion-rules-v2")` na mesma transação para evidência nova (não no caminho de duplicata 200); o resumo determinístico já cita a regra. Provado só com fixtures SINTÉTICAS (H02 pendente).

## rc15 — mobilidade experimental na captura web e no Diário (19/12/2026, `feat/v12-mobility-live`)

- **Captura web → `/v1/v2/mobility/analyze`:** `/capture.html` mantém um buffer rolante de ~10 s das amostras de acelerômetro já lidas (separado da janela de impacto de 1,5 s) e envia `{t_s relativo, ax, ay, az}` a cada ~10 s e ao parar, com `device_kind=PHONE_ANDROID`, `body_position` escolhida (padrão `POCKET` do pareamento), `input_mode` LIVE/SYNTHETIC coerente, `provenance` `{mode, ref:"web-capture-browser-sensors-v1", hardware_verified:false}`, capabilities iguais às do heartbeat, `clock_state=UNSYNCED` e `refs` = event_ids dos envelopes da janela (máx. 16). Backend/contrato/limiares/detector não foram alterados.
- **Simulador SYNTHETIC:** o repouso do simulador agora tem oscilação de caminhada (~2 Hz, 0,3 g) para exercitar a janela de mobilidade sem inventar dado real; o impacto a cada 6 s continua. Tudo continua rotulado SYNTHETIC e `hardware_verified=false`.
- **Diário:** cartão “Atividade e mobilidade (experimental)” entre “Esta semana” e “Hoje”, com selo LIVE/REPLAY/SYNTHETIC e “candidato · sem uso clínico”; atualiza por SSE em `GAIT_WINDOW_SUMMARY`/`ACTIVITY_SEGMENT` sem recarregar. `ACTIVITY_SEGMENT` é exibido como evento/dispositivo/modo (features não vêm no SSE nem em `/v1/v2/mobility/trends`). **Não verificado:** captura LIVE em aparelho físico (HV-15), marcha real (HV-12), calibração/uso clínico; sem alteração da v1.1.


## rc16 — avisos ao cuidador fora da tela (19/12/2026, `feat/v12-notify`)

- **Modo TESTE, sem emergência:** o aviso é de um protótipo e não aciona emergência real.
  “Enviado” nunca vira “recebido” nem “reconhecido”; o status do aviso fica em
  `notification_deliveries` e é exibido por `NotificationStatus`, separado do ciclo do
  incidente.
- **Padrão SIMULATED:** sem `FG_NOTIFY_EMAIL=1`/`FG_NOTIFY_WHATSAPP=1` e configuração completa
  (incluindo segredo), nada sai do servidor; o status aparece como “simulado — nenhum envio
  real”. Segredo ausente/incompleto cai em SIMULATED com aviso no log.
- **E-mail SMTP:** suporta porta 465 com SSL implícito (`SMTP_SSL`) e 587 com STARTTLS,
  escolhidos pela porta ou por `FG_SMTP_TLS=ssl|starttls`; remetente = `FG_SMTP_USER` ou
  `FG_NOTIFY_EMAIL_FROM`. Evidência do PO: configuração validada no servidor com Hostinger
  (`smtp.hostinger.com:465`, SSL implícito, usuário do domínio jjnetwork.com.br) e envio real
  comprovado pelo PO. Neste ambiente, os testes usam SMTP falso (nenhum envio real); sem
  garantia de entrega, spam ou latência para outros provedores (Gmail: senha de app, passo a
  passo em `docs/NOTIFICATIONS.md`).
- **WhatsApp Meta (em homologação):** atrás de `FG_NOTIFY_WHATSAPP=0`. Evidência do PO: envio
  aceito pela API, mas status `failed` com erro **130497** (“Business account is restricted
  from messaging users in this country”) para destinatário no Brasil com número de teste da
  Meta. O FallGuard trata 130497 como `FAILED` com motivo humano; **entrega ao Brasil exige
  número próprio e conta empresarial verificada**. Nenhum envio real foi feito nos testes.
- **Assíncrono e idempotente:** o enfileiramento acontece na transação do incidente e o envio
  em thread própria com timeout curto (padrão 5 s). Um aviso por incidente/canal/destinatário;
  duplicata de evidência não duplica aviso. Sem retentativa automática de falhas (fica
  `FAILED` com motivo).
- **Destinatários:** mascarados na UI, API e logs; o destinatário bruto não é gravado no banco
  (só hash SHA-256 para idempotência). Variáveis de notificação só são repassadas ao backend
  v1.2 via `deploy/v12/docker-compose.v12.yml`; a v1.1 não as define.
## rc17 — câmera ambiente no /spike.html e timeline v2 (19/12/2026, `feat/v12-ambient-camera`)

- **Câmera ambiente (`/spike.html`):** a página vira “Câmera ambiente” com instrução de ponto
  fixo, campo opcional “Cômodo” (usado como `camera:<cômodo>`) e indicador “Câmera ativa · só
  pontos do corpo · nenhum vídeo sai do aparelho”. Mantém o caminho v1 (v1.1) e, com
  `VITE_V12_UX=1`, emite também heartbeat v2 (`WEBCAM`, `FULL_BODY`, capabilities `POSE` e
  `CAMERA`) e envelope v2 `VISION` (`POSSIBLE_POSTURE_TRANSITION`, qualidade, proveniência
  LIVE/REPLAY/SYNTHETIC). O E2E usa a **câmera fake** do Chromium (sem pessoa): a evidência
  VISION v2 do teste é SINTÉTICA (botão de teste), porque a câmera fake não tem pessoa; não
  há validação de pose com pessoa real (HV-20).
- **Pareamento:** a câmera usa o mesmo mecanismo de fragmento `#pair=` do `SensorModal`
  (`/spike.html#pair=...`, token só em memória, sem `localStorage`). O modal passou a oferecer
  o link “Copiar link da câmera ambiente”. Como no celular, quem fotografar o QR/link pode
  parear enquanto a sessão valer; a sessão continua efêmera.
- **Timeline do incidente:** `PlatformIncidentPage` e `IncidentPage` ganharam o ramo
  `V2_EVIDENCE` (fonte humana, kind, `InputModeBadge`, qualidade — nunca “Transição ∅ →”),
  a linha “Sensores deste incidente” e `FUSION` v1/v2 como “Sinais combinados: <fontes>”.
  A mesma evidência pode existir nas trilhas v1 e v2; a linha de sensores prefere o
  dispositivo humano da v2.
- **Fora de escopo (trabalho futuro):** RTSP/ONVIF, múltiplas câmeras simultâneas e política
  de câmera ambiente (consentimento, instalação, retenção) — ver `docs/V12_PLAN.md`.


## rc18 — saída de rede do backend v1.2 e transições idempotentes (19/12/2026, `fix/v12-notify-egress`)

- **Egress do backend (só v1.2):** no override `deploy/v12/docker-compose.v12.yml`, o backend
  é anexado também à rede bridge `egress` (não `internal`, sem portas publicadas), além de
  `internal`. É a **única** saída para a internet do backend v1.2 e serve **apenas** às
  notificações (SMTP/WhatsApp); `db` continua só em `internal`, `web` continua em `internal`
  + `proxy` (Traefik) e o backend não entra em `proxy`. A v1.1 não usa o override e permanece
  sem rede de saída. Conferido com `docker compose config` dos dois projetos. Deploy não
  executado; a resolução real de DNS/SMTP na VPS não foi verificada neste ambiente.
- **Transições idempotentes (front + backend):** pedir uma transição para o estado atual do
  incidente (ex.: `RECEIVED → RECEIVED` por clique duplo ou duas abas) devolve 200 com o
  mesmo incidente, sem nova linha na timeline, sem novo `audit_version` e sem novo evento SSE;
  as demais regras do ciclo continuam estritas (transições inválidas seguem 409). No front
  (`/care` v1 e plataforma), os botões ficam desabilitados durante a requisição, o envio é
  bloqueado por guard síncrono contra clique duplo e não se envia transição para o estado
  atual; se ainda falhar, a mensagem é humana (“Este alerta já está nesse estado…”).


## rc19 — fuso dos avisos e tela humana sem sessão (19/12/2026, `fix/v12-notify-tz-link`)

- **Fuso dos avisos (`FG_NOTIFY_TZ`):** o assunto e o corpo do aviso (e-mail, WhatsApp e
  qualquer canal que use a mesma mensagem) usam `FG_NOTIFY_TZ`, padrão `America/Sao_Paulo`
  (ex.: incidente às 15:38Z aparece “às 12:38”; corpo “Horário: 12:38 (America/Sao_Paulo)”).
  Valor vazio usa o padrão; valor inválido cai no padrão com aviso no log. Não depende do fuso
  do servidor nem de UTC. Variável repassada só ao backend v1.2 pelo override.
- **Link `/incidents/{id}` sem sessão:** o link do aviso continua sem token/sessão (só
  `/incidents/{id}`, sem query). Aberto num navegador sem a sessão de demonstração (ex.:
  celular a partir do e-mail), a página mostra uma tela humana (“Abra este alerta no aparelho
  do cuidador ou entre na sessão de demonstração”) com caminhos para `/care` e `/demo`, em vez
  de erro ou página vazia; o token nunca aparece no HTML/URL. Com a sessão no navegador, o
  incidente abre normalmente.

## rc20 — imagens ilustrativas da landing e simplificação visual (19/12/2026, `feat/v12-simplify-images`)

- **Imagens da landing:** as 10 imagens são ilustrações **geradas por IA pelo PO** (19/12/2026),
  sem EXIF segundo o PO, de cenários fictícios; não são fotos de pessoas reais, não
  comprovam uso real nem validação clínica, e `how2`/`how3` são visualizações conceituais.
  Só os `production_assets/images/landing/*.webp|*.avif` estão no Git (masters e docs do
  pacote ficaram fora); `how1` traz o selo “experimental” e o caso 3 indica “Watch em teste”.
  Servidas da mesma origem (`/images/landing/`), em `<picture>` AVIF+WebP com `-sm`, `sizes`,
  `width`/`height`, `object-position` do manifesto, lazy/async (hero eager/high).
- **Simplificação visual da plataforma (`/care` v1.2 e `/capture.html`):** mudança só de
  front (sem alterar lógica, contratos, limites, detector nem a v1.1 — o `/care` v1.1
  continua igual). O título usa o nome fictício “Dona Lúcia” (pessoa fictícia); a faixa
  MODO TESTE fina fica no cabeçalho e o aviso único do rodapé é “Protótipo · dados de teste ·
  não substitui o 192.”. O status do aviso por e-mail aparece em uma linha humana; o motivo
  técnico (ex.: `gaierror`) só em Ver detalhes técnicos. Na captura simples, o estado grande
  (“Pronto” / “Monitorando …” / “Atenção: possível queda! (teste)”) e os botões Começar/Parar
  ficam à vista; aba Ao vivo, fila, Hz, envelopes, mobilidade e opções avançadas ficam
  recolhidos em “Ver detalhes técnicos”. Traduções EN sem revisão humana (HV-10).


## rc21 — landing visível por padrão, âncoras e sincronia do "Como funciona" (19/12/2026, `fix/v12-landing-scroll`)

- **Reveals opcionais:** a landing não usa mais `opacity: 0` inicial dependente de
  `IntersectionObserver`/`whileInView` em seções, casos, família, nav, cartões ou hero; todo o
  conteúdo é renderizado visível por padrão e as animações restantes são apenas realce
  (parallax/rotação/float). Com `prefers-reduced-motion`, o "Como funciona" vira grade estática
  com as 4 imagens e os 4 passos visíveis. A landing continua sendo uma SPA React: com
  JavaScript totalmente desabilitado no navegador a aplicação não monta (não há SSR/SSG); o que
  foi garantido é que nenhum observer/animação esconde conteúdo (teste com
  `IntersectionObserver` desligado e reduced motion).
- **Âncoras:** `section[id]` tem `scroll-margin-top: 120px`; o menu fixo não cobre o topo da
  seção ao navegar pelas âncoras. A seção "As 4 camadas" fica abaixo do hero e deixa de ser
  cortada pelo menu ao rolar.
- **"Como funciona" sincronizado:** passo ativo e imagem usam a mesma fonte
  (`scrollYProgress` bruto, sem spring) e o mesmo estado React; a opacidade da imagem vem do
  mesmo `active` do passo, então rolagem rápida e larguras ≥1920 px não dessincronizam.
  Clicar no passo também ativa o passo e rola para a posição correspondente. Todos os passos
  ficam legíveis (sem opacidade 0.32); em telas pequenas o corpo dos passos inativos fica
  oculto para caber, mas títulos/indicadores permanecem visíveis.
- **Ajustes no `/care` (mesma branch):** "Ver detalhes técnicos" do aviso fica abaixo dos
  botões "Vi o alerta"/"Resolvido"; plural PT/EN correto de alertas/períodos no cartão do dia e
  no resumo da semana ("1 alerta"/"2 alertas", "1 alert"/"2 alerts"); a regra
  `mobility-rules-v1` do cartão de mobilidade fica dentro de Ver detalhes técnicos do cartão.

## rc22 — ajuda humana na captura sem sensor/permissão (19/12/2026, `fix/v12-capture-sensor-help`)

- **Desktop/sem sensor ou sem amostras em ~3 s:** em vez do erro técnico, `/capture.html`
  mostra o estado humano “Abra este link no celular: computadores não têm sensor de
  movimento” com um QR gerado localmente (`qrcode-generator`, SVG inline) do próprio link de
  pareamento; o token vai só no fragmento codificado no QR e nunca aparece em texto visível.
  Se o sensor existe mas nenhuma amostra chega em ~3 s, a captura é parada e o mesmo estado
  humano aparece.
- **Celular sem permissão:** mostra “Toque em Permitir sensores de movimento” com um botão
  que pede a permissão novamente (DeviceMotion `requestPermission` / erro de permissão do
  Generic Sensor), sem erro técnico. Ao conceder e chegarem amostras, a captura volta a
  monitorar.
- **Testes:** Vitest `sensors.test.ts` (status detalhado do sensor: negado/ausente/ok) e
  Playwright `capture.spec.ts` (desktop com QR e sem token em texto; ~3 s sem amostras;
  permissão negada + botão pedindo de novo). O QR é local; nenhuma requisição externa.

## rc23 — plataforma portada (Diário + Insights) e landing mais curta (19/12/2026, `feat/v12-platform-port`)

- **Port visual do painel de referência (MIT):** estrutura/layout de `painel.tsx`/`insights.tsx`
  e helpers de `features/painel/*` e `features/diario/*` portados para Tailwind escopado
  `.fg-app` com tokens FallGuard; crédito permanece só em `licenses/nolie-MIT.txt` e no banner
  `/*! */` do build — nenhum nome, texto, marca ou imagem da referência foi usado. Reaproveitados
  `PlatformCarePage`, `PlatformHeader`, `MobilityTrendCard`, `diary.ts`/analytics, APIs e SSE,
  `InputModeBadge`, `TechnicalDetails`, `PlatformIncidentPage` e `PlatformFooter`.
- **Diário (`/care` v1.2):** cabeçalho largo branco com abas Diário/Insights, chip Sensores com
  cor de estado (abre `SensorModal`) e chip “Cuidadora (fictícia) · filha da Dona Lúcia” (Trocar
  sessão, Pedir ajuda (teste), idioma e validade); sem botão de conversa com agente. Chips
  Todos · Quedas e alertas · Pedido de ajuda · Sem cobertura · Mobilidade (experimental) com
  contagem real; semana “‹ 13 a 19 de dezembro ›” com 7 cartões, barra de categorias, “Sem
  alerta” e Hoje escuro; “Hoje, sábado 19 de dezembro” com Lista/Linha do tempo (horário, tipo,
  fonte humana, estado e link do incidente); alerta ativo no topo de Hoje com “Vi o alerta”/
  “Resolvido” e resumo do aviso; faixa discreta de cobertura mantendo “sem sinal não significa
  que a pessoa está segura”; mobilidade em linguagem humana (experimental · sem uso clínico),
  com IDs/regras/JSON só em Ver detalhes técnicos.
- **Insights (`/insights`):** categorias Mobilidade, Quedas e alertas, Pedidos de ajuda,
  Cobertura e Dispositivos com contagem dos últimos 7 dias; resumo por frases determinísticas;
  gráfico por dia separado por LIVE/SYNTHETIC/REPLAY; “O que se repete” só com ≥2 ocorrências;
  “O que merece atenção” (dispositivo indisponível, cobertura degradada, incidente pendente,
  evidência experimental); “O que foi registrado” cronológico com fonte e proveniência. Sem
  LLM, sem provedor externo, sem afirmação de risco/piora/melhora/previsão/segurança.
- **Landing:** o trilho do “Como funciona” foi encurtado de 400vh para 200vh (≈2 alturas de
  tela), mantendo a sincronia passo↔imagem.
- **Captura sem sensor/permissão:** comportamento do rc22 mantido (mensagem humana + QR local;
  botão de permissão no celular).
- **Sem backend:** não há API de recorrência/insights; as agregações são calculadas no front a
  partir de incidentes, cobertura v2 e janelas de mobilidade da sessão (últimos 7 dias); não há
  histórico além do que a sessão expõe (ex.: cobertura atual, não série histórica de cobertura).

## rc24 — polimento final: incidente humano, câmera ambiente simples, Insights e chip (19/12/2026, `fix/v12-polish-final`)

- **`/incidents/{id}` humano:** título humano (“Dona Lúcia pediu ajuda (teste)” / “Possível queda
  (teste)”), hora, fonte em nome humano, ciclo Recebido → Reconhecido → Resolvido, botões “Vi o
  alerta”/“Resolvido”, resumo do aviso e linha do tempo humana (“15:36 · Cuidadora viu o
  alerta”). ID do incidente, regra, política, auditoria, motivos crus, entrega crua (`SENT`),
  resumo determinístico com refs e timeline técnica ficam em “Ver detalhes técnicos” no fim;
  faixa MODO TESTE única (a fina do cabeçalho). Ações exigem a sessão/cuidador como antes.
- **`/spike.html` (Câmera ambiente):** usa `PlatformHeader`/`PlatformFooter` da plataforma, sem
  “Sessão atual” nem session_id visíveis (ficam só em Ver detalhes técnicos). Tela simples com
  título, instrução, campo Cômodo, botões grandes “Ligar câmera”/“Parar” e estado grande
  (“Câmera ativa · só pontos do corpo · nenhum vídeo sai do aparelho” / “Câmera parada”); o
  quadro preto só aparece depois de ligar (antes, cartão com a instrução). Replay local,
  simulação SYNTHETIC, versão do MediaPipe, DevTools e IDs em “Ver detalhes técnicos”.
  O texto “[BUG DO PO: …]” veio vazio na solicitação; nada além dos itens descritos foi alterado.
- **Chip da cuidadora:** “Cuidadora (fictícia)” + “filha da Dona Lúcia”, sem repetição.
- **Insights:** “O que merece atenção” sem IDs crus (ex.: “Pedido de ajuda às 15:08 · ainda não
  reconhecido”, com link; dispositivos em nome humano); resumo natural com concordância
  (“1 possível queda nesta semana (dado de teste)”) e linha secundária LIVE/SYNTHETIC/REPLAY;
  gráfico com cores distintas + hachura por origem e legenda.


### rc24 — correção do loop da câmera no `/spike.html` (bug do PO)

- **Causa encontrada:** (a) o CSS `.fg-spike-video` só tinha `min-height: 120px` com canvas
  absoluto, deixando o quadro achatado (~120–150 px); (b) `startWebcam` fazia `video.src = ""`
  antes de `srcObject = stream` (podia deixar o elemento em estado de erro/loading em Chrome
  desktop) e chamava `runLoop()` sem esperar `readyState ≥ 2`; (c) `runLoop()` retornava em
  silêncio quando faltava vídeo/canvas/modelo/contexto e exceções de `detectForVideo` paravam o
  `requestAnimationFrame` sem mensagem; (d) o fallback de `facingMode` só tentava
  `environment → user`, sem tentar “qualquer câmera” em desktop.
- **Correção:** `removeAttribute("src")` + `srcObject` direto com `muted`/`playsInline`/`autoplay`,
  espera de `readyState ≥ 2` (`loadeddata`) antes do loop, canvas com `aspect-ratio: 4 / 3`
  (máx. 720 px), fallback `environment → user → qualquer câmera`, erros de `getUserMedia`,
  MediaPipe e loop exibidos como mensagem humana (nunca silêncio). Teste Playwright com câmera
  fake verifica “Fonte: LIVE · webcam”, inferências > 0 e proporção do canvas.
- **Sem verificar:** webcam real em Chrome desktop e no Galaxy neste ambiente (só câmera fake do
  Playwright); o caminho real foi endurecido conforme os sintomas relatados pelo PO.


## rc25 — WhatsApp 360dialog sandbox (19/12/2026, `feat/v12-notify-whatsapp-d360`)

- **Sandbox da 360dialog é de teste:** o adaptador `WHATSAPP_D360_SANDBOX` usa
  `https://waba-sandbox.360dialog.io/v1/messages` com header `D360-API-KEY` por destinatário
  (`FG_D360_RECIPIENTS="numero:chave,..."`, cada chave só envia para o próprio número). Só
  envia para o número que registrou a chave; **sem garantia de entrega ou SLA**. Produção
  exige número próprio e conta empresarial verificada. Evidência do PO: envio real comprovado
  pelo sandbox para o número do próprio PO (16:03); nos testes automatizados o HTTP é mockado
  (nenhum envio real). Chaves ficam só no ambiente do servidor e nunca aparecem em logs,
  repositório, front, API ou `repr`; números só mascarados. `WHATSAPP_META` (Meta, erro 130497)
  continua desligado e documentado. O texto do aviso passou a usar “Painel: <link>” no corpo
  (mesmo conteúdo do e-mail).

## rc26 — narrativa da landing (19/12/2026, `feat/v12-home-story`)

- **Textos apenas na landing (PT/EN):** a home conta a história da Cleusa (nome e idade
  autorizados; sem foto real; história real contada com autorização, com a nota de que a
  Cleusa não usou o protótipo e a demonstração usa a personagem fictícia Dona Lúcia). A seção
  “Diferencial” reaproveita o layout de cartões existente; a “Demonstração” é uma linha do
  tempo ilustrativa (14:32:05 → 14:38:12, 6 eventos) com o aviso de que não representa tempos
  medidos. Os dois parágrafos de Privacidade usam os textos literais da proposta do PO
  (a câmera analisa os movimentos no aparelho e não envia imagens; o cuidador vê informações
  sobre acontecimentos, não uma transmissão da vida privada). “Conheça a tecnologia” fica no
  acordeão da FAQ (recolhido), com ESP32-C3 + GY-521, Cobertura v2 · ACCEL/GYRO e estados
  técnicos. Nenhuma claim clínico/preventivo; nenhum relógio como suportado. EN revisado
  tecnicamente, sem “mother-in-law”; revisão humana EN pendente (HV-10).

## rc27 — /benchmark e fluxo v1.2 (20/12/2026, `feat/v12-benchmark-layout`)

- **/benchmark:** mesma fonte de dados e mesmos números (nenhum detector, limiar ou resultado
  alterado); apenas o layout mudou para o padrão da plataforma v1.2. O campo de commit mostra o
  SHA curto retornado pelo backend (`FG_GIT_COMMIT` ou `git rev-parse --short HEAD`); quando o
  backend responde `unknown` (build sem `.git` e sem `FG_GIT_COMMIT`), a tela mostra
  “não registrado neste build” / EN “not recorded in this build” — nenhum valor é inventado.
  Não foi adicionado build arg novo para gravar SHA no bundle nesta rodada.
- **Fluxo v1.2:** /demo e /monitor continuam funcionando por URL direta (e continuam no menu
  “Mais” do cabeçalho antigo e nos links técnicos de “Conheça a tecnologia”), mas deixam de
  aparecer no rodapé da landing/plataforma e nos estados “sem sessão” quando `VITE_V12_UX=1`.
  /care sem sessão passa a criar a sessão de teste automaticamente. Com flags 0 (v1.1), os
  links e o comportamento antigos permanecem.

## rc28 — auditoria v1.2 (20/12/2026, `fix/v12-audit-polish`)

- **/care carregando:** antes do primeiro `snapshot` da API/SSE, os contadores, o cartão da semana e o
  diário não são renderizados; aparece “Carregando…”/“Loading…”. Em falha de conexão sem dados,
  aparece “Não foi possível carregar…” — nunca zero.
- **Causa da divergência nos Insights:** o total da categoria vinha de `categoryCounts` (que contava
  cobertura por `coverage_snapshot` e aparelhos únicos somando cobertura v2 + mobilidade), enquanto o
  resumo, a origem e o gráfico vinham de `categoryItems` (lista da categoria). Para “Cobertura”,
  `categoryItems` devolvia todos os incidentes; para “Aparelhos”, todos os itens. Agora os dois usam
  a mesma lista `categoryItems` na mesma janela de 7 dias (cobertura filtra incidentes sem
  cobertura; aparelhos são um item por `device_id` visto na semana).
- **“Preciso de ajuda”:** reproduzido com incidente em `CHECK_IN`; ao responder “preciso de ajuda” o
  backend transita para `ALERT_SENT`, o painel confirma o recebimento técnico (`RECEIVED`) e os
  botões “Vi o alerta” e “Resolvido” aparecem; o incidente está na linha do tempo. O rótulo do
  incidente continua “Possível queda” porque a regra de origem do incidente não muda com a resposta
  de check-in (comportamento correto do modelo de dados).
- **Spike “duplicata”:** a sequência de evidências (`sequence`) recomeçava em 0 a cada recarga da
  página; com a mesma sessão persistida, o primeiro envio reutilizava `sequence: 1` no mesmo fluxo
  (`session_id`, `source`, `source_id`) e o backend recusava com `sequence_reused`. A sequência
  agora é persistida por sessão em `localStorage`; a idempotência do backend (event_id e sequence)
  não foi alterada.
- **Textos:** erros `sequence_reused` viram “Reinicie a captura”. O /benchmark foi traduzido para EN
  (título, banners, colunas, seções, rótulos) e usa vírgula decimal em PT. A nota do dataset e as
  limitações exibidas no /benchmark vêm do backend e permanecem em PT no modo EN (fora do escopo
  “só front”). Mensagens de status técnicas do /spike (dentro de “Ver detalhes técnicos”) ainda
  podem aparecer em PT.

## rc29 — Dona Cleusa na demonstração (20/12/2026, `feat/v12-dona-cleusa`)

- A personagem exibida na demonstração v1.2 passa a se chamar Dona Cleusa (EN “Ms. Cleusa”),
  incluindo Diário, Insights, cabeçalho, incidentes e textos de alerta. A nota da história na home
  passa a dizer: “História real, contada com autorização. A demonstração leva o nome da Cleusa; os
  registros exibidos vêm de testes feitos pela equipe.” Nenhum dado novo sobre ela foi adicionado
  além de nome e 73 anos já publicados; os registros da demo continuam sendo dados de teste
  (LIVE/SYNTHETIC/REPLAY) gerados pela equipe e pela sessão. EN sem “mother-in-law”.
- A v1.1 (flags 0) não foi alterada; textos históricos de rc anteriores em docs permanecem como
  registro do que foi entregue naquelas rodadas.

## rc30 — agentes visíveis (20/12/2026, `feat/v12-agents-visible`)

- O bloco “Como o FallGuard decidiu” usa somente dados persistidos: timeline do incidente
  (`EVIDENCE`, `V2_EVIDENCE`, `FUSION`, `TRANSITION`), traces dos agentes v2
  (`v2_agent_traces`, ligados ao incidente via `v2_evidence.incident_id`) e avisos
  (`notifications`). Etapa sem registro mostra “Não houve sinal desta fonte.”; se a leitura falhar,
  mostra “Não foi possível ler os registros dos agentes agora.” Nada é inferido.
- Foram expostas duas rotas somente leitura, sem migração e sem alterar regras:
  `GET /v1/incidents/{incident_id}/agents` (traces do incidente; escopo de sessão, papel
  CAREGIVER) e `GET /v1/v2/agents/traces` (traces da sessão para os Insights; CAREGIVER; 404
  com `FG_V12_AGENTS=0`). A rota de incidente existe sempre e devolve lista vazia quando não há
  traces v2 (ex.: pedido manual ou flags desligadas).
- A “Regra de alerta” mostra as transições da timeline com a versão de regra registrada; a fusão
  usa `fusion-rules-v2` quando há trace v2 e cai para a entrada `FUSION` da timeline
  (`fusion-rules-v1`) quando só há v1. A cobertura usa o trace v2 quando existe; senão o snapshot
  do incidente, rotulado `coverage-rules-v2` apenas quando há dados de cobertura.
- Nos Insights, “combinados” e “divergências” contam traces `fusion` com decisão `fuse`/`diverge`
  na janela de 7 dias; “períodos sem cobertura” usa os incidentes sem cobertura da mesma janela;
  “avisos enviados” conta avisos com status `SENT` dos incidentes da janela. Com
  `FG_V12_AGENTS=0`, os traces ficam indisponíveis e a linha mostra “—” para combinados/divergências.
- O aviso de notificação não exibe destinatário nem número cru; mostra canal humano e status.

## rc31 — camada técnica (20/12/2026, `feat/v12-tech-layer`, tag `v1.2-rc31`)

- **Base:** a `main` em `a2f5d3d` tinha rc29 (Dona Cleusa) e ainda não tinha o rc30
  (`feat/v12-agents-visible`, tag `v1.2-rc30`). Para cumprir o item 1 sem duplicar trabalho, os
  commits do rc30 foram trazidos por cherry-pick para esta branch. Como a tag `v1.2-rc30` já
  existia naquela branch, esta entrega foi marcada como **`v1.2-rc31`**.
- **Números da faixa “Construído para ser verificável”:** 351 testes de backend (a proposta dizia
  349; os 2 testes novos de leitura dos traces do rc30 elevaram o total real); 20 → 1 é o teste de
  concorrência real (`test_postgres.py`: 20 entregas simultâneas → 1 incidente); 0 uploads é o
  teste de privacidade (`privacy.spec.ts`: nenhum frame/imagem sai da origem); 12 cenários é o
  arquivo `benchmark_scenarios.v1.json`. O número de testes é estático no texto e deve ser revisto
  se a suíte mudar.
- **Textos dos cartões da seção “A inteligência por trás do cuidado”:** os textos curtos literais
  do PO não vieram anexados; foram redigidos pela equipe com afirmações verificáveis e sem claim
  clínico. O diagrama dos agentes em “Conheça a tecnologia” e o bloco do incidente vêm do rc30.
- **/technology:** a seção “Implementado e desligado / experimental” cita apenas Android/Wear OS
  (compilados e testados, sem aparelho físico) e geointeligência de rotas (provedor simulado);
  não menciona camada de IA/LLM. O link “Abrir um incidente de exemplo” usa o primeiro incidente
  da sessão quando existe; sem sessão ou sem incidentes, leva a /care para criar um de teste.
  “Desenvolvimento com Fireworks Nexus” não exibe nome de conta nem credencial.

## rc38 — rate limiting da v1.2 e hops de proxy (20/12/2026, `fix/v12-rate-limit`, tag `v1.2-rc38`)

- **Limite geral:** o override `deploy/v12/docker-compose.v12.yml` define
  `FG_RATE_LIMIT_RPM: "${FG_RATE_LIMIT_RPM:-600}"` no serviço `backend`; a v1.1 continua com
  `FG_RATE_LIMIT_RPM: "120"` no compose base. `FG_RATE_LIMIT_SESSION_RPM` continua 20/min.
  Com `FG_RATE_LIMIT_RPM=6000` no `deploy.env`, o `docker compose config` do v1.2 mostra
  6000; sem a variável, mostra 600; o v1.1 mostra 120.
- **`FG_TRUSTED_PROXY_HOPS`:** o caminho atual é **Traefik → nginx (`web`) → backend**, não
  Traefik direto no backend; são **2 proxies confiáveis** e o compose base já define
  `FG_TRUSTED_PROXY_HOPS: "2"`. O override v1.2 **não** reduz para 1 hop: com 1 hop a chave
  do limitador viraria o IP do Traefik e todos os clientes compartilhariam o mesmo limite.
  Teste existente `test_ratelimit.py` (6 testes) confirma o IP real da direita com hops=2;
  cadeia real simulada (`remote_addr`=nginx, `X-Forwarded-For: cliente, traefik`) devolve o
  IP do cliente com hops=2 e o IP do Traefik com hops=1.
- **Não verificado:** os limites não foram exercitados sob carga real nem contra o
  Traefik/nginx da VPS; a validação foi por `docker compose config` e testes unitários.
