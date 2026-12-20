# FallGuard Mobile — Android (FRENTE 1 / RF31)

App Android Kotlin (v1.2) que coleta acelerômetro/giroscópio (e barômetro **somente se o
aparelho tiver**, declarando `available: false` quando ausente) em foreground service, monta o
envelope v2 congelado em `contracts/v1.2/evidence-envelope.v2.json` e envia por HTTPS com
heartbeat e fila local idempotente.

> **Status: COMPILADO E TESTES JVM EXECUTADOS em 20/12/2026 (rc33)** (ver "Build verificado em
> 20/12/2026" abaixo). Nenhuma captura em aparelho físico nem execução em emulador foi feita:
> validação em dispositivo = **HV-11** (pendente). O app **nunca** deve ser apresentado como
> captura `LIVE` validada sem essa validação.
>
> Produto experimental em modo TEST. **Não é dispositivo médico.** Sem validação clínica, sem
> alegação de prevenção, eficácia ou superioridade.

## Build verificado em 20/12/2026 (rc32/rc33 — QR, identidade visual e envio ao relógio)

Ambiente: mesmo toolchain WSL2 fora do repositório (`~/.local/fg-toolchain`: Temurin JDK
`17.0.21.1+2`, Android SDK 35, Gradle 8.9, AGP 8.7.3, Kotlin 2.0.21).

Comandos exatos (a partir da raiz do worktree):

```bash
export JAVA_HOME="$HOME/.local/fg-toolchain/jdk"
export ANDROID_HOME="$HOME/.local/fg-toolchain/sdk"
export ANDROID_SDK_ROOT="$HOME/.local/fg-toolchain/sdk"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$HOME/.local/fg-toolchain/gradle/gradle-8.9/bin:$PATH"
gradle -p android assembleDebug -PfgBaseUrl=https://fallguard-v12.jjnetwork.com.br testDebugUnitTest --no-daemon --console=plain
```

Resultado real observado (saída do Gradle):

- `assembleDebug`: **OK** — `BUILD SUCCESSFUL` (exit 0); APK de debug gerado em
  `android/app/build/outputs/apk/debug/app-debug.apk` (3.258.118 bytes no rc33; `build/` é ignorado
  pelo git e **não versionado**). `BuildConfig.BASE_URL =
  "https://fallguard-v12.jjnetwork.com.br"`, `LIVE_CAPTURE = false`.
- `testDebugUnitTest`: **OK** — **47 testes, 0 falhas, 0 erros, 0 pulados** (rc33):
  `ClockStateTest` (5), `EnvelopeBuilderTest` (6), `HeartbeatTest` (6), `OutboxQueueTest` (9),
  `PairMessageTest` (4 — montagem da mensagem celular → relógio, base `http` recusada,
  token/sessão inválidos, posição diferente de `WRIST` recusada), `PairingTest` (8 — válido em
  `/capture.html` e `/spike.html`, host `http` recusado, payload adulterado, token inválido,
  posição inválida, base64 quebrado/rota inválida, `device_id` `android-app-<4 hex>`),
  `RelayInboxTest` (7), `WindowTest` (2).
- Manifesto mesclado (`aapt2 dump badging`): label `FallGuard`, ícone adaptativo
  `@mipmap/ic_launcher`/`ic_launcher_round` com `monochrome`; permissões `INTERNET`,
  `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_HEALTH`, `ACTIVITY_RECOGNITION`,
  `POST_NOTIFICATIONS`, `ACCESS_NETWORK_STATE` (trazida pela biblioteca GMS) e a permissão
  interna `DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`. **Sem `CAMERA`.**
- Dependência nova: `com.google.android.gms:play-services-code-scanner:16.1.0`
  (`GmsBarcodeScanning`, somente `Barcode.FORMAT_QR_CODE`).

O que **NÃO** foi verificado no rc32/rc33:

- Execução da leitura do QR em aparelho físico ou emulador (HV-11); o Google Code Scanner
  depende do Google Play Services no aparelho.
- Envio real ao relógio pelo Data Layer (`Enviar ao relógio` → `/fallguard/pair`), que exige
  o app Wear OS com o mesmo `applicationId`/assinatura e um relógio conectado (HV-07/HV-11).
- Captura de print da tela do app: não há emulador nem imagem de sistema instalados no
  toolchain e `adb devices` está vazio — **nenhum PNG foi gerado**.

## Build verificado em 17/12/2026 (histórico)

Ambiente: WSL2 Linux x86_64, toolchain instalada **fora do repositório** em
`~/.local/fg-toolchain` por `android/scripts/install_toolchain_wsl.sh`:

- Temurin JDK `17.0.21.1+2` (Adoptium API, build 17.0.21.1+2)
- Android SDK command-line tools `12.0` (`commandlinetools-linux-11076708_latest.zip`);
  pacotes instalados: `platform-tools`, `platforms;android-35`, `platforms;android-34`,
  `build-tools;35.0.0`, `build-tools;34.0.0`
- Gradle `8.9` (o `gradle-wrapper.jar` continua não versionado; usou-se o binário baixado)
- AGP `8.7.3`, Kotlin `2.0.21`

Comandos exatos (a partir da raiz do worktree):

```bash
export JAVA_HOME="$HOME/.local/fg-toolchain/jdk"
export ANDROID_HOME="$HOME/.local/fg-toolchain/sdk"
export ANDROID_SDK_ROOT="$HOME/.local/fg-toolchain/sdk"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$HOME/.local/fg-toolchain/gradle/gradle-8.9/bin:$PATH"
gradle -p android assembleDebug testDebugUnitTest --no-daemon --console=plain
```

Resultado real observado (saída do Gradle):

- `assembleDebug`: **OK** — `BUILD SUCCESSFUL` (exit 0); APK gerado em
  `android/app/build/outputs/apk/debug/app-debug.apk` (2.100.924 bytes; diretório `build/`
  ignorado pelo git e **não versionado**).
- `testDebugUnitTest`: **OK** — **28 testes, 0 falhas, 0 erros, 0 pulados**:
  `ClockStateTest` (5), `EnvelopeBuilderTest` (6), `HeartbeatTest` (6), `OutboxQueueTest` (9),
  `WindowTest` (2).
- Reexecução em 17/12/2026 após alinhar as rotas ao gateway v1.2 (`/v1/v2/evidence`,
  `/v1/v2/coverage/heartbeat`) e reescrever o payload de heartbeat para o contrato congelado
  `contracts/v1.2/heartbeat.v2.json` (HeartbeatTest passou de 4 para 6 testes: payload exato,
  regras de `quality` e rejeição de campos/entradas inválidas).
- Compilado + testes JVM; **não testado em aparelho** (HV-11).

O que **NÃO** foi verificado:

- Instalação/execução em aparelho físico (Galaxy) ou emulador — **HV-11 pendente**.
- Comportamento real de sensores, foreground service, notificações, permissões de runtime e
  rede/TLS em dispositivo.
- Build `release` (apenas `debug` foi compilado).
- Os testes JVM cobrem apenas lógica pura; não exercitam `CaptureService`, `HttpSender`,
  `FileOutboxStore` ou a UI.

## O que foi verificado anteriormente (sem toolchain)

- A fixture `app/src/test/resources/fixtures/envelope_v2_synthetic.json` (rotulada
  `SYNTHETIC`) foi parseada como JSON e validada contra o JSON Schema congelado
  `contracts/v1.2/evidence-envelope.v2.json` com o validador de `backend/tests/test_contracts_v12.py`
  (controle negativo: campo extra é rejeitado).

## Estrutura

```
android/
├── settings.gradle.kts / build.gradle.kts / gradle.properties
├── app/build.gradle.kts            # compileSdk 35, minSdk 26, targetSdk 35, JDK 17
├── app/proguard-rules.pro
└── app/src/
    ├── main/AndroidManifest.xml
    ├── main/res/values/strings.xml # nome do app: FallGuard
    ├── main/res/values/colors.xml  # cores da plataforma (#052B2E, #8FF7EC...)
    ├── main/res/drawable/          # ic_fg_logo, ic_launcher_foreground, ic_launcher_monochrome
    ├── main/res/mipmap-anydpi-v26/ # ícone adaptativo (foreground + background + monochrome)
    ├── main/java/com/fallguard/mobile/
    │   ├── AppConfig.kt            # BASE_URL/LIVE_CAPTURE via build; caminhos e cadências
    │   ├── MainActivity.kt         # UI; QR do painel, link colado ou digitação manual
    │   ├── CaptureService.kt       # foreground service: sensores, janelas, heartbeat, fila
    │   ├── net/HttpSender.kt       # HTTPS apenas, sem redirect, Bearer em memória
    │   ├── storage/FileOutboxStore.kt
    │   └── core/                   # lógica pura, testável em JVM
    │       ├── Json.kt
    │       ├── ClockState.kt       # ClockState/ClockSource/ClockTracker
    │       ├── Envelope.kt         # EnvelopeBuilder + validação do contrato v2
    │       ├── Window.kt           # WindowAccumulator + heurística de impacto
    │       ├── Outbox.kt           # Backoff + OutboxQueue + OutboxCodec
    │       ├── Heartbeat.kt        # HeartbeatScheduler + payload de heartbeat v2
    │       ├── Pairing.kt          # parser/validador do QR (#pair=, https, device_id)
    │       ├── PairMessage.kt      # mensagem celular → relógio (/fallguard/pair)
    │       └── SessionMemory.kt    # passagem do token em memória (sem Intent/arquivo)
    └── test/java/com/fallguard/mobile/core/
        ├── OutboxQueueTest.kt      # idempotência, backoff, persistência, limite
        ├── EnvelopeBuilderTest.kt  # golden fixture, refs/rule_version, validação
        ├── ClockStateTest.kt       # SYNCED/UNSYNCED, tolerância, expiração
        ├── HeartbeatTest.kt        # cadência 2 s, payload heartbeat v2 congelado
        ├── PairingTest.kt          # QR válido/inválido, http recusado, token/posição/base64
        ├── PairMessageTest.kt      # montagem da mensagem celular → relógio
        └── WindowTest.kt           # taxa efetiva, picos, heurística
```

## Build (JDK 17 + Android SDK)

Para instalar a toolchain no WSL fora do repositório:
`bash android/scripts/install_toolchain_wsl.sh` (baixa Temurin JDK 17, Android command-line
tools, platforms/build-tools 34/35 e Gradle 8.9 em `~/.local/fg-toolchain`).

Pré-requisitos:

- JDK 17 (`java -version` deve mostrar 17.x)
- Android SDK com `platforms;android-35` e `build-tools` (ex.: 35.0.0); defina
  `ANDROID_HOME`/`ANDROID_SDK_ROOT` ou crie `android/local.properties` (não versionado) com
  `sdk.dir=/caminho/do/sdk`
- Gradle instalado (o **wrapper jar não está versionado**; use o `gradle` instalado, 8.9+)

```bash
cd android
gradle assembleDebug          # APK de debug
gradle testDebugUnitTest      # testes JUnit da lógica pura
```

O app fica **desligado por padrão** e não envia nada sem configuração explícita:

```bash
# opcional: embutir a Base URL HTTPS (sem segredo) no BuildConfig
gradle assembleDebug -PfgBaseUrl=https://seu-servidor.example
# SOMENTE após HV-11 (validação em aparelho físico): rotula captura como LIVE
gradle assembleDebug -PfgBaseUrl=https://seu-servidor.example -PfgLiveCapture=true
```

Sem `-PfgLiveCapture=true`, todo envelope sai como `input_mode`/`provenance.mode = SYNTHETIC`
e `provenance.hardware_verified = false`, mesmo rodando em aparelho real (conservador: nunca
reivindica LIVE sem validação física).

## Uso

### Pareamento pelo QR do painel (rc32)

1. No painel, abra `/care` → **Sensores** → **conectar celular** e mostre o QR na tela.
2. No app, toque no botão principal **"Ler QR do painel"** (Google Code Scanner; somente
   `QR_CODE`; **não** pede permissão `CAMERA`).
3. O app aceita somente `https://<host>/capture.html#pair=<payload>` ou
   `https://<host>/spike.html#pair=<payload>`, com o mesmo contrato de
   `web/src/ui/pairing.ts` (base64url, `v=1`, `session_id`/`subject_ref`/`token` validados por
   regex, `body_position` da lista fixa, `POCKET` como padrão). Host `http` ou qualquer QR
   inválido mostra mensagem humana e **não preenche nada**.
4. Com o QR válido, os campos são preenchidos: Base URL = esquema + host do QR (exige
   `https`), `session_id`, `subject_ref`, `body_position` e `device_id` do app no formato
   `android-app-<4 hex aleatórios>` (não reutiliza `web-capture-phone`). O token vai para o
   campo mascarado **apenas em memória**.
5. Opcional (rc33): toque em **"Enviar ao relógio"** para mandar a sessão ao app Wear OS
   pelo Data Layer (`/fallguard/pair`) — base URL HTTPS, `session_id`, `subject_ref`, token
   (só em memória) e `body_position = WRIST`. O relógio precisa ter o mesmo `applicationId`
   (`com.fallguard.mobile`) e a mesma assinatura do celular (ver `wear/README.md`).
6. Toque em **"Iniciar coleta"** (um toque) para pedir permissões e iniciar o foreground
   service. O token é entregue ao serviço por memória do processo (`SessionMemory`), nunca
   por extra de Intent, log, Toast, arquivo ou `SharedPreferences`.

Alternativas mantidas: o campo **"Colar link do QR"** + botão **"Usar link"** (mesma
validação) e a digitação manual de Base URL, token, `session_id`, `subject_ref`, `device_id`
e `body_position`.

### Digitação manual

1. Obtenha uma sessão de demonstração no backend (`POST /v1/demo/sessions`) e copie o token de
   sessão, `session_id` e `subject_ref`.
2. Abra o app, informe Base URL HTTPS, token (fica só em memória), `session_id`,
   `subject_ref`, `device_id` e `body_position` (`POCKET` padrão, ou `HAND`/`UNKNOWN`).
3. Toque em "Iniciar coleta": o app pede `ACTIVITY_RECOGNITION` (Android 10+) e
   `POST_NOTIFICATIONS` (Android 13+) e inicia o foreground service com notificação persistente.

## Permissões

| Permissão | Motivo |
|---|---|
| `INTERNET` | envio HTTPS do envelope v2 e heartbeat |
| `FOREGROUND_SERVICE` + `FOREGROUND_SERVICE_HEALTH` | coleta contínua em foreground service (tipo `health`, Android 14+) |
| `ACTIVITY_RECOGNITION` | solicitada em runtime (Android 10+), exigida para o serviço de saúde/atividade |
| `POST_NOTIFICATIONS` | notificação persistente do foreground service (Android 13+), solicitada em runtime |

`BODY_SENSORS` **não** é declarada: acelerômetro, giroscópio e barômetro não a exigem (ela só
seria necessária para frequência cardíaca). `CAMERA` **não** é declarada: a leitura do QR usa
o Google Code Scanner do Google Play Services (o manifesto mesclado também não contém
`CAMERA`; a biblioteca adiciona apenas `ACCESS_NETWORK_STATE`). `usesCleartextTraffic="false"`.

## Segurança e privacidade

- **Somente HTTPS**: `HttpSender` recusa URL que não comece com `https://` e não segue
  redirecionamentos; o manifesto bloqueia cleartext.
- **Nenhuma chave no app**: o token de sessão vem do QR (ou é digitado) em runtime, fica
  apenas em memória do processo (campo mascarado → `SessionMemory` → campo do serviço) e
  nunca vai para log, Toast, arquivo, `SharedPreferences` ou extra de Intent. O backend emite
  o token (`Authorization: Bearer <token>`); não há API key/segredo embutido.
- **QR validado antes de usar**: somente HTTPS, rota `/capture.html` ou `/spike.html`, sem
  query/userinfo, e payload base64url com os mesmos regex/lista de `web/src/ui/pairing.ts`.
  QR inválido não preenche nenhum campo.
- **Envio ao relógio (rc33)**: `PairMessage.build` valida base HTTPS, sessão, token e
  `body_position = WRIST` antes de enviar pelo `MessageClient` no path `/fallguard/pair`; o
  payload só existe em memória e não é logado. O app Wear OS usa o mesmo `applicationId`
  (`com.fallguard.mobile`) e a mesma assinatura de debug (SHA-256
  `73a39222eedf2039277cf3aa5130366d4ab8cccd6f9a823d17b969b61b5f4b16`), exigência do Data
  Layer.

- Sem localização, sem dados pessoais, sem mídia bruta; features são escalares curtos
  (máx. 32).
- Outbox persistida apenas no diretório privado do app (`filesDir/outbox.txt`).

## Identidade visual (rc32)

- Nome do app: **FallGuard** (`strings.xml`, label do launcher).
- Ícone do launcher: ícone adaptativo Android com o logo FallGuard (escudo com linha de
  pulso) convertido em vector drawable a partir de `web/public/logo-light.svg`
  (`ic_launcher_foreground`), fundo `#052B2E` (verde-escuro da plataforma) e ícone
  monocromático `ic_launcher_monochrome` para Android 13+. Sem PNG externo nem imagem de
  terceiros.
- Tela principal: cabeçalho verde-escuro com o logo + "FallGuard" em verde-menta e o aviso
  fixo **"Protótipo experimental · não aciona emergência"**; corpo em `#F2F6F7`; botão
  principal **"Ler QR do painel"** em verde-menta `#8FF7EC` com texto `#052B2E`.

## Comportamento da fila e do envio

- Chave de idempotência: `session_id|event_id` (contrato `x-idempotency-key`).
- `ack` só ocorre após resposta HTTP 2xx; falha/erro chama `nack` e aplica backoff exponencial
  (1 s, 2 s, 4 s … teto 60 s).
- Fila persistida a cada mutação e restaurada ao reiniciar o serviço (sobrevive a queda de
  rede/processo). Limite de 1.000 pendências: ao encher, a mais antiga é descartada e
  contabilizada em `droppedCount`; cache de 512 chaves confirmadas evita reenfileirar.
- Heartbeat a cada 2 s (cadência do backend: heartbeat 2 s / stale 6 s / unavailable 12 s) no
  formato `contracts/v1.2/heartbeat.v2.json` (sessão, dispositivo, posição, sensores,
  `clock_state`, qualidade) — alimenta a cobertura adaptativa.
- `clock_state` começa `UNSYNCED`/`NONE`; passa a `SYNCED`/`NETWORK` com `offset_ms` quando o
  cabeçalho HTTP `Date` do servidor está dentro de ±2 s, expirando em 15 min.

## Integração com o gateway v1.2

Caminhos em `AppConfig.kt`, alinhados ao gateway v1.2 (`backend/app/gateway_v2.py`, atrás de
`FG_V12_AGENTS=1`):

- Evidência: `POST /v1/v2/evidence` (`EVIDENCE_PATH`) com o envelope v2 congelado em
  `contracts/v1.2/evidence-envelope.v2.json`.
- Heartbeat: `POST /v1/v2/coverage/heartbeat` (`HEARTBEAT_PATH`) com o payload congelado em
  `contracts/v1.2/heartbeat.v2.json`: `schema_version: "2.0"`, `session_id`, `device_id`,
  `device_kind: "PHONE_ANDROID"`, `body_position`, `sensors[]` (`sensor`, `available`,
  `sampling_effective_hz`, sem `note`), `clock_state`, `sent_at`, `sequence`, `active` e
  `quality {state, reasons}` (VALID ⇒ reasons vazio; DEGRADED/INVALID ⇒ reasons não vazio).
- A rota v2 exige `Authorization: Bearer <token>` de sessão com papel `SUBJECT` (o token é o
  mesmo digitado no app). Com a flag `FG_V12_AGENTS=0` as rotas respondem 404.
- Ainda **não validado em aparelho**: envio real ao gateway v1.2 é HV-11.

## Limitações conhecidas

- **Compilado (debug) e testes JVM passando** em 20/12/2026 (rc32), mas **não testado em
  aparelho** nem emulador (HV-11 pendente). A leitura do QR pelo Google Code Scanner, o
  preenchimento automático dos campos, o ícone adaptativo e a tela do app só serão vistos em
  aparelho/emulador real; não havia emulador nem dispositivo conectado para gerar print.
- Android limita coleta em segundo plano: o serviço depende de foreground service ativo e de
  permissões concedidas pelo usuário; OEMs podem encerrar o serviço (bateria/otimizações).
- Barômetro é opcional e declarado `available: false` quando ausente; escadas não são
  detectadas no app (eventos derivados são do backend/mobilidade).
- `ImpactHeuristic` é heurística de engenharia local (pico ≥ 3 g com queda livre ≤ 0,5 g) para
  rotular evidência candidata; **não** decide incidente e não tem alegação clínica.
- O `event_id` usa um `boot_id` aleatório por início de serviço e sequência; reinícios geram
  novos ids.
- Sem `clock_state` `SYNCED` confiável fora da observação do cabeçalho `Date`; sem NTP próprio.

## Pendência de validação humana

- **HV-11 — celular físico (Galaxy)**: instalar APK de debug, parear lendo o QR de `/care` →
  Sensores → conectar celular (Google Code Scanner; conferir preenchimento automático e
  `device_id` `android-app-<4 hex>`, além do aviso de QR inválido), conferir ícone/nome/tela
  do app, conceder permissões, coletar com o app em bolso/mão, confirmar entrega do envelope
  v2 e heartbeat ao gateway v1.2, idempotência em reenvio após queda de rede e persistência
  da fila após reinício. Somente depois disso considerar `-PfgLiveCapture=true` e rotular
  captura como `LIVE`.
