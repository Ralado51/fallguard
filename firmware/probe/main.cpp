/**
 * FallGuard — sonda I2C de bancada (ESP32-C3 Super Mini + MPU-6050), ambiente isolado
 * `esp32c3_i2c_probe`. NÃO faz parte do firmware principal e não usa Wi-Fi, rede nem
 * segredos: apenas lê o barramento I2C e imprime na serial (115200 baud).
 *
 * Saída rotulada LIVE (leitura direta do sensor físico; nada sintético).
 * Pinos vêm de include/fg_config.h (fonte única): SDA=GPIO4, SCL=GPIO5.
 * Ligação esperada: VCC->3V3, GND->G, SDA->GPIO4, SCL->GPIO5, AD0->G (0x68).
 *
 * Estado: COMPILADO (PlatformIO); NÃO GRAVADO nem EXECUTADO em hardware (HV-09).
 * Ver docs/I2C_PROBE_GUIDE.md.
 */
#include <Arduino.h>
#include <Wire.h>

#include "fg_config.h"
#include "fg_mpu6050.h"

namespace {

constexpr const char *PROBE_VERSION = "0.1.0-probe";
constexpr const char *PROBE_BUILD_DATE = "2026-12-17";

constexpr uint8_t MPU_REG_WHO_AM_I = 0x75;
constexpr uint8_t MPU_ADDR_PRIMARY = fg::MPU6050_ADDR;  // 0x68 (AD0 -> GND)
constexpr uint8_t MPU_ADDR_ALT = 0x69;                   // AD0 flutuando/3V3
constexpr uint32_t SAMPLE_INTERVAL_MS = 100;             // 10 Hz
constexpr uint8_t MPU_ADDR_SCAN_FIRST = 0x01;
constexpr uint8_t MPU_ADDR_SCAN_LAST = 0x7F;

uint8_t g_mpuAddr = 0;
bool g_mpuReady = false;

bool writeReg(uint8_t addr, uint8_t reg, uint8_t value) {
  Wire.beginTransmission(addr);
  Wire.write(reg);
  Wire.write(value);
  return Wire.endTransmission() == 0;
}

bool readReg(uint8_t addr, uint8_t reg, uint8_t &out) {
  Wire.beginTransmission(addr);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom(addr, (uint8_t)1) != 1) return false;
  out = (uint8_t)Wire.read();
  return true;
}

int16_t readInt16() {
  const uint8_t hi = (uint8_t)Wire.read();
  const uint8_t lo = (uint8_t)Wire.read();
  return (int16_t)(((uint16_t)hi << 8) | lo);
}

bool readRaw(uint8_t addr, int16_t out[6]) {
  Wire.beginTransmission(addr);
  Wire.write(fg::MPU_REG_ACCEL_XOUT_H);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom(addr, (uint8_t)14) != 14) return false;
  out[0] = readInt16();  // ax
  out[1] = readInt16();  // ay
  out[2] = readInt16();  // az
  (void)readInt16();     // temperatura (não usada)
  out[3] = readInt16();  // gx
  out[4] = readInt16();  // gy
  out[5] = readInt16();  // gz
  return true;
}

void printHeader() {
  Serial.println();
  Serial.println("========================================================");
  Serial.print("FallGuard i2c_probe v");
  Serial.print(PROBE_VERSION);
  Serial.print(" build ");
  Serial.println(PROBE_BUILD_DATE);
  Serial.println("MODO: LIVE (leitura direta do sensor fisico; sem rede/Wi-Fi/segredos)");
  Serial.print("Pinos: SDA=GPIO");
  Serial.print(fg::I2C_SDA_PIN);
  Serial.print(" SCL=GPIO");
  Serial.print(fg::I2C_SCL_PIN);
  Serial.println(" (include/fg_config.h) | baud=115200");
  Serial.println("Ligacao esperada: VCC=3V3, GND=G, SDA=GPIO4, SCL=GPIO5, AD0=G (0x68)");
  Serial.println("========================================================");
}

uint8_t scanI2c() {
  uint8_t found = 0;
  Serial.print("# i2c_scan (0x01..0x7F):");
  for (uint8_t addr = MPU_ADDR_SCAN_FIRST; addr <= MPU_ADDR_SCAN_LAST; addr++) {
    Wire.beginTransmission(addr);
    if (Wire.endTransmission() == 0) {
      Serial.print(" 0x");
      if (addr < 0x10) Serial.print('0');
      Serial.print(addr, HEX);
      found++;
    }
  }
  if (found == 0) Serial.print(" NENHUM");
  Serial.println();
  return found;
}

void logLine(const char *line) {
  Serial.println(line);
  Serial.flush();
  delay(100);  // linhas curtas + pausa: evita perda de bytes no CDC USB
}

void printNoDeviceDiagnosis() {
  logLine("# DIAGNOSTICO: nenhum dispositivo respondeu no I2C.");
  logLine("#  - Confira VCC do MPU-6050 em 3V3 (nunca 5V) e GND comum.");
  logLine("#  - Confira os fios: SDA -> GPIO4, SCL -> GPIO5 (nao trocados).");
  logLine("#  - Confira AD0: GND => 0x68; flutuando/3V3 pode ser 0x69.");
  logLine("#  - Confira o LED de alimentacao do modulo e os pull-ups I2C");
  logLine("#    (modulos GY-521 normalmente ja tem).");
  logLine("#  - GPIO8/GPIO9 nao sao usados (strapping/USB).");
}

void printWhoAmI() {
  uint8_t who = 0;
  if (!readReg(g_mpuAddr, MPU_REG_WHO_AM_I, who)) {
    Serial.println("# mpu_who_am_i: falha ao ler registrador 0x75");
    return;
  }
  Serial.print("# mpu_who_am_i (addr 0x");
  Serial.print(g_mpuAddr, HEX);
  Serial.print(", reg 0x75): 0x");
  if (who < 0x10) Serial.print('0');
  Serial.print(who, HEX);
  Serial.print(" (decimal ");
  Serial.print(who);
  Serial.println(")");
  Serial.println("# Valor apenas informado; nao se assume que clones respondam 0x68.");
}

void setupMpu() {
  if (g_mpuAddr == 0) return;
  // Acorda o sensor e configure ±4 g / ±500 °/s (mesma escala do firmware principal).
  if (!writeReg(g_mpuAddr, fg::MPU_REG_PWR_MGMT_1, 0x00)) {
    Serial.println("# mpu_config: falha ao acordar o sensor (PWR_MGMT_1)");
    return;
  }
  if (!writeReg(g_mpuAddr, fg::MPU_REG_ACCEL_CONFIG, 0x08) ||
      !writeReg(g_mpuAddr, fg::MPU_REG_GYRO_CONFIG, 0x08)) {
    Serial.println("# mpu_config: falha ao configurar faixas (+/-4 g, +/-500 dps)");
    return;
  }
  g_mpuReady = true;
  Serial.println("# mpu_config: ok (+/-4 g, +/-500 dps)");
  Serial.println("# CSV: t_ms,ax_raw,ay_raw,az_raw,gx_raw,gy_raw,gz_raw,ax_g,ay_g,az_g,gx_dps,gy_dps,gz_dps");
}

}  // namespace

void attemptInit() {
  const uint8_t found = scanI2c();
  if (found == 0) {
    printNoDeviceDiagnosis();
    return;
  }

  // Prefere 0x68; aceita 0x69 se AD0 não estiver aterrado.
  uint8_t who = 0;
  if (readReg(MPU_ADDR_PRIMARY, MPU_REG_WHO_AM_I, who)) {
    g_mpuAddr = MPU_ADDR_PRIMARY;
  } else if (readReg(MPU_ADDR_ALT, MPU_REG_WHO_AM_I, who)) {
    g_mpuAddr = MPU_ADDR_ALT;
  } else {
    logLine("# Nenhum MPU-6050 em 0x68 ou 0x69; dispositivo acima nao e o esperado.");
    return;
  }

  printWhoAmI();
  setupMpu();
}

void setup() {
  Serial.begin(115200);
  delay(300);
  printHeader();

  Wire.begin(fg::I2C_SDA_PIN, fg::I2C_SCL_PIN);
  Wire.setClock(100000);
  delay(50);

  attemptInit();
}

void loop() {
  static uint32_t last = 0;
  static bool first = true;
  static uint32_t lastRetry = 0;
  if (!g_mpuReady) {
    // Sem sensor: re-varre o I2C a cada 5 s (útil ao corrigir a fiação com a placa ligada).
    if (lastRetry == 0 || millis() - lastRetry >= 5000) {
      lastRetry = millis();
      attemptInit();
    }
    delay(20);
    return;
  }
  const uint32_t now = millis();
  if (!first && now - last < SAMPLE_INTERVAL_MS) return;
  first = false;
  last = now;

  int16_t raw[6];
  if (!readRaw(g_mpuAddr, raw)) {
    Serial.println("# erro_leitura: falha no I2C durante leitura de 14 bytes");
    return;
  }
  const float ax = raw[0] / fg::MPU_ACCEL_LSB_PER_G;
  const float ay = raw[1] / fg::MPU_ACCEL_LSB_PER_G;
  const float az = raw[2] / fg::MPU_ACCEL_LSB_PER_G;
  const float gx = raw[3] / fg::MPU_GYRO_LSB_PER_DPS;
  const float gy = raw[4] / fg::MPU_GYRO_LSB_PER_DPS;
  const float gz = raw[5] / fg::MPU_GYRO_LSB_PER_DPS;

  Serial.print(now);
  for (uint8_t i = 0; i < 6; i++) {
    Serial.print(',');
    Serial.print(raw[i]);
  }
  Serial.print(',');
  Serial.print(ax, 4);
  Serial.print(',');
  Serial.print(ay, 4);
  Serial.print(',');
  Serial.print(az, 4);
  Serial.print(',');
  Serial.print(gx, 2);
  Serial.print(',');
  Serial.print(gy, 2);
  Serial.print(',');
  Serial.print(gz, 2);
  Serial.println();
}
