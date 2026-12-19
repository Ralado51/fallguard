# Firmware ESP32-C3 no gateway v2 — sessão/token, envio e teste em bancada

Complementa `docs/DEVICE_TEST_GUIDE.md` (seção D) e `docs/I2C_PROBE_GUIDE.md`. O firmware é
**experimental**; nada aqui substitui o HV-09 (aceite do PO).

## 1. O que o firmware envia (confirmado no código)

- **Heartbeat v2** (`contracts/v1.2/heartbeat.v2.json`) em
  `POST /v1/v2/coverage/heartbeat`, a cada 2 s (`HEARTBEAT_INTERVAL_MS`):
  `device_kind = "ESP32_C3_MPU6050"`, `body_position = FG_BODY_POSITION` (padrão `TRUNK`),
  `session_id = FG_SESSION_ID`, `sensors` ACCEL/GYRO (`available` conforme o sensor),
  `clock_state`/`quality` (`VALID` com sensor; `DEGRADED`+`synthetic_fixture_mode` no build de
  bancada; `INVALID`+`mpu6050_not_detected` sem sensor).
- **Evidência v2** (`contracts/v1.2/evidence-envelope.v2.json`) em `POST /v1/v2/evidence`:
  `device_kind = "ESP32_C3_MPU6050"`, `body_position = FG_BODY_POSITION`,
  `source = "IMU"`, `input_mode`/`provenance.mode` = `LIVE` no build `esp32c3` (com sensor)
  ou `SYNTHETIC` no build `esp32c3_bench_synthetic`; `provenance.ref` =
  `live-esp32c3-mpu6050` / `fixture-bench-esp32c3-mpu6050`; `clock_sync` via NTP.
- **TLS:** `WiFiClientSecure` com `setCACert(FG_ROOT_CA_PEM)` — validação obrigatória, sem
  `setInsecure()`; `FG_API_BASE` precisa começar por `https://`. Para o certificado Let's
  Encrypt do host, use o PEM da CA raiz **ISRG Root X1** (ou a cadeia que valide o
  certificado do host) em `FG_ROOT_CA_PEM`.
- **NTP:** `configTime(0, 0, "pool.ntp.org", "time.google.com")`; enquanto não sincroniza,
  `clock_state = UNSYNCED`; depois `SYNCED` com `synced_at`.
- **Identificação do chip:** no boot o firmware lê `WHO_AM_I` (0x75) e registra no log
  `[fg] mpu_who_am_i=0x70 ...` (ou `nao_lido`). O valor **não** é rejeitado e **não** entra
  no payload v2 (os contratos proíbem campos extras). Módulo vendido como MPU-6050 pode
  responder `0x70` (ID corresponde ao MPU-6500; chip não confirmado além disso).
- **USB serial:** os ambientes `esp32c3` e `esp32c3_bench_synthetic` usam
  `ARDUINO_USB_MODE=1` + `ARDUINO_USB_CDC_ON_BOOT=1` (USB-C nativo da Super Mini).

## 2. Como o PO obtém a sessão/token do dispositivo (gateway v2)

O firmware usa credenciais efêmeras de **sessão de demonstração** com papel SUBJECT
(criadas pelo próprio servidor; `session_id` não autentica sozinho — RF25):

```bash
curl -sS -X POST "https://SEU-HOST/v1/demo/sessions"
```

Resposta (201) contém `session_id`, `subject_ref`, `token` (papel SUBJECT — é o que vai no
firmware), `caregiver_token` (papel CUIDADOR — é o que abre o `/care`), `expires_at` e
`mode: "TEST"`.

Preencha `firmware/include/secrets.h` (copiado de `firmware/include/secrets.h.example`,
**fora do Git** — `.gitignore` linha `firmware/include/secrets.h`):

| Macro no `secrets.h` | Valor |
|---|---|
| `FG_WIFI_SSID` / `FG_WIFI_PASS` | Wi-Fi da bancada (2,4 GHz) |
| `FG_API_BASE` | host HTTPS do gateway v1.2, sem barra final (ex.: `https://fallguard-v12.exemplo`) |
| `FG_SESSION_ID` | `session_id` da resposta |
| `FG_SUBJECT_REF` | `subject_ref` da resposta |
| `FG_SESSION_TOKEN` | `token` (papel SUBJECT) da resposta |
| `FG_ROOT_CA_PEM` | PEM da CA raiz (ex.: ISRG Root X1, Let's Encrypt) |
| `FG_DEVICE_ID` | id público da placa (ex.: `esp32-po`) |
| `FG_SOURCE_ID` / `FG_BODY_POSITION` | ex.: `wear-esp32c3-mpu6050` / `TRUNK` |

O gateway v2 precisa estar ligado (`FG_V12_AGENTS=1`); com a flag desligada as rotas
`/v1/v2/*` respondem 404 (antes de 401).

## 3. Como a validade da sessão demo afeta a placa

- A sessão demo expira conforme `FG_SESSION_TTL_HOURS` (padrão **24 h**; 1–720; o deploy
  v1.2 usa **720 h**). O `expires_at` da sessão é a referência. Depois
  de `expires_at` (ou se a sessão for encerrada por `DELETE /v1/demo/session`), o token
  deixa de autenticar: os POSTs do firmware passam a receber **401** e o log serial mostra
  `heartbeat v2 HTTP 401` / `evidence v2 HTTP 401`. A limpeza apaga os dados da sessão em
  cascata.
- Para continuar testando: crie **nova sessão** (`POST /v1/demo/sessions`), atualize
  `FG_SESSION_ID`, `FG_SUBJECT_REF` e `FG_SESSION_TOKEN` no `secrets.h` local, recompile e
  regrave a placa (`pio run -e esp32c3 -t upload`). Não reutilize o token antigo nem
  coloque tokens em prints/commits/logs versionados.
- O relógio da placa vem do NTP; o `expires_at` é conferido no servidor.

## 4. Compilação e gravação (somente quando o PO confirmar o `secrets.h`)

```bash
cd firmware
# tamanho atual (17/12/2026): esp32c3 Flash 91,4% (1.198.483/1.310.720; sobram 112.237
# bytes), RAM 13,1% (42.932/327.680)
pio run -e esp32c3
# gravar só após o PO confirmar que firmware/include/secrets.h está preenchido:
pio run -e esp32c3 -t upload --upload-port /dev/ttyACM0
```

`secrets.h` nunca é commitado (o `.gitignore` não foi alterado). Sem `secrets.h`, o build
compila com os valores vazios do `.example` e o envio HTTPS fica bloqueado.

## 5. Teste em bancada — critérios de passa/falha (HV-09)

Pré-requisitos: gateway v1.2 acessível por HTTPS com `FG_V12_AGENTS=1`; sessão demo nova;
`secrets.h` preenchido; placa ESP32-C3 Super Mini + MPU-6050 (SDA=GPIO4, SCL=GPIO5,
AD0=GND) em `/dev/ttyACM0`; `/care` aberto com o `caregiver_token` e `VITE_V12_UX=1`.

Passos:
1. Grave `esp32c3` e abra o monitor serial 115200 (USB CDC nativo).
2. Registre o log de boot: versão, `boot_id`, `[fg] MPU-6050 ok em 0x68`, `mpu_who_am_i=0x..`,
   conexão Wi-Fi, `NTP sincronizado; clock_state=SYNCED`.
3. Aguarde ~10 s e confira no `/care` (cartão de cobertura v2) o dispositivo
   `FG_DEVICE_ID` (`ESP32_C3_MPU6050`, posição `TRUNK`) com ACCEL/GYRO `DISPONÍVEL` e
   atualização a cada ~2 s.
4. Movimente a placa suavemente (sem queda) até gerar uma janela com pico ≥ 2,5 g
   (`POSSIBLE_IMPACT`); o log deve mostrar `evidence v2 HTTP 201` com
   `input_mode=LIVE provenance=LIVE` e o `/care` deve listar o evento rotulado **LIVE**.
5. Repita com `esp32c3_bench_synthetic` (opcional): o log mostra `SYNTHETIC` e o `/care`
   rotula SYNTHETIC.

**Passa:**
- A placa conecta ao Wi-Fi e sincroniza NTP (`clock_state=SYNCED`).
- Heartbeat v2 aceito (HTTP 200 no log) e o dispositivo aparece na cobertura do `/care`,
  atualizando a cada ~2 s.
- Evidência v2 aceita (201/200) com `device_kind=ESP32_C3_MPU6050`, posição declarada,
  `input_mode=LIVE` e aparece no `/care` com rótulo LIVE; nenhum 404/422/401 persistente;
  TLS validado (sem `setInsecure`).

**Falha:**
- Não conecta ao Wi-Fi; NTP não sincroniza; erro de certificado TLS; 404 (flag v2
  desligada), 401 (sessão expirada/inválida), 422 (contrato) persistente; heartbeat não
  aparece no `/care`; evidência real rotulada SYNTHETIC ou vice-versa; `mpu_who_am_i`
  ausente quando o sensor responde.

Evidência: log serial completo, print do `/care`, `event_id`/`incident_id`, `expires_at` da
sessão, commit testado e versão do firmware — tudo fora do Git; registrar em
`docs/HUMAN_VALIDATION_BACKLOG.md` (HV-09).

## 6. Extrair a CA raiz do host v1.2 e formatar o `FG_ROOT_CA_PEM` (openssl)

Faça isto **depois** que o DNS e o certificado de `fallguard-v12.jjnetwork.com.br`
existirem (ver `docs/DEPLOY_V12_SUBDOMAIN.md`). O script `tools/fg_root_ca.sh`:

1. abre TLS com SNI e valida nome + cadeia (`openssl s_client -showcerts
   -verify_hostname ... -verify_return_error`);
2. pega a cadeia real apresentada pelo host; se a raiz não vier na cadeia (usual), localiza
   no trust store do sistema (`/etc/ssl/certs/ca-certificates.crt` ou `SSL_CERT_FILE`) a CA
   raiz autoassinada que emite o último certificado e confere a folha com ela;
3. imprime o bloco C `#define FG_ROOT_CA_PEM ...` com `\n` escapado, pronto para colar no
   `secrets.h` local — ou grava em um arquivo **fora do Git**.

```bash
# na VPS (ou em qualquer máquina com openssl e acesso HTTPS ao host), a partir do repo:
./tools/fg_root_ca.sh fallguard-v12.jjnetwork.com.br            # imprime na tela
# ou grava fora do Git (exemplo):
mkdir -p ~/fallguard-artifacts
./tools/fg_root_ca.sh fallguard-v12.jjnetwork.com.br ~/fallguard-artifacts/firmware-root-ca.txt
```

O script só lida com o certificado **público** da CA raiz (nada sensível) e recusa gravar
dentro do repositório (compara o caminho absoluto resolvido com `git rev-parse
--show-toplevel`; `~/fallguard-artifacts/...` é permitido). Testado em 18/12/2026:
`~/fallguard-artifacts/x` passa; `<repo>/x` e caminho relativo dentro do repo saem com
código 2. Saída esperada no stderr: `OK: cadeia de <host> validada (...)`;
confira o `subject` da CA (ex.: `ISRG Root X1` quando o Traefik usa Let's Encrypt) e o
SHA-256 impressos. Cole o bloco no lugar de `#define FG_ROOT_CA_PEM ""` do
`firmware/include/secrets.h` local. Se o Traefik usar outra CA, o script devolve a raiz
real da cadeia do host, não um valor fixo.

## 7. Passo a passo: criar a sessão demo no host v1.2 e preencher o `secrets.h` local

Pré-requisito: `https://fallguard-v12.jjnetwork.com.br` no ar com `FG_V12_AGENTS=1` (se
`GET /v1/v2/coverage` sem token responder 404, a flag v2 está desligada; esperado 401).

1. **Crie a sessão demo** (validade conforme `FG_SESSION_TTL_HOURS`/`expires_at`; papel SUBJECT para a placa e CUIDADOR para o `/care`):

   - **Pela UI:** abra `https://fallguard-v12.jjnetwork.com.br/demo` e use o botão de criar
     sessão de demonstração; a página mostra `session_id`, `subject_ref`, o token do sujeito
     (`token`) e o `caregiver_token`. Copie sem tirar print do token.
   - **Ou por curl**, salvando fora do Git com permissão restrita:

     ```bash
     mkdir -p ~/fallguard-artifacts && umask 077
     curl -sS -X POST "https://fallguard-v12.jjnetwork.com.br/v1/demo/sessions" \
       -o ~/fallguard-artifacts/demo-session-v12.json
     chmod 600 ~/fallguard-artifacts/demo-session-v12.json
     python3 -c 'import json; d=json.load(open("/home/airtonjustino/fallguard-artifacts/demo-session-v12.json")); print("session_id:", d["session_id"]); print("subject_ref:", d["subject_ref"]); print("expires_at:", d["expires_at"]); print("token/ caregiver_token: presentes (abra o arquivo para copiar)")'
     ```

     O JSON contém `session_id`, `subject_ref`, `token` (SUBJECT → vai na placa),
     `caregiver_token` (CUIDADOR → abre o `/care`), `expires_at`. Não copie esse arquivo para
     o repositório, não cole tokens em commits, prints ou chats.

2. **Crie o `secrets.h` local** (fora do Git; o `.gitignore` já ignora):

   ```bash
   cd /home/airtonjustino/fallguard
   cp firmware/include/secrets.h.example firmware/include/secrets.h
   ${EDITOR:-nano} firmware/include/secrets.h
   ```

   Preencha: `FG_WIFI_SSID`/`FG_WIFI_PASS` (Wi-Fi 2,4 GHz), `FG_API_BASE`
   (`https://fallguard-v12.jjnetwork.com.br`, sem barra final), `FG_SESSION_ID` (=
   `session_id`), `FG_SUBJECT_REF` (= `subject_ref`), `FG_SESSION_TOKEN` (= `token`),
   `FG_ROOT_CA_PEM` (bloco da seção 6), `FG_DEVICE_ID` (ex.: `esp32-po`),
   `FG_SOURCE_ID` e `FG_BODY_POSITION` (`TRUNK`).

3. **Confira que o arquivo não aparece no Git**:

   ```bash
   git status --short                       # não deve listar firmware/include/secrets.h
   git check-ignore -v firmware/include/secrets.h   # deve mostrar .gitignore:20:firmware/include/secrets.h
   git ls-files firmware/include/secrets.h  # deve sair vazio (não versionado)
   ```

4. Avise o engenheiro que o `secrets.h` local está preenchido para compilar/gravar em
   `/dev/ttyACM0` (somente com essa confirmação). Depois siga a seção 5 deste documento.
