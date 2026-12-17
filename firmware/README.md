# Firmware experimental — ESP32-C3 + MPU-6050

> **EXPERIMENTAL · NÃO COMPILADO · NÃO TESTADO EM HARDWARE.**
> Este diretório é apenas um esqueleto de firmware. Não há placa física validada nem
> firmware testado; nada aqui deve ser apresentado como funcionando. Ver `docs/LIMITATIONS.md`.

## Ligação dos pinos

| Sinal | ESP32-C3 | Observação |
|---|---|---|
| MPU-6050 VCC | 3V3 | não usar 5 V |
| MPU-6050 GND | GND | |
| MPU-6050 SDA | **GPIO4** | barramento I2C |
| MPU-6050 SCL | **GPIO5** | barramento I2C |
| MPU-6050 AD0 | GND | endereço I2C **0x68** |
| Botão "pedir ajuda" | **GPIO6** → GND | `INPUT_PULLUP` (pressionar = LOW) |
| Botão "estou bem" | **GPIO7** → GND | `INPUT_PULLUP` |
| Buzzer passivo | **GPIO10** | via transistor/resistor conforme o módulo |

**Evite GPIO8 e GPIO9** (pinos de strapping/USB da placa ESP32-C3; podem impedir o boot ou
conflitar com a interface USB serial). Confira o pinout da sua placa antes de energizar.

## Configuração (segredos fora do Git)

1. Copie `firmware/include/secrets.example.h` para `firmware/include/secrets.h`
   (ignorado pelo `.gitignore`).
2. Preencha Wi-Fi, `FG_API_BASE` (HTTPS), credenciais efêmeras da sessão de teste
   (`FG_SESSION_ID`, `FG_SUBJECT_REF`, `FG_SESSION_TOKEN` — papel SUBJECT), `FG_ROOT_CA_PEM`
   (PEM da CA raiz para validar o certificado TLS) e `FG_SOURCE_ID`.
3. Nunca commite `secrets.h`, tokens ou senhas.

## O que o esqueleto pretende fazer

- Ler o MPU-6050 em ~50 Hz por 1,5 s e calcular localmente as features do contrato
  `contracts/imu-evidence.v1.json` (`boot_id`, `clock_state`, `window_s`, `sample_rate_hz`,
  `accel_unit`, `peak_accel_g`, `free_fall_s`, `post_impact_still_s`,
  `orientation_change_deg`).
- Sincronizar relógio por NTP (`clock_state` = `SYNCED`/`UNSYNCED`).
- Enviar `POST /v1/evidence` por HTTPS com validação de certificado (`setCACert`), com
  `event_id` idempotente e envelope `LIVE`/`POSSIBLE_IMPACT`/`imu-rules-v1`.
- Enviar heartbeat a cada 2 s para `POST /v1/coverage/heartbeat`.
- Dois botões: pedido manual de ajuda (`POST /v1/incidents/manual`) e "estou bem"
  (`POST /v1/incidents/{id}/check-in` no último incidente conhecido), com buzzer.

## Limitações conhecidas

- **Não compilado** (PlatformIO não executado neste ambiente) e **não testado em hardware**.
- Limiares de impacto/queda livre são heurísticos de engenharia, não clínicos nem calibrados.
- A placa precisa de sessão de teste já criada e credenciais preenchidas em `secrets.h`.
- A sincronização de relógio e a plausibilidade temporal do backend podem rejeitar envios
  com relógio errado (por isso só se tenta enviar após NTP).
- Sem fila/retry persistente, sem TLS pinning, sem OTA; ver `docs/LIMITATIONS.md`.
