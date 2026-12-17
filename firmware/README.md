# Firmware experimental — ESP32-C3 + MPU-6050 (v1.2, envelope v2)

> **EXPERIMENTAL · NÃO COMPILADO · NÃO TESTADO EM HARDWARE · NÃO TESTADO ATÉ HV-09.**
> PlatformIO não foi executado neste ambiente e não há placa física validada. Nada aqui deve
> ser apresentado como funcionando. Nenhuma métrica, captura LIVE ou resultado de bancada foi
> produzido. Ver `docs/LIMITATIONS.md` e `docs/HUMAN_VALIDATION_BACKLOG.md` (HV-09).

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

> **NÃO COMPILADO** neste repositório/ambiente: os comandos acima não foram executados e
> nenhum binário foi gerado ou testado. O resultado do primeiro `pio run` é desconhecido
> até a bancada (HV-09).

## O que o firmware envia (contrato `contracts/v1.2/evidence-envelope.v2.json`)

- **Envelope v2** (`schema_version: "2.0"`) em `POST /v1/evidence`:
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
- **Heartbeat** a cada 2 s em `POST /v1/coverage/heartbeat` (formato v1 `schema_version "1.0"`,
  `modality: "IMU"`, `input_mode` LIVE/SYNTHETIC, `stream_id: imu-<boot_id>`, `quality`).
  O servidor carimba `received_at`; `sent_at` vem do relógio NTP.
- **TLS**: `WiFiClientSecure` com `setCACert(FG_ROOT_CA_PEM)`. **Não há `setInsecure()`**;
  `FG_API_BASE` sem `https://` ou sem CA raiz bloqueia o envio.
- **Botões/buzzer**: "pedir ajuda" → `POST /v1/incidents/manual` (bip 880 Hz);
  "estou bem" → `POST /v1/incidents/{incident_id}/check-in` do último incidente conhecido
  (bip 440 Hz); impacto candidato → bip 660 Hz.

## Fixture sintética

`firmware/fixtures/envelope-v2.example.json` é uma fixture **SYNTHETIC** (`hardware_verified:
false`) no formato do envelope v2 para `ESP32_C3_MPU6050`/`TRUNK`. Validada contra
`contracts/v1.2/evidence-envelope.v2.json` (JSON Schema 2020-12, ref de
`capabilities.v2.json` resolvida) com jsonschema; não é captura de hardware.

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
   o commit e `FG_FIRMWARE_VERSION`. Anotar se compilou ou o erro exato.
3. **Sensor**: no log serial, esperar `MPU-6050 ok em 0x68 (SDA=GPIO4, SCL=GPIO5)`. Se
   aparecer "não respondeu", verificar I2C/energia/AD0 e registrar a falha.
4. **NTP/TLS**: esperar `clock_state=SYNCED` no log. Se ficar `UNSYNCED`, verificar Wi-Fi e
   saída NTP (UDP 123). Verificar que um POST HTTPS retorna 200/201; testar também (opcional)
   que CA errada/vazia bloqueia o envio — não deve haver envio sem validação de certificado.
5. **Heartbeat**: observar no log/backend `POST /v1/coverage/heartbeat` a cada ~2 s com HTTP
   200; capturar `GET /v1/coverage` da sessão e anotar o estado de cobertura IMU.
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

- [ ] Compilou com PlatformIO (`pio run -e esp32c3`) — registrar versão/commit e saída.
- [ ] Gravou e conectou ao Wi-Fi.
- [ ] MPU-6050 respondeu em 0x68 com SDA=GPIO4/SCL=GPIO5 (sem GPIO8/9).
- [ ] NTP sincronizou (`clock_state=SYNCED`, `clock_sync.source=NTP`).
- [ ] HTTPS com validação de certificado funcionou (CA raiz correta; sem `setInsecure`).
- [ ] Heartbeat a cada ~2 s observado em `/v1/coverage/heartbeat` e em `/v1/coverage`.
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

- **Não compilado** (PlatformIO não executado neste ambiente) e **não testado em hardware**;
  tudo neste diretório está **NÃO TESTADO até HV-09**.
- Limiares de impacto/queda livre são heurísticos de engenharia, não clínicos nem calibrados;
  não há validação de detecção de queda nem alegação de eficácia.
- `hardware_verified` é sempre `false` no firmware; só deve virar `true` após HV-09 aceito.
- Sem fila/retry persistente (se a rede cai, eventos candidatos daquele ciclo podem ser
  perdidos), sem TLS pinning além da CA raiz, sem OTA, sem eventos derivados de mobilidade.
- `body_position` é fixo pela montagem declarada (`FG_BODY_POSITION`, padrão `TRUNK`); não há
  detecção automática de posição.
- Heartbeat mantém o formato v1 (`schema_version "1.0"`) aceito pelo backend atual; não há
  contrato heartbeat v2 nos contratos congelados.
- `tone()` para o buzzer depende da versão do core Arduino-ESP32 usada pelo PlatformIO;
  ajustar se o `pio run` apontar indisponibilidade.
