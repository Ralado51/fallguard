/**
 * FallGuard — diagnóstico I2C de bancada (ESP32-C3 Super Mini), ambiente isolado
 * `esp32c3_i2c_diag`. NÃO faz parte do firmware principal; sem Wi-Fi, rede ou segredos.
 *
 * 1) Mapa de nível dos GPIOs expostos (0,1,2,3,4,5,6,7,10,20,21; ignora 8, 9 e USB):
 *    INPUT sem pull-up e INPUT_PULLDOWN. Nível alto com pulldown indica pull-up externo
 *    (ex.: pull-ups do GY-521 no pino ligado ao módulo alimentado).
 * 2) Varredura de todos os pares (SDA,SCL) nas duas ordens, procurando 0x68/0x69.
 * 3) Resumo curto.
 *
 * Saída rotulada DIAG/LIVE (leitura direta do hardware). Ver docs/I2C_PROBE_GUIDE.md.
 */
#include <Arduino.h>
#include <Wire.h>

#include "fg_config.h"

namespace {

constexpr const char *DIAG_VERSION = "0.1.0-diag";
constexpr const char *DIAG_BUILD_DATE = "2026-12-17";

constexpr uint8_t PINS[] = {0, 1, 2, 3, 4, 5, 6, 7, 10, 20, 21};
constexpr uint8_t PIN_COUNT = sizeof(PINS) / sizeof(PINS[0]);
constexpr uint8_t MPU_ADDR_PRIMARY = fg::MPU6050_ADDR;  // 0x68
constexpr uint8_t MPU_ADDR_ALT = 0x69;
constexpr uint8_t MPU_REG_WHO_AM_I = 0x75;

uint8_t g_pullupPins[PIN_COUNT];
uint8_t g_pullupCount = 0;

void logLine(const char *line) {
  Serial.println(line);
  Serial.flush();
  delay(60);  // linhas curtas + pausa: evita perda de bytes no CDC USB
}

void printHeader() {
  logLine("");
  logLine("========================================================");
  char buf[64];
  snprintf(buf, sizeof(buf), "FallGuard i2c_diag v%s build %s", DIAG_VERSION, DIAG_BUILD_DATE);
  logLine(buf);
  logLine("MODO: DIAG/LIVE (hardware direto; sem rede/Wi-Fi/segredos)");
  logLine("GPIOs testados: 0,1,2,3,4,5,6,7,10,20,21 (8,9 e USB ignorados)");
  logLine("========================================================");
}

bool readReg(uint8_t addr, uint8_t reg, uint8_t &out) {
  Wire.beginTransmission(addr);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom(addr, (uint8_t)1) != 1) return false;
  out = (uint8_t)Wire.read();
  return true;
}

void pinMap() {
  g_pullupCount = 0;
  logLine("# PINMAP (nopull=INPUT, pd=INPUT_PULLDOWN):");
  for (uint8_t i = 0; i < PIN_COUNT; i++) {
    const uint8_t pin = PINS[i];
    pinMode(pin, INPUT);
    delay(5);
    const int nopull = digitalRead(pin);
    pinMode(pin, INPUT_PULLDOWN);
    delay(5);
    const int pd = digitalRead(pin);
    pinMode(pin, INPUT);

    char buf[72];
    snprintf(buf, sizeof(buf), "# PIN gpio=%u nopull=%d pulldown=%d%s", pin, nopull, pd,
             (nopull == 1 && pd == 1) ? " PULLUP_EXTERNO" : "");
    logLine(buf);
    if (nopull == 1 && pd == 1) {
      g_pullupPins[g_pullupCount++] = pin;
    }
  }
}

void pairScan() {
  uint8_t foundPairs = 0;
  uint16_t tried = 0;
  logLine("# PAIRSCAN (SDA,SCL nas duas ordens; addr 0x68 e 0x69):");
  for (uint8_t i = 0; i < PIN_COUNT; i++) {
    for (uint8_t j = 0; j < PIN_COUNT; j++) {
      if (i == j) continue;
      const uint8_t sda = PINS[i];
      const uint8_t scl = PINS[j];
      tried++;
      Wire.end();
      Wire.begin(sda, scl);
      Wire.setClock(100000);
      Wire.setTimeOut(20);

      const uint8_t addrs[2] = {MPU_ADDR_PRIMARY, MPU_ADDR_ALT};
      for (uint8_t k = 0; k < 2; k++) {
        const uint8_t addr = addrs[k];
        Wire.beginTransmission(addr);
        if (Wire.endTransmission() == 0) {
          foundPairs++;
          uint8_t who = 0;
          const bool whoOk = readReg(addr, MPU_REG_WHO_AM_I, who);
          char buf[96];
          if (whoOk) {
            snprintf(buf, sizeof(buf),
                     "# PAIR sda=%u scl=%u addr=0x%02X RESPONDEU who_am_i=0x%02X", sda, scl,
                     addr, who);
          } else {
            snprintf(buf, sizeof(buf),
                     "# PAIR sda=%u scl=%u addr=0x%02X RESPONDEU who_am_i=falha", sda, scl,
                     addr);
          }
          logLine(buf);
        }
      }
      Wire.end();
      pinMode(sda, INPUT);
      pinMode(scl, INPUT);
    }
  }
  char buf[72];
  snprintf(buf, sizeof(buf), "# PAIRSCAN fim: pares_testados=%u respostas=%u", tried,
           foundPairs);
  logLine(buf);
  if (foundPairs == 0) {
    logLine("# PAIRSCAN: nenhum par respondeu em 0x68 ou 0x69.");
  }
}

void printSummary() {
  logLine("# RESUMO:");
  char buf[96];
  if (g_pullupCount == 0) {
    logLine("#  pull-up externo: nenhum pino com nivel 1 em INPUT_PULLDOWN");
  } else {
    snprintf(buf, sizeof(buf), "#  pull-up externo (%u): GPIO", g_pullupCount);
    String line(buf);
    for (uint8_t i = 0; i < g_pullupCount; i++) {
      if (i > 0) line += ",";
      line += String(g_pullupPins[i]);
    }
    logLine(line.c_str());
  }
  logLine("#  varredura de pares: ver linhas PAIR acima (respostas em 0x68/0x69)");
}

}  // namespace

void setup() {
  Serial.begin(115200);
  delay(300);
  printHeader();
  pinMap();
  pairScan();
  printSummary();
}

void loop() {
  static uint32_t last = 0;
  if (last == 0 || millis() - last >= 10000) {
    last = millis();
    logLine("# (repetindo resumo; reinicie a placa para nova varredura)");
    printSummary();
  }
  delay(50);
}
