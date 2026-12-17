# Sonda I2C da ESP32-C3 Super Mini + MPU-6050 — passo a passo (primeiro teste em hardware)

> **Estado: COMPILADO e EXECUTADO EM HARDWARE pelo agente (pendente de aceite do PO).**
> Este é o primeiro teste físico da placa ESP32-C3 Super Mini (Tenstar Robot) com o módulo
> vendido como MPU-6050 ligado pelo PO. A sonda não usa Wi-Fi, rede, HTTPS nem segredos; só
> lê o barramento I2C e imprime na serial. Resultados nas seções 5 e 6; a validação
> continua registrada como HV-09 pendente de aceite do PO.

## 1. Ambiente isolado (não altera o firmware principal)

- Ambiente PlatformIO novo: `esp32c3_i2c_probe` em `firmware/platformio.ini`.
  Os ambientes `esp32c3` e `esp32c3_bench_synthetic` e `firmware/src/main.cpp` não mudam.
- Código: `firmware/probe/main.cpp` (compilado via `build_src_filter` só para este env).
- Pinos: reaproveita as constantes únicas de `firmware/include/fg_config.h`:
  **SDA = GPIO4** (`I2C_SDA_PIN`) e **SCL = GPIO5** (`I2C_SCL_PIN`). Para trocar, edite só
  esse arquivo (o `static_assert` continua proibindo GPIO8/9).
- Escala: ±4 g (8192 LSB/g) e ±500 °/s (65,5 LSB/°/s), as mesmas constantes do firmware
  principal (`fg_mpu6050.h`). Barramento a 100 kHz.
- USB: o env define `ARDUINO_USB_MODE=1` e `ARDUINO_USB_CDC_ON_BOOT=1`, porque na Super Mini
  o USB-C está no USB Serial/JTAG nativo (GPIO18/19): sem essas flags o `Serial` do sketch
  sai pela UART0 e nada aparece na porta USB (só o log do ROM). Os ambientes do firmware
  principal não foram alterados.
- Sem sensor, o loop re-varre o I2C a cada 5 s e repete o diagnóstico (útil ao corrigir a
  fiação com a placa ligada); com sensor, imprime CSV a ~10 Hz.
- Ligação física esperada: VCC→3.3 V, GND→G, SDA→GPIO4, SCL→GPIO5, AD0→G (0x68).

### O que a sonda imprime (115200 baud, 8N1)

1. Cabeçalho com versão (`0.1.0-probe`), data de build (`2026-12-17`), `MODO: LIVE` e os
   pinos usados. Sem dados pessoais.
2. `# i2c_scan (0x01..0x7F):` seguido de cada endereço que responder (ex.: `0x68`).
3. `# mpu_who_am_i (addr 0x68, reg 0x75): 0x.. (decimal ..)` — valor **apenas informado**;
   a sonda não assume que um clone responda `0x68`.
4. Se o scan não achar nada: diagnóstico curto (alimentação 3V3, fios SDA/SCL, AD0
   flutuando → 0x69, LED, pull-ups).
5. Com o MPU encontrado (0x68; ou 0x69 se AD0 não estiver aterrado):
   `# CSV: t_ms,ax_raw,ay_raw,az_raw,gx_raw,gy_raw,gz_raw,ax_g,ay_g,az_g,gx_dps,gy_dps,gz_dps`
   e uma linha a cada ~100 ms (10 Hz), com crus (int16) e convertidos (g e °/s).

### Compilação (WSL, toolchain fora do repositório)

```bash
cd /home/airtonjustino/fallguard/firmware
PLATFORMIO_CORE_DIR=$HOME/.local/fg-toolchain/platformio-core \
  $HOME/.local/fg-toolchain/platformio-venv/bin/pio run -e esp32c3_i2c_probe
```

Resultado da compilação (17/12/2026, PlatformIO Core 6.2.0 / espressif32 9.0.0, esptool 5.4.0):
**SUCCESS**, RAM **4,7%** (15.260 / 327.680 bytes), Flash **23,9%** (313.001 / 1.310.720
bytes), `firmware.bin` 330.448 bytes. O binário compilado **não** entra no Git
(`firmware/.pio/` é ignorado).

### Onde estão os binários (fora do Git)

Diretório local: `~/fallguard-artifacts/i2c-probe/` (no WSL), com:

| Arquivo | Bytes | Offset de gravação |
|---|---|---|
| `fallguard-i2c-probe-esp32c3-merged.bin` | 395.984 | **0x0** (imagem única, recomendada) |
| `bootloader.bin` | 19.456 | 0x0 |
| `partitions.bin` | 3.072 | 0x8000 |
| `boot_app0.bin` | 8.192 | 0xe000 |
| `firmware.bin` | 330.448 | 0x10000 |
| `SHA256SUMS.txt` | — | hashes SHA-256 |

Caminho no Windows: `\\wsl.localhost\<distro>\home\airtonjustino\fallguard-artifacts\i2c-probe\`
(ou `\\wsl$\<distro>\...`). Para copiar para o Windows:

```powershell
mkdir C:\fallguard-probe
copy \\wsl.localhost\<distro>\home\airtonjustino\fallguard-artifacts\i2c-probe\fallguard-i2c-probe-esp32c3-merged.bin C:\fallguard-probe\
```

## 2. Gravação recomendada: pelo Windows com esptool (binário compilado no WSL)

O caminho mais confiável é gravar pela USB do Windows usando a imagem única.

1. Instale o esptool no Windows (Python 3):

   ```powershell
   py -m pip install --user esptool
   ```

2. Ligue a placa pela USB-C (cabo com dados) e veja a porta COM:

   ```powershell
   py -m serial.tools.list_ports
   ```

   Ou no Gerenciador de Dispositivos → "Portas (COM e LPT)". A ESP32-C3 Super Mini
   costuma aparecer como `USB JTAG/serial debug unit` (VID:PID 303a:1001, driver nativo do
   Windows) ou, em clones com chip conversor, como `USB-SERIAL CH340` (COMx) — se aparecer
   como dispositivo desconhecido, instale o driver do CH340/CP2102. Anote a porta (ex.: COM5).

3. Grave a imagem única no offset 0 (substitua `COM5` pela sua porta):

   ```powershell
   py -m esptool --chip esp32c3 --port COM5 --baud 460800 write_flash 0x0 C:\fallguard-probe\fallguard-i2c-probe-esp32c3-merged.bin
   ```

   Se der erro de conexão/timeout, tente baud menor (`--baud 115200`) e/ou o modo manual
   da seção 3. Para conferir a gravação:

   ```powershell
   py -m esptool --chip esp32c3 --port COM5 verify_flash 0x0 C:\fallguard-probe\fallguard-i2c-probe-esp32c3-merged.bin
   ```

   Alternativa com os arquivos separados (mesmos offsets do PlatformIO):

   ```powershell
   py -m esptool --chip esp32c3 --port COM5 --baud 460800 write_flash --flash_mode dio --flash_freq 80m --flash_size 4MB ^
     0x0 C:\fallguard-probe\bootloader.bin ^
     0x8000 C:\fallguard-probe\partitions.bin ^
     0xe000 C:\fallguard-probe\boot_app0.bin ^
     0x10000 C:\fallguard-probe\firmware.bin
   ```

   (No PowerShell, use crase `` ` `` em vez de `^` para quebrar linha.)

4. Abra a serial a 115200 no Windows:

   ```powershell
   py -m serial.tools.miniterm COM5 115200
   ```

   (ou Tera Term/PuTTY/Arduino IDE Serial Monitor em 115200 8N1). Pressione `RST` uma vez
   se não aparecer nada; a saída deve começar por `FallGuard i2c_probe v0.1.0-probe`.
   Para sair do miniterm: `Ctrl+]`.

### Alternativa: PlatformIO no próprio Windows

Se preferir gravar com o PlatformIO instalado no Windows (precisa do código-fonte):

```powershell
py -m pip install --user platformio
cd \\wsl.localhost\<distro>\home\airtonjustino\fallguard\firmware
py -m platformio run -e esp32c3_i2c_probe -t upload --upload-port COM5
py -m platformio device monitor -p COM5 -b 115200
```

(O PlatformIO no Windows baixará a própria toolchain no perfil do Windows; é mais lento na
primeira vez. Gravar com esptool + imagem única evita esse download.)

## 3. Se a porta COM não aparecer ou a gravação falhar: modo de gravação (BOOT + RST)

A ESP32-C3 entra no bootloader ROM se **GPIO9 (BOOT) estiver em LOW** no momento do reset.
Na Super Mini, os botões são `BOOT` (GPIO9) e `RST` (EN):

1. Segure `BOOT` (não solte).
2. Pressione e solte `RST` uma vez.
3. Solte `BOOT` — a placa fica no modo de gravação (porta serial permanece disponível,
   normalmente sem reiniciar o firmware).
4. Rode o `esptool write_flash` (o esptool com `--before default-reset` tenta o reset
   automático por DTR/RTS; se a placa já estiver no modo manual, ele conecta direto).
5. Depois de gravar, pressione `RST` uma vez para executar a sonda.

Se mesmo assim não aparecer porta: teste outro cabo USB-C (muitos são só carga), outra
porta USB do PC, e verifique se o LED de alimentação da placa acende. Segure `BOOT` antes
de plugar o cabo USB e solte depois de ~1 s (também força o bootloader).

## 4. Alternativa WSL: usbipd-win (viável, com ressalvas)

O WSL2 não vê a porta COM do Windows; o `usbipd-win` anexa o dispositivo USB ao WSL.

```powershell
# PowerShell como administrador, uma vez:
winget install usbipd

# Listar dispositivos e achar o BUSID da placa (ex.: 1-3):
usbipd list
usbipd bind --busid 1-3
usbipd attach --wsl --busid 1-3
```

No WSL:

```bash
ls -l /dev/ttyACM* /dev/ttyUSB*          # ex.: /dev/ttyACM0
cd /home/airtonjustino/fallguard/firmware
PLATFORMIO_CORE_DIR=$HOME/.local/fg-toolchain/platformio-core \
  $HOME/.local/fg-toolchain/platformio-venv/bin/pio run -e esp32c3_i2c_probe -t upload --upload-port /dev/ttyACM0
PLATFORMIO_CORE_DIR=$HOME/.local/fg-toolchain/platformio-core \
  $HOME/.local/fg-toolchain/platformio-venv/bin/pio device monitor -p /dev/ttyACM0 -b 115200
```

Ressalvas: cada reset da placa (inclusive o da gravação) reenumera o USB; pode ser preciso
rodar `usbipd attach --wsl --busid 1-3` de novo. Se o `/dev/ttyACM0` sumir durante a
gravação, use o modo manual BOOT+RST (seção 3) ou grave pelo Windows com esptool (seção 2),
que é o caminho recomendado.

## 5. Resultado da execução em hardware (17/12/2026)

Status: **executado em hardware pelo agente, pendente de aceite do PO.**

- Gravação: `pio run -e esp32c3_i2c_probe -t upload --upload-port /dev/ttyACM0` (usbipd)
  → **SUCCESS**, hash verificado, reset automático. (A primeira tentativa, sem as flags de
  USB CDC, gravou mas não mostrou saída do sketch; corrigido no próprio env da sonda.)
- Serial: 20 s a 115200 via pyserial, com reconexão e reset por RTS; logs locais fora do
  Git em `~/fallguard-artifacts/i2c-probe/serial-2026-12-17.log` (1ª) e
  `serial-2026-12-17-2.log` (2ª, após ressolda do G; ambos 2.792 bytes; não commitados).
- Resultado (1ª captura, `serial-2026-12-17.log`): 5 varreduras de `0x01` a `0x7F` —
  **`NENHUM` dispositivo respondeu** (nem 0x68, nem 0x69, nem qualquer outro endereço).
- Resultado (2ª captura, `serial-2026-12-17-2.log`, após o PO refazer a solda do pino G):
  5 varreduras de `0x01` a `0x7F` — **`NENHUM` dispositivo respondeu** novamente.
- Por isso **não houve leitura de `WHO_AM_I` nem CSV**: taxa efetiva, valores de repouso e
  ruído **não foram medidos** em nenhuma das capturas.
- Interpretação: o barramento I2C nos pinos GPIO4/GPIO5 não viu nenhum ACK; o problema não é
  o endereço (0x69 também seria listado) e sim alimentação, fiação/pinos ou o próprio módulo.
- A conferir fisicamente: LED de alimentação do módulo; 3,3 V entre VCC e GND no módulo;
  continuidade dos jumpers; se SDA/SCL não estão trocados (SDA→GPIO4, SCL→GPIO5 no silkscreen
  da Super Mini); se o módulo GY-521 aceita 3,3 V no VCC (alguns clones pedem 5 V no VCC do
  regulador — não ligar 5 V nos pinos de lógica); AD0→GND; pull-ups I2C presentes.
  Com a placa ligada, a sonda re-varre a cada 5 s: ao corrigir a fiação, a saída muda sozinha.

### Captura 3 — sonda `esp32c3_i2c_probe` com sensor detectado (17/12/2026)

Status: **executado em hardware pelo agente, pendente de aceite do PO.** Log local fora do
Git: `~/fallguard-artifacts/i2c-probe/serial-2026-12-17-3.log`. A sonda **não foi alterada**
entre as capturas 1/2 e esta; o log agora mostra resposta.

O que o log mostra:
- `# i2c_scan (0x01..0x7F): 0x68`; `# mpu_who_am_i (addr 0x68, reg 0x75): 0x70 (decimal 112)`;
  `# mpu_config: ok (+/-4 g, +/-500 dps)`; cabeçalho CSV e 197 linhas em 19,6 s.
- **Taxa efetiva:** 197 linhas, `t_ms` de 377 a 19.977, `dt` = 100 ms em todas as amostras
  (mín = máx = 100 ms) → **10,0 Hz**.
- **Repouso (placa parada, 197 amostras):** `ax` = 0,890 g (σ 0,0082), `ay` = −0,203 g
  (σ 0,0090), `az` = −0,400 g (σ 0,0069); **norma |a| = 0,997 g (σ 0,0077)**. O eixo Z
  **não** está perto de 1 g porque o vetor da gravidade está majoritariamente em X
  (placa inclinada/em pé, não deitada com Z para cima); a norma ≈ 1 g é o que confere.
- **Giroscópio em repouso:** `gx` = −0,51 °/s (σ 1,32), `gy` = 1,67 °/s (σ 1,45),
  `gz` = 0,35 °/s (σ 0,64); |g| médio 2,21 °/s (máx 13,2 °/s).
- **Ruído aproximado (σ, amostra curta de 20 s, sem calibração nem filtro):** acelerômetro
  ~0,007–0,009 g por eixo (~60–75 LSB crus); giroscópio ~0,6–1,5 °/s por eixo.
- Observação: nas capturas 1/2 a sonda retornou `NENHUM` em GPIO4/5; nesta retornou `0x68`
  sem mudança de código. O log não comprova a causa da diferença.

### Identificação do módulo (WHO_AM_I = 0x70)

- O módulo é **vendido como MPU-6050**, mas o `WHO_AM_I` lido é **0x70**. Pelos documentos
  do fabricante, o reset de `WHO_AM_I` (registrador 117 / 0x75) é **0x68** no
  MPU-6000/MPU-6050 (`RM-MPU-6000A-00` rev. 4.0) e **0x70** no MPU-6500
  (`RM-MPU-6500A-00` rev. 2.1, §4.38). Portanto o valor lido **corresponde ao ID do
  MPU-6500**, não ao do MPU-6050. **O chip não está confirmado** além do `WHO_AM_I` (não
  foi lido o `WHO_AM_I` de outro chip, nem `WHO_AM_I` após reset, nem verificada a
  procedência do módulo).
- Compatibilidade dos registradores usados com o mapa do MPU-6500 (`RM-MPU-6500A-00`
  rev. 2.1): `PWR_MGMT_1` = 0x6B, `ACCEL_CONFIG` = 0x1C, `GYRO_CONFIG` = 0x1B,
  `ACCEL_XOUT_H` = 0x3B, `TEMP_OUT_H/L` = 0x41–0x42, `GYRO_XOUT_H..GYRO_ZOUT_L` =
  0x43–0x48 (rajada de 14 bytes em 0x3B, mesmo layout usado pela sonda e pelo firmware);
  I2C 0x68/0x69 conforme AD0. Sensibilidades no `PS-MPU-6500A-01` rev. 1.1: `AFS_SEL=1`
  (±4 g) = 8.192 LSB/g e `FS_SEL=1` (±500 °/s) = 65,5 LSB/(°/s) — as mesmas constantes
  usadas no código (`MPU_ACCEL_LSB_PER_G`, `MPU_GYRO_LSB_PER_DPS`).
- **Firmware principal (`esp32c3`):** não lê `WHO_AM_I` nem rejeita outro valor — o
  driver só escreve `PWR_MGMT_1`/`ACCEL_CONFIG`/`GYRO_CONFIG` e confere o ACK
  (`firmware/include/fg_mpu6050.h`); portanto não há rejeição a 0x70 e nenhuma mudança foi
  feita no firmware principal. Ele também não registra o chip identificado no log/payload.

## 6. Modo de diagnóstico (`esp32c3_i2c_diag`)

Ambiente separado em `firmware/platformio.ini` (`firmware/probe/diag.cpp`), sem alterar o
firmware principal nem a sonda:

```bash
cd firmware
pio run -e esp32c3_i2c_diag
pio run -e esp32c3_i2c_diag -t upload --upload-port /dev/ttyACM0
```

1. **Mapa de nível:** cada GPIO exposto (0,1,2,3,4,5,6,7,10,20,21; ignora 8, 9 e USB) é
   lido como `INPUT` sem pull-up e como `INPUT_PULLDOWN`. Nível 1 nos dois modos indica
   **pull-up externo** (ex.: pull-ups do GY-521 em pino ligado ao módulo alimentado).
2. **Varredura de pares:** todos os pares `(SDA,SCL)` nas duas ordens (110 pares), timeout
   20 ms, procurando `0x68` e `0x69`; em resposta, lê `WHO_AM_I` (0x75) e imprime o valor.
3. **Resumo** no fim; o resumo é repetido a cada 10 s (nova varredura só ao reiniciar).

### Resultado do diagnóstico (17/12/2026)

Status: **executado em hardware pelo agente, pendente de aceite do PO.** Log local fora do
Git: `~/fallguard-artifacts/i2c-probe/serial-diag-2026-12-17.log`. Imagem única do
diagnóstico em `~/fallguard-artifacts/i2c-probe/fallguard-i2c-diag-esp32c3-merged.bin`.

O que o log mostra:
- Mapa de nível: `PULLUP_EXTERNO` em **GPIO2, GPIO4 e GPIO5** (`nopull=1 pulldown=1`);
  demais pinos sem pull-up externo (GPIO6 e 20/21 com `nopull=1 pulldown=0`; GPIO0,1,3,7,10
  com `nopull=0 pulldown=0`).
- Varredura de pares: `pares_testados=110 respostas=1` —
  **`sda=4 scl=5 addr=0x68 RESPONDEU who_am_i=0x70`**.
- `WHO_AM_I` lido = **0x70** (valor informado como lido; não se assume o valor 0x68 do chip
  original — clones podem diferir).
- Observação: a sonda `esp32c3_i2c_probe` tinha retornado `NENHUM` em GPIO4/5 nas capturas
  anteriores; o diagnóstico achou 0x68 no mesmo par. A causa da diferença não foi
  determinada (o diagnóstico faz `Wire.end()`/`Wire.begin()` com timeout de 20 ms antes de
  cada par). Repetir a sonda `esp32c3_i2c_probe` para obter `WHO_AM_I` e CSV.

## 7. Critérios deste teste (primeiro hardware — HV-09, parcial)

**Passa (sonda):**
- a placa é reconhecida e a sonda executa;
- `i2c_scan` lista o endereço do MPU-6050 (esperado `0x68`; `0x69` é aceitável se AD0
  estiver flutuando/3V3 — registre qual apareceu);
- `WHO_AM_I` (reg 0x75) imprime um valor; o valor é registrado como lido, sem exigir `0x68`
  (clones podem diferir);
- o CSV aparece a ~10 Hz com cabeçalho; parada a placa: `az_g` ≈ 1 g (ou outro eixo ≈ ±1 g
  conforme a montagem) e giroscópio ≈ 0 °/s; movimentando suavemente os valores mudam;
- nada de dados pessoais na saída; saída rotulada `MODO: LIVE`.

**Falha:**
- scan vazio mesmo após conferir 3V3/GND/SDA=GPIO4/SCL=GPIO5/AD0 (cole também o
  diagnóstico impresso pela sonda);
- `WHO_AM_I` com falha de leitura ou CSV ausente com sensor presente;
- valores congelados ou em zero com o sensor ligado.

**Depois da sonda (ainda HV-09 completo):** gravar o firmware principal (`esp32c3`), com
`secrets.h` fora do Git, e seguir a seção D de `docs/DEVICE_TEST_GUIDE.md`.

Evidência a entregar ao engenheiro: saída serial completa da sonda (texto colado), endereço
I2C encontrado, valor de `WHO_AM_I`, placa/porta COM usada e commit testado. O resultado
será registrado em `docs/HUMAN_VALIDATION_BACKLOG.md` (HV-09) como `executado (aguardando PO)`.
