# FallGuard Wear OS (v1.2 — RF37)

App Kotlin para Galaxy Watch (Wear OS 3+) que lê **somente** acelerômetro e, se existir,
giroscópio via **Android `SensorManager`**, monta o envelope de evidência v2
(`contracts/v1.2/evidence-envelope.v2.json`) com `device_kind = "WEAR_OS"` e
`body_position = "WRIST"`, e envia por HTTPS direto ou via celular (Data Layer), com fila
local idempotente, backoff e heartbeat.

Protótipo experimental em modo TEST. **Não é dispositivo médico.** Sem validação clínica, sem
alegação de prevenção, eficácia ou superioridade. Nenhuma queda humana é provocada.

## Status de verificação (honesto)

| Item | Status |
|---|---|
| Compilação (`gradle -p wear assembleDebug`) | **COMPILADO** em 20/12/2026 rc33 (JDK 17 + Android SDK 34 + Gradle 8.9; ver seção abaixo) |
| Testes unitários JUnit (`testDebugUnitTest`) | **37 testes, 0 falhas, 0 erros, 0 pulados** em 20/12/2026 rc33 (`WearPairingTest` 6 novos) |
| Pareamento celular → relógio (`/fallguard/pair`) | **IMPLEMENTADO** (rc33): `WearPairListenerService` valida e guarda a sessão só em memória; **não validado em relógio/celular físicos** (HV-07/HV-11) |
| Execução em emulador Wear OS | **NÃO EXECUTADO** |
| Validação em Galaxy Watch físico (IMU, timestamps, taxa efetiva, bateria, FGS) | **PENDENTE — HV-07** (`docs/HUMAN_VALIDATION_BACKLOG.md`) |
| Integração Health Services (evento nativo de queda) | **ESQUELETO NÃO VALIDADO** — desligada por padrão; símbolos a confirmar na versão real do Health Services em HV-07 |
| Receptor do transporte `VIA_PHONE` no celular | **IMPLEMENTADO no app Android (experimental, 18/12/2026)**: `WearRelayListenerService` + `RelayInbox` persistentes, drenados pelo `CaptureService` para a fila idempotente; testado só em JVM (`RelayInboxTest`, 7 testes); **não validado em relógio/celular físicos** (HV-07/HV-11) |

Nada aqui foi executado em hardware real. Entradas de teste são **SINTÉTICAS** e servem só
para lógica pura.

## Build verificado em 20/12/2026 (rc33 — sessão recebida do celular)

Ambiente: mesmo toolchain WSL2 fora do repositório (`~/.local/fg-toolchain`: Temurin JDK
`17.0.21.1+2`, Android SDK 34/35, Gradle 8.9, AGP 8.7.3, Kotlin 2.0.21).

```bash
export JAVA_HOME="$HOME/.local/fg-toolchain/jdk"
export ANDROID_HOME="$HOME/.local/fg-toolchain/sdk"
export ANDROID_SDK_ROOT="$HOME/.local/fg-toolchain/sdk"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$HOME/.local/fg-toolchain/gradle/gradle-8.9/bin:$PATH"
gradle -p wear assembleDebug testDebugUnitTest --no-daemon --console=plain
```

Resultado real observado:

- `assembleDebug`: **OK** — `BUILD SUCCESSFUL`; APK de debug em
  `wear/app/build/outputs/apk/debug/app-debug.apk` (6.968.550 bytes; `build/` ignorado pelo
  git e **não versionado**). `BuildConfig.WEAR_ENABLED = true` no build **debug** (release
  continua `false`); `TRANSPORT = "HTTPS_DIRECT"`.
- `testDebugUnitTest`: **OK** — **37 testes, 0 falhas, 0 erros, 0 pulados**: os 31 anteriores
  + `WearPairingTest` (6: payload válido do celular, `http` recusado, payload adulterado/JSON
  quebrado, token inválido, posição inválida, `device_id` `wear-<4 hex>`).
- `applicationId` agora é **`com.fallguard.mobile`** (o mesmo do app do celular), exigência do
  Wear OS Data Layer. O namespace Kotlin continua `com.fallguard.wear`. Assinatura de debug
  conferida com `apksigner verify --print-certs` nos dois APKs: mesma chave `CN=Android Debug`,
  SHA-256 `73a39222eedf2039277cf3aa5130366d4ab8cccd6f9a823d17b969b61b5f4b16` (keystore padrão
  `~/.android/debug.keystore`, fora do repositório).
- Manifesto mesclado: label `FallGuard`, ícone adaptativo com `monochrome`, serviço
  `WearPairListenerService` com `MESSAGE_RECEIVED` em `wear://*/fallguard/pair`.

O que **NÃO** foi verificado no rc33:

- Pareamento real celular → relógio pelo Data Layer, tela redonda, ícone e envio HTTPS/relay
  em Galaxy Watch físico ou emulador — **HV-07 pendente**.
- Captura de print da tela do relógio: sem emulador/dispositivo conectado, nenhum PNG foi
  gerado.

## Build verificado em 17/12/2026 (histórico)

Ambiente: WSL2 Linux x86_64, toolchain instalada **fora do repositório** em
`~/.local/fg-toolchain` pelo script `android/scripts/install_toolchain_wsl.sh` (no worktree do
app Android):

- Temurin JDK `17.0.21.1+2` (Adoptium API, build 17.0.21.1+2)
- Android SDK command-line tools `12.0` (`commandlinetools-linux-11076708_latest.zip`);
  pacotes instalados: `platform-tools`, `platforms;android-34`, `platforms;android-35`,
  `build-tools;34.0.0`, `build-tools;35.0.0`
- Gradle `8.9` (o `gradle-wrapper.jar` continua não versionado; usou-se o binário baixado)
- AGP `8.7.3`, Kotlin `2.0.21`

Comandos exatos (a partir da raiz do worktree):

```bash
export JAVA_HOME="$HOME/.local/fg-toolchain/jdk"
export ANDROID_HOME="$HOME/.local/fg-toolchain/sdk"
export ANDROID_SDK_ROOT="$HOME/.local/fg-toolchain/sdk"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$HOME/.local/fg-toolchain/gradle/gradle-8.9/bin:$PATH"
gradle -p wear assembleDebug testDebugUnitTest --no-daemon --console=plain
```

Resultado real observado:

- `assembleDebug`: **OK** — `BUILD SUCCESSFUL` (exit 0); APK gerado em
  `wear/app/build/outputs/apk/debug/app-debug.apk` (6.939.843 bytes; diretório `build/`
  ignorado pelo git e **não versionado**).
- `testDebugUnitTest`: reexecução em 17/12/2026 após alinhar as rotas ao gateway v1.2
  (`/v1/v2/evidence`, `/v1/v2/coverage/heartbeat`), reescrever o heartbeat para o contrato
  congelado `contracts/v1.2/heartbeat.v2.json` e mudar a cadência para 2 s: **OK** —
  `BUILD SUCCESSFUL` (exit 0), **31 testes, 0 falhas, 0 erros, 0 pulados**:
  `BackoffTest` (1), `ClockStateTest` (5), `EnvelopeBuilderTest` (6), `HeartbeatTest` (3),
  `ImuFallHeuristicTest` (4), `QueueIdempotencyTest` (6), `RateTrackerTest` (3),
  `WatchFallEventTest` (3).
- Histórico da 1ª execução (antes do alinhamento v2): **28 testes, 1 falha** em
  `QueueIdempotencyTest.dueRespectsBackoffAfterFailure`, porque `LocalQueue.markFailed`
  chamava `Backoff.delayMs(attempts)` (attempts já incrementado → 1ª falha esperava 2000 ms em
  vez de 1000 ms). Corrigido para `Backoff.delayMs(attempts - 1)` em `LocalQueue.kt`
  (1ª falha = 1 s, 2ª = 2 s, 4 s …), alinhado ao `BackoffTest` e ao app Android. A 2ª execução
  falhou em `QueueIdempotencyTest.kt:74` (`expected:<2000> but was:<3000>`): a expectativa
  somava `nowMs=1000` ao backoff de 1 s em vez de 2 s; corrigida para `3000` sem alterar o
  backoff. A 3ª execução passou com 28 testes.
- Compilado + testes JVM; **não testado em aparelho** (HV-07).

O que **NÃO** foi verificado:

- Execução em Galaxy Watch físico ou emulador Wear OS — **HV-07 pendente**.
- Comportamento real de `SensorManager`, foreground service `dataSync`, Doze/AOD, bateria,
  Data Layer (`VIA_PHONE`), TLS e permissões de runtime em dispositivo.
- Build `release` (apenas `debug` foi compilado).
- Os testes JVM cobrem apenas lógica pura; não exercitam `WearCollectorService`,
  `WearSensorCollector`, transports nem a UI.

## Decisões de produto e contrato

- **Sem Samsung Health Sensor SDK.** Ele exige parceria com a Samsung. O app usa apenas
  `android.hardware.SensorManager` (`TYPE_ACCELEROMETER`, `TYPE_GYROSCOPE` opcional).
- **Posição e tipo de dispositivo fixos e declarados:** `body_position = "WRIST"`,
  `device_kind = "WEAR_OS"`. Capacidades (`ACCEL` sempre; `GYRO` com `available` conforme o
  relógio; sem `BARO`) são declaradas no envelope e no heartbeat — o backend nunca presume
  sensor.
- **Evento nativo de queda do Health Services (opcional, flag `HEALTH_SERVICES_FALL_ENABLED`,
  padrão `false`).** Quando habilitado e validado no dispositivo, o evento é registrado com o
  rótulo exato **"algoritmo do relógio, não do FallGuard"** em `features.provenance_note`, com
  `features.fallguard_algorithm = false`, `features.algorithm_owner = "WATCH_HEALTH_SERVICES"`,
  `source_id = "wear-health-services-fall-detection"` e
  `detector_version = "watch-health-services-fall-detection-v1"`. **Nunca** é apresentado como
  algoritmo do FallGuard. Hoje a classe `HealthServicesFallSource` é um esqueleto que não
  registra listener e não fabrica eventos; o app segue apenas com `SensorManager`.
- **Heurística própria do pulso (experimental):** `ImuFallHeuristic` gera apenas candidato
  `POSSIBLE_IMPACT` (`detector_version = "wear-imu-rules-v1"`), com limiares de engenharia
  (queda livre < 0,35 g por ≥ 120 ms, impacto > 3 g, imobilidade ≥ 1 s). Não é parâmetro
  clínico e precisa de HV-07.
- **Envelope v2:** `schema_version = "2.0"`; todos os campos obrigatórios do contrato;
  `input_mode` e `provenance.mode = "LIVE"` para captura do relógio; `provenance.hardware_verified
  = false` até HV-07; `refs`/`rule_version` omitidos em eventos não derivados. Um validador
  local (`EnvelopeValidator`) aplica um subconjunto das regras do contrato antes de enfileirar.
- **Relógio:** `ClockTracker` produz `clock_state` / `clock_sync`:
  - sem sincronização → `UNSYNCED`, `source = NONE`;
  - sincronizado via `Date` HTTP do servidor (`NETWORK`) e idade ≤ 24 h e offset ≤ 2 s →
    `SYNCED` com `offset_ms` e `synced_at`;
  - sync expirado (> 24 h) → `UNSYNCED`;
  - offset > 2 s → `UNKNOWN`.
  - `observed_at` usa a hora do dispositivo corrigida pelo offset conhecido.
- **Fila local idempotente:** `LocalQueue` persiste um arquivo por evento em `filesDir/queue`,
  chave **`session_id|event_id`** (mesma chave de idempotência do contrato v2). Reenfileirar a
  mesma chave é ignorado. Tamanho limitado (`QUEUE_MAX_SIZE`, padrão 500); ao exceder, o mais
  antigo é descartado. Falha retentável agenda reenvio com backoff exponencial determinístico
  (1 s, 2 s, 4 s … = 1 s × 2^(tentativa−1), teto 300 s); falha permanente (HTTP 4xx de contrato) é descartada e
  contada. Drenagem a cada 5 s.
- **Transporte configurável:** `HTTPS_DIRECT` (padrão; `HttpsURLConnection` com validação de
  certificado padrão da plataforma, sem `TrustManager` customizado, só `https://`) ou
  `VIA_PHONE` (Wear OS Data Layer `MessageClient` para o nó do celular). Endpoints padrão são
  placeholders `.invalid` apontando para as rotas do gateway v1.2 (`POST /v1/v2/evidence` e
  `POST /v1/v2/coverage/heartbeat`); configurar em `app/build.gradle.kts` ou nas preferências
  locais. Nenhum segredo é embutido no app.
- **Heartbeat:** payload conforme o contrato congelado `contracts/v1.2/heartbeat.v2.json`
  (`schema_version "2.0"`, `session_id`, `device_id`, `device_kind "WEAR_OS"`,
  `body_position "WRIST"`, `sensors[]` com `available`/`sampling_effective_hz` sem `note`,
  `clock_state`, `sent_at`, `sequence`, `active`, `quality {state, reasons}`), a cada
  `HEARTBEAT_INTERVAL_MS` = **2 s** (mesma cadência do celular), para não deixar a cobertura
  ficar stale (6 s) / unavailable (12 s) no gateway v1.2. O intervalo menor aumenta os
  wake-ups de rádio e o consumo de bateria — trade-off não medido em relógio físico (HV-07).
- **WEAR_ENABLED por buildType (rc33):** no build **debug**, `WEAR_ENABLED = true` — o app
  fica pronto para receber a sessão do celular, mas **só coleta após receber a sessão e o
  usuário tocar "Iniciar"**. No build **release**, `WEAR_ENABLED = false` (app desligado). A
  coleta também exige `enabled = true` nas preferências locais (definido pelo toque em
  "Iniciar").

## Pareamento pelo celular (rc33)

1. No celular, abra `/care` → **Sensores** → conectar celular e leia o QR no app Android
   ("Ler QR do painel").
2. Ainda no app Android, toque em **"Enviar ao relógio"**: o celular envia pelo Wear OS Data
   Layer (`MessageClient`, path `/fallguard/pair`) a base URL HTTPS, `session_id`,
   `subject_ref`, o token e `body_position = WRIST`.
3. O relógio recebe em `WearPairListenerService`, valida com as mesmas regras do
   `Pairing.kt` do celular (base HTTPS, regex de `session_id`/`subject_ref`/`token`, `v=1`,
   posição `WRIST`) e guarda **somente em memória** (`WearSessionMemory`). O `device_id` do
   relógio é `wear-<4 hex aleatórios>`.
4. A tela redonda mostra o status: **"Aguardando o celular"** → **"Pronto"** (sessão
   recebida) → **"Coletando"** (após tocar **"Iniciar"**), ou uma mensagem humana de erro
   (ex.: sessão inválida recebida). **"Parar"** encerra a coleta.
5. Se o processo do relógio morrer, a sessão em memória se perde e o status volta a
   "Aguardando o celular" — basta reenviar do celular.

**Mesmo `applicationId` e assinatura:** o Wear OS Data Layer exige o mesmo pacote e a mesma
assinatura nos dois lados. O `applicationId` do relógio foi ajustado para
`com.fallguard.mobile` (igual ao celular) e os dois builds de debug usam o mesmo keystore de
debug (`~/.android/debug.keystore`, SHA-256
`73a39222eedf2039277cf3aa5130366d4ab8cccd6f9a823d17b969b61b5f4b16`). Para builds de release,
assine os dois APKs com a mesma chave.

**Envio:** com `HTTPS_DIRECT`, o relógio envia direto para
`https://<host-do-pareamento>/v1/v2/evidence` e `/v1/v2/coverage/heartbeat` com
`Authorization: Bearer <token>` em memória, heartbeat de 2 s e `device_kind = WEAR_OS`. Se o
envio direto falhar de forma retentável (ex.: sem rede), o `FallbackTransport` usa o relay via
celular já existente (`PhoneRelayTransport` → `/fallguard/v2/envelope` e
`/fallguard/v2/heartbeat` → `WearRelayListenerService` no app Android). Com `VIA_PHONE` o
relay é usado direto.

**Token:** nunca vai para log, Toast, arquivo ou `SharedPreferences` em nenhum dos dois apps;
vive só em memória (`SessionMemory` no celular; `WearSessionMemory` no relógio).

**Tela e ícone:** tela redonda com o logo FallGuard (escudo com linha de pulso, mesmo vector
drawable do celular), nome "FallGuard", aviso "Protótipo experimental · não aciona
emergência", status e botões Iniciar/Parar. Ícone adaptativo com o mesmo logo, fundo `#052B2E`
e monocromático.

## Limites de bateria e segundo plano (Wear OS)

Documentação obrigatória do RF37 — estes limites não foram medidos em relógio físico (HV-07):

1. **Restrições de segundo plano do Wear OS.** O sistema é agressivo com apps em segundo
   plano e com o relógio em modo ambiente (AOD). Coleta contínua só é viável enquanto o app
   está em primeiro plano ou em **foreground service** com notificação persistente. Quando o
   relógio entra em ambiente/Doze ou o app é colocado em segundo plano sem FGS, o sistema pode
   suspender callbacks de sensores; os eventos não observados não são reconstruídos nem
   inventados. O `ClockTracker` continua marcando `clock_state` honestamente.
2. **Foreground service tipo `dataSync`.** O manifesto declara
   `android:foregroundServiceType="dataSync"` com `FOREGROUND_SERVICE_DATA_SYNC`. Escolhemos
   `dataSync` (coleta + fila + envio) porque não exige permissão de runtime `BODY_SENSORS`,
   que o acelerômetro via `SensorManager` não requer. Alternativa para versões futuras:
   `health` (exige `FOREGROUND_SERVICE_HEALTH` e pré-requisito de sensor corporal/saúde) —
   revisar em HV-07. No Android 14+ o tipo é obrigatório; no Android 15+ serviços `dataSync`
   têm limite de tempo por dia (6 h em 24 h), após o qual o sistema chama `onTimeout` e o
   serviço precisa parar. **Não há garantia de coleta 24/7.**
3. **Doze e App Standby.** Mesmo com FGS, o relógio pode entrar em Doze profundo; o
   `WAKE_LOCK` declarado é apenas o mínimo necessário para o FGS e não é usado para segurar a
   CPU continuamente. A drenagem da fila e o heartbeat usam um `ScheduledExecutorService`
   dentro do processo do serviço; se o processo for morto, a fila em disco preserva os
   eventos até o próximo início. `START_NOT_STICKY` evita reinício automático silencioso.
4. **Trade-off de amostragem.** Padrão **25 Hz** (`SAMPLING_HZ = 25`, período 40 ms no
   `SensorManager`) em vez de `SENSOR_DELAY_GAME` (~50 Hz): menos CPU e bateria, mas menor
   resolução temporal para a queda livre. A taxa efetiva é **medida** (`RateTracker`, janela
   de 2 s) e reportada em `sampling_effective_hz` e `capabilities[].sampling_effective_hz`;
   se o sistema entregar menos, o envelope declara o valor medido, não o solicitado. A
   heurística exige janela mínima de 120 ms de queda livre — taxa efetiva muito baixa pode
   perder eventos; o relatório de cobertura do backend deve refletir isso. Não há batching
   agressivo de sensores configurado (maior latência).
5. **Giroscópio opcional.** Se o relógio não tiver giroscópio, `GYRO` é declarado
   `available = false` com nota `gyroscope_not_present`; nenhum giroscópio é simulado.
6. **Heartbeat e fila.** Heartbeat de **2 s** (igual ao celular) para manter a cobertura do
   relógio dentro dos limiares do gateway v1.2 (stale 6 s, unavailable 12 s). Isso troca
   economia de bateria por cobertura fresca: são mais wake-ups de rádio que o intervalo
   anterior de 15 s, e o consumo real não foi medido em relógio físico (HV-07). A fila
   limitada (500 eventos) evita crescimento de disco; eventos além do limite são descartados
   do mais antigo (contado em `evictedCount`).
7. **Rádio e Wi-Fi/BT.** `HTTPS_DIRECT` usa o rádio do relógio (Wi-Fi/LTE/BT pelo celular);
   `VIA_PHONE` usa Bluetooth via Data Layer. Sem rede, os eventos ficam na fila com backoff
   até 300 s entre tentativas.

## Permissões

| Permissão | Uso |
|---|---|
| `INTERNET` | Envio HTTPS direto do envelope v2 e heartbeat |
| `ACCESS_NETWORK_STATE` | Diagnóstico de conectividade para retry |
| `FOREGROUND_SERVICE` | Serviço de coleta em primeiro plano |
| `FOREGROUND_SERVICE_DATA_SYNC` | Tipo `dataSync` obrigatório no Android 14+ |
| `POST_NOTIFICATIONS` | Notificação persistente do FGS (runtime no Android 13+) |
| `WAKE_LOCK` | Mínimo para o FGS |

Não são pedidas permissões de localização, contatos, armazenamento, câmera ou `BODY_SENSORS`
(o `SensorManager` de acelerômetro/giroscópio não exige permissão de runtime no Wear OS). O
manifesto declara `android.hardware.type.watch`, acelerômetro obrigatório e giroscópio
opcional.

## Estrutura

```
wear/
├── settings.gradle.kts / build.gradle.kts / gradle.properties
├── gradle/wrapper/gradle-wrapper.properties   (sem gradle-wrapper.jar versionado)
└── app/
    ├── build.gradle.kts                        (flags BuildConfig, JDK 17, compileSdk 34)
    └── src/
        ├── main/AndroidManifest.xml
        ├── main/res/values/strings.xml
        ├── main/java/com/fallguard/wear/
        │   ├── MainActivity.kt                 (tela redonda: logo, status, Iniciar/Parar)
        │   ├── WearConfig.kt                   (flags/transporte; sessão NÃO fica aqui)
        │   ├── core/                           (lógica pura, testável em JVM)
        │   │   ├── Envelope.kt                 (modelo + EnvelopeBuilder v2)
        │   │   ├── EnvelopeValidator.kt        (subconjunto do contrato v2)
        │   │   ├── Json.kt / Iso8601
        │   │   ├── WearPairing.kt              (valida /fallguard/pair e gera device_id wear-xxxx)
        │   │   ├── WearSessionMemory.kt        (sessão/token só em memória)
        │   │   ├── ClockState.kt               (ClockTracker → clock_state/clock_sync)
        │   │   ├── Backoff.kt
        │   │   ├── LocalQueue.kt               (idempotente por session_id|event_id)
        │   │   ├── Heartbeat.kt
        │   │   ├── WatchFallEvent.kt           (rótulo "algoritmo do relógio, não do FallGuard")
        │   │   ├── ImuFallHeuristic.kt         (candidato experimental do pulso)
        │   │   └── RateTracker.kt              (taxa efetiva Hz)
        │   ├── sensor/WearSensorCollector.kt   (SensorManager)
        │   ├── health/                         (interface + esqueleto Health Services)
        │   ├── transport/                      (HTTPS_DIRECT com Bearer, VIA_PHONE, FallbackTransport, factory)
        │   ├── sync/QueueSender.kt             (drenagem + backoff + heartbeat)
        │   └── service/                        (WearCollectorService dataSync + WearPairListenerService)
        └── test/java/com/fallguard/wear/core/  (JUnit: envelope, fila, rótulo, clock_state, backoff, heurística, taxa)
```

## Build (JDK 17 + Android SDK)

Requisitos: **JDK 17**, **Android SDK** com Platform 34 e Build-Tools (via Android Studio
ou `sdkmanager`), `ANDROID_HOME`/`ANDROID_SDK_ROOT` definido, Gradle 8.9 (ou Android Studio).
O `gradle-wrapper.jar` não é versionado; use o `gradle` instalado (8.9+), gere o wrapper com
`gradle wrapper --gradle-version 8.9`, ou rode o script de instalação da toolchain no WSL
(`android/scripts/install_toolchain_wsl.sh`, no worktree Android), que instala tudo em
`~/.local/fg-toolchain` fora do repositório.

```bash
cd wear
export JAVA_HOME="$HOME/.local/fg-toolchain/jdk"            # ajuste para o seu JDK 17
export ANDROID_HOME="$HOME/.local/fg-toolchain/sdk"         # ajuste para o seu SDK
export PATH="$JAVA_HOME/bin:$HOME/.local/fg-toolchain/gradle/gradle-8.9/bin:$PATH"
# Opcional: aceitar licenças e instalar platform/build-tools
# sdkmanager "platforms;android-34" "build-tools;34.0.0"

# Testes unitários JVM (lógica pura)
gradle :app:testDebugUnitTest --no-daemon

# APK de debug
gradle :app:assembleDebug --no-daemon
# saída: app/build/outputs/apk/debug/app-debug.apk
```

### Emulador Wear OS

1. No Android Studio: Device Manager → Create Device → Wear OS → imagem **Wear OS 4 (API 33)
   ou API 34**.
2. Instale: `adb install -r app/build/outputs/apk/debug/app-debug.apk`.
3. Abra o app no emulador. O app está desligado por padrão (`WEAR_ENABLED=false`).

### Galaxy Watch físico — depuração sem fio (adb pair/connect/install)

1. Ativar Opções do desenvolvedor e Depuração ADB sem fio no relógio (Configurações →
   Sobre → Informações do software → toque em Versão do software; depois em Depuração ADB
   sem fio). O relógio e o computador precisam estar na mesma rede Wi-Fi.
2. No relógio, toque em "Parear com novo dispositivo" e anote o IP, a porta de pareamento e o
   código de 6 dígitos.
3. No computador:
   ```bash
   export PATH="$HOME/.local/fg-toolchain/sdk/platform-tools:$PATH"
   adb pair <ip-do-relogio>:<porta-de-pareamento>     # informe o código de 6 dígitos
   adb connect <ip-do-relogio>:<porta-de-conexao>     # porta de depuração sem fio
   adb devices                                         # deve listar o relógio
   adb -s <ip-do-relogio>:<porta> install -r wear/app/build/outputs/apk/debug/app-debug.apk
   ```
   (Se houver celular e relógio conectados ao mesmo `adb`, use `-s` para escolher o relógio.)
4. O APK de debug já sai com `WEAR_ENABLED = true`. Instale também o APK do celular
   (`android/app/build/outputs/apk/debug/app-debug.apk`), leia o QR no celular e toque em
   "Enviar ao relógio". No relógio, o status vai para "Pronto"; toque em "Iniciar" para
   coletar. Use apenas sessões de demonstração; nunca commite dados reais.
5. Para builds de release, assine celular e relógio com a mesma chave e mantenha o
   `applicationId` `com.fallguard.mobile` nos dois.

Para `VIA_PHONE` (ou como fallback automático do `HTTPS_DIRECT` sem rede), o app do celular
escuta os paths `/fallguard/v2/envelope` e `/fallguard/v2/heartbeat` no
`WearRelayListenerService` (já existente no `android/`).

## Testes unitários (JUnit, lógica pura)

- `EnvelopeBuilderTest` — campos obrigatórios, `WEAR_OS`/`WRIST`, `schema_version "2.0"`,
  JSON, validação de derivados e clock_state, heartbeat sem campos pessoais.
- `HeartbeatTest` — payload exato do contrato congelado `heartbeat.v2.json`, regra de
  `quality` (VALID sem reasons; DEGRADED/INVALID com reasons) e rejeição de campos extras.
- `QueueIdempotencyTest` — idempotência `session_id|event_id`, limite com descarte do mais
  antigo, backoff, persistência em disco, drenagem com falha retentável/permanente.
- `WatchFallEventTest` — rótulo exato **"algoritmo do relógio, não do FallGuard"**,
  `fallguard_algorithm = false`, `detector_version` de relógio, impossibilidade de sobrescrever
  o rótulo.
- `ClockStateTest` — `UNSYNCED`/`SYNCED`/`UNKNOWN`, expiração, offset, `observed_at`.
- `WearPairingTest` (rc33) — payload recebido do celular válido, base `http` recusada,
  payload adulterado/JSON quebrado, token inválido, posição inválida e `device_id`
  `wear-<4 hex>`.
- `BackoffTest`, `ImuFallHeuristicTest` (fixtures SINTÉTICAS), `RateTrackerTest`.

**Estes testes foram executados em 20/12/2026 (rc33)** (JDK 17 + Gradle 8.9): 37 testes, 0
falhas (ver "Build verificado em 20/12/2026"). Fixtures sintéticas de teste não comprovam
detecção em pessoas.

## Pendência de validação humana — HV-07 (física)

Pendente no `docs/HUMAN_VALIDATION_BACKLOG.md` (HV-07): sessão supervisionada em Galaxy Watch
real para medir taxa efetiva de amostragem, timestamps/`clock_state`, comportamento do
foreground service em segundo plano/Doze, consumo de bateria, TLS contra o backend de teste e
(eventualmente) o evento nativo de queda do Health Services. No rc33, inclui o pareamento
real celular → relógio pelo Data Layer (mesmo `applicationId`/assinatura), a tela redonda com
logo/status e o envio direto com fallback pelo relay do celular. Nenhuma métrica de bateria,
desempenho ou detecção foi medida até aqui. Sem prints, vídeos, chaves ou dados pessoais no
repositório.
