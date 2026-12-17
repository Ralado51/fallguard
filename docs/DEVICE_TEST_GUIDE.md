# Roteiro curto de teste em aparelho (v1.2)

Passo a passo para o PO testar, com aparelho físico, os quatro clientes da v1.2 e registrar
a evidência de cada item do backlog (`docs/HUMAN_VALIDATION_BACKLOG.md`). Nada aqui foi
executado em hardware real ainda: estes testes são a validação humana pendente.

Regras que valem para todo o roteiro:

- **Não provoque quedas humanas.** Use movimentos seguros (sentar, deitar em colchonete,
  caminhar, subir/descer escada com apoio).
- Modo TESTE, protótipo experimental. **Não é dispositivo médico.** Sem alegação de
  prevenção, diagnóstico, eficácia ou superioridade.
- Toda entrada é rotulada `LIVE`, `REPLAY` ou `SYNTHETIC`. Captura em aparelho real só deve
  ser rotulada `LIVE` quando o próprio app/plataforma declarar isso.
- Evidências (prints, vídeos, logs, `event_id`, `incident_id`) ficam **fora do Git**.
- Se algum passo falhar, registre o erro exato, aparelho/versão Android, commit e horário.

## 0. Preparação comum

1. Suba o backend v1.2 com as flags ligadas (deploy de produção não é necessário para este
   teste; use um ambiente de teste com HTTPS válido acessível pelo aparelho):

   ```bash
   FG_V12_AGENTS=1 FG_V12_MOBILITY=1 FG_LLM_ENABLED=0 FG_V12_GEO=0 ...
   ```

   Para a captura web no celular o HTTPS é obrigatório (sensores de movimento só são
   expostos em contexto seguro). Para os apps nativos use a URL HTTPS do mesmo ambiente.
2. Crie uma sessão de demonstração e guarde `session_id`, `subject_ref`, `token` (papel
   SUBJECT) e `caregiver_token` (papel CUIDADOR):

   ```bash
   curl -sS -X POST "https://SEU-HOST/v1/demo/sessions"
   ```

   O token nunca deve ser colado em prints, commits ou arquivos do repositório.
3. Abra o painel do cuidador (`/care`) em outro aparelho/navegador com o
   `caregiver_token`; com `VITE_V12_UX=1` no build do web aparecem o cartão de cobertura v2
   por dispositivo/sensor/posição e a lista de eventos v1.2.
4. Confirme que o gateway v2 está ligado (sem token deve responder 404 antes de 401; com a
   flag ligada e sem token, 401):

   ```bash
   curl -sS -o /dev/null -w '%{http_code}\n' "https://SEU-HOST/v1/v2/coverage"
   ```

## A) Captura web LIVE no Galaxy — HV-15 (novo; derivado de HV-11)

Cliente: `https://SEU-HOST/capture.html` (sem instalar app).

Passos:
1. No Galaxy, abra `https://SEU-HOST/capture.html` no Chrome.
2. Preencha `session_id`, `subject_ref`, token SUBJECT, `device_id` (ex.: `galaxy-po`),
   `body_position` (ex.: `POCKET`) e deixe o gateway vazio (mesma origem). Toque em
   **Usar sessão do /demo** se preferir carregar a sessão pela própria página.
3. Toque em **Iniciar captura LIVE (sensores)**. Se o Chrome pedir permissão de sensores de
   movimento, permita. Em alguns aparelhos o `DeviceMotion` é a única fonte disponível
   (`ACCEL`); o Generic Sensor pode exigir flags do Chrome — registre o que apareceu.
4. Mantenha a página aberta em primeiro plano por ~60 s, com movimentos suaves do aparelho.
5. Verifique na página: badge de modo **LIVE**, taxa efetiva em Hz (> 0), contadores de fila
   (pendentes/entregues/falhas) e o estado de cobertura.
6. Olhe o `/care` no outro aparelho: o dispositivo `galaxy-po` deve aparecer com `ACCEL`
   `DISPONÍVEL` (ou estado coerente com a taxa) e eventos v2 com `LIVE`.
7. Toque em **Parar**. Recarregue a página e confirme que nada é enviado depois de parar.
8. Repita rapidamente com **Iniciar simulação SYNTHETIC** (sem sensores): os eventos devem
   aparecer rotulados **SYNTHETIC** e nunca LIVE.

Critérios:
- **Passa:** badge LIVE com sensor real, taxa efetiva > 0 reportada, envelope v2 aceito
  (201/200 sem 422), cobertura do dispositivo visível no `/care`, fila drena após queda
  breve de rede sem duplicar `event_id`, simulação rotulada SYNTHETIC.
- **Falha:** nenhum sensor lido em HTTPS, erro 422/404/401 persistente, eventos LIVE com
  taxa zero ou inventada, duplicatas após retry, ou qualquer envio após Parar.
- **Limitação conhecida:** só funciona com a página em primeiro plano; sem garantia de
  segundo plano. Fila em `localStorage` do navegador.

Evidência: print da página com badge/Hz, print do `/care`, `event_id`, aparelho/modelo,
versão do Chrome, commit.

## B) APK Android no celular — HV-11

Artefato local (fora do Git): `~/fallguard-artifacts/fallguard-android-debug.apk` (build debug padrão; 28 testes JUnit passando; checksums em `~/fallguard-artifacts/SHA256SUMS.txt`).
Por segurança, o APK padrão é **conservador**: mesmo em aparelho real ele rotula a captura
como `SYNTHETIC` (`provenance.hardware_verified=false`). Para testar o rótulo LIVE é preciso
recompilar com `-PfgLiveCapture=true` (o APK LIVE também fica fora do Git):

```bash
export JAVA_HOME="$HOME/.local/fg-toolchain/jdk"
export ANDROID_HOME="$HOME/.local/fg-toolchain/sdk"
export ANDROID_SDK_ROOT="$HOME/.local/fg-toolchain/sdk"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$HOME/.local/fg-toolchain/gradle/gradle-8.9/bin:$PATH"
gradle -p android assembleDebug -PfgBaseUrl=https://SEU-HOST -PfgLiveCapture=true --no-daemon
# cópia local fora do Git: ~/fallguard-artifacts/fallguard-android-debug-live.apk
```

Passos:
1. `adb install -r ~/fallguard-artifacts/fallguard-android-debug.apk` (ou o APK LIVE).
2. Abra o app; informe URL base HTTPS, token SUBJECT, `session_id`, `subject_ref`,
   `device_id` (ex.: `galaxy-po`) e `body_position` (`POCKET` padrão).
3. Toque em iniciar coleta; conceda `ACTIVITY_RECOGNITION` (Android 10+) e
   `POST_NOTIFICATIONS` (Android 13+). Deve aparecer a notificação persistente do serviço.
4. Mantenha a tela ligada ~60 s com movimentos suaves; observe o `/care` (cobertura e eventos
   v2 com heartbeat a cada 2 s).
5. Ative o modo avião por ~10 s e desative: a fila local deve reenviar sem duplicar
   `event_id` (idempotência).
6. Pare a coleta e confirme que não há novos envios.
7. Repita o mesmo fluxo com o APK LIVE (`-PfgLiveCapture=true`): o modo deve ser `LIVE` com
   `provenance.hardware_verified` só depois de você aceitar o HV-11.

Critérios:
- **Passa:** instala e abre no Galaxy; serviço em primeiro plano com notificação; sensores
  lidos (ACCEL; GYRO/BARO se o aparelho tiver, ausentes declarados `available:false`); taxa
  efetiva > 0; heartbeat v2 aceito a cada ~2 s; cobertura visível no `/care`; fila reenvia
  após modo avião sem duplicatas; parada efetiva; modo LIVE só com o build LIVE.
- **Falha:** crash, permissão negada sem explicação, 422/404/401 persistente, envio sem
  consentimento, captura marcada LIVE no APK conservador, duplicatas, serviço que não para.
- **Limitação conhecida:** OEMs podem encerrar o serviço; sem garantia de coleta 24/7.

Evidência: prints do app e do `/care`, `event_id`, `incident_id` se houver, log `adb
logcat` salvo fora do Git, modelo/versão Android, commit.

## C) Wear OS no Galaxy Watch — HV-07

Artefato local (fora do Git): `~/fallguard-artifacts/fallguard-wear-debug.apk` (31 testes JUnit passando; checksums em `~/fallguard-artifacts/SHA256SUMS.txt`). O app fica **desligado
por padrão** (`BuildConfig.WEAR_ENABLED=false`): para o teste de bancada é preciso recompilar
com `WEAR_ENABLED=true` localmente (não commite a mudança) — siga `wear/README.md`.

Passos:
1. `adb install -r ~/fallguard-artifacts/fallguard-wear-debug.apk` (ou o build com `WEAR_ENABLED=true`).
2. Abra o app no relógio; configure URL HTTPS, token SUBJECT, `session_id`, `subject_ref` e
   `device_id` (ex.: `watch-po`). Posição é fixa `WRIST`; tipo `WEAR_OS`.
3. Inicie a coleta; conceda as permissões pedidas. Mantenha o app em primeiro plano ~60 s
   com movimentos suaves do braço (não provoque quedas).
4. Verifique no `/care`: dispositivo `watch-po` (`WEAR_OS`, `WRIST`) com `ACCEL` disponível,
   `GYRO` conforme o relógio, heartbeat v2 a cada ~2 s e eventos v2.
5. Se usar o transporte via celular (`VIA_PHONE`), registre que o receptor no celular ainda
   não está implementado — use `HTTPS_DIRECT`.
6. Evento nativo de queda do Health Services: só aparece se habilitado e validado; o rótulo
   obrigatório é **"algoritmo do relógio, não do FallGuard"**. Sem Samsung Health Sensor SDK.

Critérios:
- **Passa:** instala e executa no relógio; SensorManager entrega ACCEL (e GYRO se existir);
  taxa efetiva medida e reportada; heartbeat v2 e envelopes aceitos; cobertura visível;
  app respeita AOD/Doze sem fabricar eventos; nenhum evento é atribuído ao FallGuard se veio
  do Health Services.
- **Falha:** crash, serviço sem notificação, 422/404/401 persistente, evento Health Services
  sem o rótulo "algoritmo do relógio, não do FallGuard", alegação de coleta contínua 24/7.
- **Limitações conhecidas:** Wear OS suspende sensores em AOD/Doze; FGS `dataSync` tem
  limite diário em Android 15+; heartbeat de 2 s consome mais bateria (trade-off registrado).

Evidência: prints, log `adb logcat`, `event_id`, modelo/versão Wear OS, commit.

## D) ESP32-C3 + MPU-6050 em bancada — HV-09

> **Token/sessão do dispositivo, validade 24 h e critérios de bancada do firmware
> principal:** ver `docs/FIRMWARE_GATEWAY_V2.md` (seções 2–5). O firmware principal agora
> usa USB CDC nativo (log serial na Super Mini) e registra `mpu_who_am_i` no log (sem
> rejeitar 0x70 e sem alterar o payload v2).
>
> **Primeiro teste em hardware (sonda I2C, sem rede/Wi-Fi/segredos):** antes do firmware
> principal, use `docs/I2C_PROBE_GUIDE.md` — ambiente isolado `esp32c3_i2c_probe`
> (`firmware/probe/main.cpp`), scan I2C 0x01..0x7F, `WHO_AM_I` (0x75)
> e CSV cru/convertido a 10 Hz, com passo a passo de gravação pelo Windows (esptool),
> modo BOOT+RST e usbipd-win. A sonda também está pendente de execução humana (HV-09).

Status: **COMPILADO com PlatformIO (ambientes `esp32c3` Flash 91,4%/RAM 13,1% e
`esp32c3_bench_synthetic` Flash 90,0%/RAM 12,9%, exit 0; USB CDC nativo) e NÃO TESTADO EM
HARDWARE** — o firmware principal foi compilado, mas segue não gravado e não testado em
hardware; a sonda I2C já rodou em hardware (ver `docs/I2C_PROBE_GUIDE.md`). Instruções atuais em `firmware/README.md`. O firmware é experimental, envia
heartbeat v2 para `POST /v1/v2/coverage/heartbeat` e envelope v2 para
`POST /v1/v2/evidence`, usa TLS com validação de certificado (sem `setInsecure`) e
NTP/`clock_state`. Requer `FG_V12_AGENTS=1` no backend (com a flag desligada as rotas v2
respondem 404). O build de bancada envia heartbeat `DEGRADED` com motivo
`synthetic_fixture_mode`; placa sem MPU-6050 envia `INVALID`/`mpu6050_not_detected`.

Passos:
1. Monte a placa: MPU-6050 em 0x68, SDA GPIO4, SCL GPIO5; botões GPIO6/7; buzzer GPIO10.
   **Não use GPIO8/9** (restrições do ESP32-C3; o firmware tem `static_assert`).
2. Crie `firmware/include/secrets.h` a partir de `secrets.h.example` (fora do Git) com Wi-Fi,
   URL HTTPS, token SUBJECT, `session_id`, `subject_ref`, `device_id` (ex.: `esp32-po`).
3. Compile e grave (PlatformIO fora do repositório; ver `firmware/README.md`):
   `pio run -e esp32c3 -t upload`.
4. Abra o monitor serial 115200 e registre o log: conexão Wi-Fi, NTP/`clock_state`, TLS
   validado, envios 2xx, erros.
5. Sem sensor (bancada), use o ambiente `esp32c3_bench_synthetic` (rotula SYNTHETIC); com o
   MPU-6050 real, `esp32c3` rotula LIVE. Movimente a placa suavemente (sem queda).
6. Confira no `/care` o dispositivo `esp32-po` (`ESP32_C3_MPU6050`) com cobertura e eventos
   v2, e o heartbeat a cada 2 s.

Critérios:
- **Passa:** compila e grava; conecta com TLS válido; NTP sincroniza e `clock_state` é
  coerente; features do envelope v2 são coerentes com o contrato; heartbeat v2 aceito;
  botões e buzzer respondem; modo bench rotula SYNTHETIC e o real rotula LIVE.
- **Falha:** não compila (registre o erro exato), TLS sem validação, 422/404/401 persistente,
  features inventadas, captura real rotulada SYNTHETIC ou vice-versa.
- **Limitação conhecida:** nunca testado em hardware até este teste (HV-09); sem calibração
  de sensor; o firmware não decide incidentes.

Evidência: log serial, prints do `/care`, `event_id`, foto da montagem (fora do Git),
versão do firmware e commit.

## Registro do resultado

Para cada item, anote em `docs/HUMAN_VALIDATION_BACKLOG.md` (ou entregue ao engenheiro):
status (`executado (aguardando PO)`), aparelho/versão, resultado passa/falha por critério,
`event_id`/`incident_id`, commit testado e link/arquivo de evidência **fora do Git**.
