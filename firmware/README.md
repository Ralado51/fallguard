# Firmware experimental — ESP32-C3 + MPU-6050 (v1.2, envelope v2 + heartbeat v2)

> **EXPERIMENTAL · COMPILADO (PlatformIO) · NÃO TESTADO EM HARDWARE · NÃO TESTADO ATÉ HV-09.**
> Os dois ambientes compilam com PlatformIO Core 6.2.0 (ver "Compilação e gravação" abaixo),
> mas não há placa física validada: nada foi gravado, executado nem medido em hardware.
> Nenhuma captura LIVE ou resultado de bancada foi produzido. Ver `docs/LIMITATIONS.md` e
> `docs/HUMAN_VALIDATION_BACKLOG.md` (HV-09).

## Pinos e ligação (ESP32-C3 DevKitM-1)

| Sinal | ESP32-C3 | Observação |
|---|---|---|
| MPU-6050 VCC | **3V3** | nunca 5 V no sensor |
| MPU-6050 GND | GND | GND comum com a placa |
| MPU-6050 SDA | **GPIO4** | barramento I2C |
| MPU-6050 SCL | **GPIO5** | barramento I2C |
| MPU-6050 AD0 | GND | endereço I2C **0x68** |
| Botão "pedir ajuda" | **GPIO6** → GND | `INPUT_PULLUP` (pressionar = LOW) |
| Botão "estou bem" | **GPIO7** → GND | `INPUT_PULLUP` (pressionar = LOW) |
| Buzzer passivo | **GPIO10** | via transistor/resistor conforme o módulo |

**Não use GPIO8 nem GPIO9** (strapping/USB da placa ESP32-C3; podem impedir o boot ou
conflitar com a USB serial). O firmware tem `static_assert` proibindo esses pinos.
Alimente a placa pela USB (5 V da USB → regulador 3V3 da placa); o MPU-6050 usa 3V3.
Módulos GY-521 normalmente já têm pull-ups I2C; confira antes de adicionar outros.
Confira o pinout da sua placa antes de energizar.

## Configuração (segredos fora do Git)

1. Copie `firmware/include/secrets.h.example` para `firmware/include/secrets.h`
   (ignorado pelo `.gitignore`; nunca commite `secrets.h`).
2. Preencha Wi-Fi, `FG_API_BASE` (**obrigatoriamente `https://...`**, sem barra final),
   `FG_ROOT_CA_PEM` (PEM da CA raiz, ex.: ISRG Root X1), credenciais efêmeras da sessão de
   teste (`FG_SESSION_ID`, `FG_SUBJECT_REF`, `FG_SESSION_TOKEN` — papel SUBJECT, criadas por
   `POST /v1/demo/sessions`), `FG_DEVICE_ID`, `FG_SOURCE_ID` e `FG_BODY_POSITION`
   (padrão `TRUNK`; montagem declarada — `TRUNK`/`CHEST`/`WAIST`).
3. Sem `secrets.h`, o build usa o modelo com valores vazios e o envio HTTPS fica bloqueado.

## Compilação e gravação (PlatformIO)

Requer PlatformIO Core instalado (`pip install platformio` ou extensão PlatformIO IDE):

```bash
cd firmware
pio run -e esp32c3                      # compila o firmware de captura real (LIVE)
pio run -e esp32c3 -t upload            # grava na placa (porta serial)
pio device monitor -b 115200            # log serial

# Build de bancada SEM sensor: janela sintética determinística, rotulada SYNTHETIC
pio run -e esp32c3_bench_synthetic
pio run -e esp32c3_bench_synthetic -t upload
```

### Sonda I2C isolada (primeiro teste em hardware, sem rede/segredos)

Ambiente separado `esp32c3_i2c_probe` (`firmware/probe/main.cpp`, via `build_src_filter`;
os ambientes acima e `src/main.cpp` não mudam). Faz scan I2C 0x01..0x7F, lê `WHO_AM_I`
(reg 0x75) e imprime CSV cru + convertido a ~10 Hz na serial (115200), rotulado `LIVE`.
Usa as mesmas constantes de pino de `include/fg_config.h` (SDA=GPIO4, SCL=GPIO5).

```bash
pio run -e esp32c3_i2c_probe
```

Modo de diagnóstico isolado `esp32c3_i2c_diag` (`firmware/probe/diag.cpp`): mapa de nível
dos GPIOs expostos (INPUT sem pull-up e INPUT_PULLDOWN) e varredura de todos os pares
(SDA,SCL) em 0x68/0x69; executado em hardware em 17/12/2026 (log local
`~/fallguard-artifacts/i2c-probe/serial-diag-2026-12-17.log`): pull-up externo em GPIO2,4,5;
`sda=4 scl=5 addr=0x68 RESPONDEU who_am_i=0x70`.

Passo a passo de gravação pelo Windows (esptool), modo BOOT+RST, usbipd-win e critérios de
passa/falha em `docs/I2C_PROBE_GUIDE.md`. Binários fora do Git em
`~/fallguard-artifacts/i2c-probe/` (imagem única `fallguard-i2c-probe-esp32c3-merged.bin`
para gravar em 0x0). **Compilado (SUCCESS, RAM 4,7%, Flash 23,9%); gravado e executado em
hardware pelo agente (17/12/2026, pendente de aceite do PO): após capturas iniciais sem
resposta, a captura 3 achou o sensor em 0x68 com `WHO_AM_I=0x70` (módulo vendido como
MPU-6050; ID corresponde ao MPU-6500 em RM-MPU-6500A-00, chip não confirmado) e gerou CSV
a 10,0 Hz — ver `docs/I2C_PROBE_GUIDE.md` §5 e `docs/HUMAN_VALIDATION_BACKLOG.md` (HV-09).** O env da sonda usa
`ARDUINO_USB_CDC_ON_BOOT=1`/`ARDUINO_USB_MODE=1` para o USB-C nativo da Super Mini; os
ambientes principais não foram alterados (achado registrado em `docs/LIMITATIONS.md`).

### Resultado da compilação (17/12/2026, ambiente WSL2 — fora do repositório)

Ferramentas fora do Git (`PLATFORMIO_CORE_DIR` em `~/.local/fg-toolchain/platformio-core`;
`firmware/.pio/` é ignorado pelo `.gitignore`):

- PlatformIO Core 6.2.0; platform `espressif32 @ 9.0.0`;
  `framework-arduinoespressif32 @ 4.40000.0`; `framework-arduinoespressif32-esp32c3-libs @ 4.0.0`;
  `toolchain-riscv32-esp @ 15.2.0+20251204`; `toolchain-xtensa-esp-elf @ 15.2.0+20251204`;
  `tool-esptool @ 2.50400.0` (esptool v5.4.0).
- `pio run -e esp32c3`: **SUCCESS**, exit code 0, 92,17 s (após cache do toolchain).
  RAM 13,1% (42.932 / 327.680 bytes); Flash 91,4% (1.198.483 / 1.310.720 bytes;
  sobram 112.237 bytes); `firmware.bin` 1.227.408 bytes.
- `pio run -e esp32c3_bench_synthetic`: **SUCCESS**, exit code 0, 1.278,20 s (incluiu o
  download inicial do platform/toolchain/framework).
  RAM 12,9% (42.220 / 327.680 bytes); Flash 90,0% (1.179.727 / 1.310.720 bytes;
  sobram 130.993 bytes); `firmware.bin` 1.207.552 bytes.
- Sem avisos/erros de compilação no código do projeto; **não gravado nem executado** em placa
  (HV-09 pendente). Os binários ficam apenas em `firmware/.pio/` (ignorado, não versionado).
- Atenção: Flash em ~90–91% deixa pouca margem para crescimento (sobram ~112 kB no
  `esp32c3`); qualquer recurso novo pode exigir revisão de partição/tamanho.
- Mudanças de 17/12/2026: `ARDUINO_USB_MODE=1` + `ARDUINO_USB_CDC_ON_BOOT=1` nos dois
  ambientes (log serial no USB-C nativo da Super Mini; +2.736 bytes no `esp32c3`) e leitura
  do `WHO_AM_I` (0x75) só para log (`[fg] mpu_who_am_i=0x..`), sem rejeitar 0x70 e sem
  mudar o payload v2. Token/sessão e teste em bancada: `docs/FIRMWARE_GATEWAY_V2.md`.

## O que o firmware envia

- **Envelope v2** (`schema_version: "2.0"`, `contracts/v1.2/evidence-envelope.v2.json`) em
  `POST /v1/v2/evidence`:
  - `device_kind: "ESP32_C3_MPU6050"`, `body_position` = `FG_BODY_POSITION` (padrão `"TRUNK"`),
    `source: "IMU"`, `device_id` = `FG_DEVICE_ID`, `source_id` = `FG_SOURCE_ID`.
  - `capabilities`: `ACCEL` e `GYRO` (MPU-6050; sem barômetro), com `sampling_effective_hz`.
  - `sampling_effective_hz`: taxa efetiva medida na janela (ou `null` se inválida).
  - `quality`: `VALID`/`DEGRADED`/`INVALID` + `reasons` (ex.: `mpu6050_not_detected`,
    `sampling_rate_out_of_range`, `synthetic_fixture_mode`).
  - `clock_state` (`SYNCED`/`UNSYNCED`) e `clock_sync` (`state`, `source: NTP|NONE`,
    `offset_ms`, `synced_at`) a partir do NTP.
  - `kind: "POSSIBLE_IMPACT"` com as features do detector v1 preservadas:
    `boot_id`, `clock_state`, `window_s`, `sample_rate_hz`, `accel_unit` (`"g"`),
    `peak_accel_g`, `free_fall_s`, `post_impact_still_s`, `orientation_change_deg`.
  - `detector_version: "imu-rules-v1"`; `rule_version`/`refs` só são emitidos para eventos
    derivados (`STAIR_CANDIDATE`, `STUMBLE_CANDIDATE`, `GAIT_WINDOW_SUMMARY`,
    `ACTIVITY_SEGMENT`) — o builder `fg_envelope.h` exige `refs` não vazio e `rule_version`,
    mas o firmware atual não gera eventos derivados.
  - `provenance`: `mode: "LIVE"` **somente** com captura real do MPU-6050 no build normal;
    `mode: "SYNTHETIC"` no build `esp32c3_bench_synthetic` (janela sintética, sem sensor).
    `hardware_verified` permanece `false` até aprovação do PO após HV-09.
- **Heartbeat v2** a cada 2 s em `POST /v1/v2/coverage/heartbeat` (contrato
  `contracts/v1.2/heartbeat.v2.json`, `schema_version "2.0"`): `session_id` (`FG_SESSION_ID`),
  `device_id`, `device_kind: "ESP32_C3_MPU6050"`, `body_position`, `sensors` (ACCEL e GYRO,
  `available` e `sampling_effective_hz` — sem o campo `note`, proibido pelo contrato),
  `clock_state`, `sent_at` (NTP), `sequence`, `active: true`, `quality {state, reasons}`.
  Regra do gateway v2: `VALID` exige `reasons: []`; não `VALID` exige `reasons` não vazio
  (build de bancada envia `DEGRADED` + `["synthetic_fixture_mode"]`; sem MPU-6050 envia
  `INVALID` + `["mpu6050_not_detected"]`). O servidor carimba `received_at`.
- As rotas `/v1/v2/*` exigem o gateway v1.2 habilitado no servidor (`FG_V12_AGENTS=1`);
  com a flag desligada respondem 404 (comportamento documentado em `docs/LIMITATIONS.md`).
- **TLS**: `WiFiClientSecure` com `setCACert(FG_ROOT_CA_PEM)`. **Não há `setInsecure()`**;
  `FG_API_BASE` sem `https://` ou sem CA raiz bloqueia o envio.
- **Botões/buzzer**: "pedir ajuda" → `POST /v1/incidents/manual` (bip 880 Hz);
  "estou bem" → `POST /v1/incidents/{incident_id}/check-in` do último incidente conhecido
  (bip 440 Hz); impacto candidato → bip 660 Hz.

## Fixtures sintéticas e validação

- `firmware/fixtures/envelope-v2.example.json`: fixture **SYNTHETIC** (`hardware_verified:
  false`) no formato do envelope v2 para `ESP32_C3_MPU6050`/`TRUNK`.
- `firmware/fixtures/heartbeat-v2.example.json`: fixture do heartbeat v2 do build de bancada
  (`quality.state = DEGRADED`, `reasons = ["synthetic_fixture_mode"]`), sem `note` em `sensors`.
- `python3 firmware/scripts/validate_fixtures.py` valida as duas contra
  `contracts/v1.2/evidence-envelope.v2.json` e `contracts/v1.2/heartbeat.v2.json` com
  `jsonschema` Draft 2020-12 (17/12/2026: ambas OK; ref de `capabilities.v2.json` resolvida).
  Nenhuma delas é captura de hardware.

## Roteiro de bancada para o PO (HV-09) — tudo NÃO TESTADO até ser executado

> **Não provoque quedas humanas.** Movimentos suaves/mecânicos na bancada, com a placa na mão
> ou apoiada; o objetivo é exercitar o firmware, não validar detecção clínica.

Pré-requisitos: placa ESP32-C3 + MPU-6050 física, cabo USB, sessão de teste real criada
(`POST /v1/demo/sessions`), `secrets.h` preenchido, backend v1.2 acessível por HTTPS com
certificado válido (envelope v2 requer o gateway v1.2 habilitado no servidor, flag
`FG_V12_AGENTS`; com a flag desligada o servidor v1.1 pode recusar `schema_version "2.0"`).

1. **Ligação e energia**: conferir com multímetro 3V3 no MPU-6050, GND comum, SDA=GPIO4,
   SCL=GPIO5, AD0=GND; confirmar que GPIO8/9 não têm nada ligado; botões em GPIO6/GPIO7 para
   GND; buzzer em GPIO10.
2. **Compilar/gravar**: `pio run -e esp32c3` e `-t upload`; abrir monitor 115200. Registrar
   o commit e `FG_FIRMWARE_VERSION`. A compilação já passou (ver acima); gravar/exercitar
   na placa continua pendente e deve ser registrado com o log serial.
3. **Sensor**: no log serial, esperar `MPU-6050 ok em 0x68 (SDA=GPIO4, SCL=GPIO5)`. Se
   aparecer "não respondeu", verificar I2C/energia/AD0 e registrar a falha.
4. **NTP/TLS**: esperar `clock_state=SYNCED` no log. Se ficar `UNSYNCED`, verificar Wi-Fi e
   saída NTP (UDP 123). Verificar que um POST HTTPS retorna 200/201; testar também (opcional)
   que CA errada/vazia bloqueia o envio — não deve haver envio sem validação de certificado.
5. **Heartbeat v2**: observar no log/backend `POST /v1/v2/coverage/heartbeat` a cada ~2 s com
   HTTP 200 (`{"accepted": true, ...}`; o gateway v1.2 precisa de `FG_V12_AGENTS=1` no
   servidor). Capturar `GET /v1/v2/coverage` da sessão e anotar o estado de cobertura
   ACCEL/GYRO em `TRUNK`. Em build de bancada o heartbeat deve chegar com
   `quality.state = DEGRADED` e `reasons = ["synthetic_fixture_mode"]`.
6. **Botões e buzzer**: pressionar "pedir ajuda" (GPIO6): deve bipar e criar incidente
   (`POST /v1/incidents/manual` 201). Depois pressionar "estou bem" (GPIO7): deve enviar
   check-in `ok` para o incidente conhecido (200) e bipar. Registrar respostas e IDs.
7. **Evidência (captura real)**: mover/impactar suavemente o módulo na bancada até passar do
   limiar de engenharia (2,5 g); confirmar no log `evidence v2 HTTP 201/200 input_mode=LIVE
   provenance=LIVE` e capturar o incidente/timeline no backend. Se nada cruzar o limiar,
   registrar isso — não inventar evento.
8. **Build sintético (opcional, sem sensor)**: gravar `esp32c3_bench_synthetic`; confirmar
   log `input_mode=SYNTHETIC provenance=SYNTHETIC` e eventos rotulados SYNTHETIC. **Nunca**
   apresentar esses eventos como captura real.
9. **Capturas**: salvar log serial, respostas de `/v1/coverage`, `/v1/incidents` e timeline
   **fora do Git** (sem vídeos/fotos pessoais, sem `secrets.h`, sem tokens).

### Checklist HV-09 (marcar apenas após evidência real)

- [x] Compilou com PlatformIO (`pio run -e esp32c3` e `esp32c3_bench_synthetic`) —
      17/12/2026, PlatformIO Core 6.2.0 / espressif32 9.0.0 (ver saída acima; binário ainda
      não gravado).
- [ ] Gravou e conectou ao Wi-Fi.
- [ ] MPU-6050 respondeu em 0x68 com SDA=GPIO4/SCL=GPIO5 (sem GPIO8/9).
- [ ] NTP sincronizou (`clock_state=SYNCED`, `clock_sync.source=NTP`).
- [ ] HTTPS com validação de certificado funcionou (CA raiz correta; sem `setInsecure`).
- [ ] Heartbeat v2 a cada ~2 s observado em `/v1/v2/coverage/heartbeat` e em `/v1/v2/coverage`
      (contrato `contracts/v1.2/heartbeat.v2.json`; `quality` coerente com o modo).
- [ ] Envelope v2 aceito pelo gateway (`schema_version "2.0"`, `device_kind`
      `ESP32_C3_MPU6050`, `body_position "TRUNK"`, capabilities ACCEL/GYRO, `provenance`
      LIVE só em captura real).
- [ ] Features do detector v1 presentes e coerentes (`boot_id`, `clock_state`, `window_s`,
      `sample_rate_hz`, `accel_unit`, `peak_accel_g`, `free_fall_s`, `post_impact_still_s`,
      `orientation_change_deg`).
- [ ] Botão "pedir ajuda" criou incidente manual e bipou.
- [ ] Botão "estou bem" enviou check-in e bipou.
- [ ] Build sintético rotulou `SYNTHETIC` (se usado) e não foi confundido com LIVE.
- [ ] Nenhum segredo, token, vídeo ou dado pessoal foi versionado.
- [ ] PO revisou as evidências e registrou o resultado de HV-09 no backlog.

## Limitações conhecidas

- **Compilado, mas NÃO gravado e NÃO testado em hardware**; tudo neste diretório está
  **NÃO TESTADO até HV-09**. Nenhuma execução real foi observada.
- Limiares de impacto/queda livre são heurísticos de engenharia, não clínicos nem calibrados;
  não há validação de detecção de queda nem alegação de eficácia.
- `hardware_verified` é sempre `false` no firmware; só deve virar `true` após HV-09 aceito.
- Sem fila/retry persistente (se a rede cai, eventos candidatos daquele ciclo podem ser
  perdidos), sem TLS pinning além da CA raiz, sem OTA, sem eventos derivados de mobilidade.
- `body_position` é fixo pela montagem declarada (`FG_BODY_POSITION`, padrão `TRUNK`); não há
  detecção automática de posição.
- Heartbeat migrado para o contrato v2 (`POST /v1/v2/coverage/heartbeat`); com o gateway v1.2
  desligado (`FG_V12_AGENTS=0`) a rota responde 404 e o firmware não tem fallback para o
  heartbeat v1.
- Flash em ~90% nos dois ambientes (91,2% no `esp32c3`); pouca margem para crescimento.
- O envio HTTPS foi compilado mas não exercitado contra um servidor real; o comportamento de
  `tone()` na placa (core Arduino-ESP32 4.40000.0) não foi observado em hardware.
