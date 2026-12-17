// FallGuard — driver mínimo do MPU-6050 por I2C (endereço 0x68, SDA GPIO4, SCL GPIO5).
// ESTADO: NÃO COMPILADO e NÃO TESTADO em hardware (ver firmware/README.md, HV-09).
#pragma once

#include <Arduino.h>
#include <Wire.h>

#include "fg_config.h"

namespace fg {

constexpr uint8_t MPU_REG_WHO_AM_I = 0x75;
constexpr uint8_t MPU_REG_PWR_MGMT_1 = 0x6B;
constexpr uint8_t MPU_REG_ACCEL_CONFIG = 0x1C;
constexpr uint8_t MPU_REG_GYRO_CONFIG = 0x1B;
constexpr uint8_t MPU_REG_ACCEL_XOUT_H = 0x3B;
constexpr float MPU_ACCEL_LSB_PER_G = 8192.0f;  // ±4 g
constexpr float MPU_GYRO_LSB_PER_DPS = 65.5f;   // ±500 °/s

struct ImuSample {
  float ax, ay, az;  // g
  float gx, gy, gz;  // °/s
  uint32_t tMs;
};

class Mpu6050 {
 public:
  // Inicializa o barramento I2C nos pinos declarados (nunca GPIO8/9) e acorda o sensor.
  bool begin(uint8_t sdaPin = I2C_SDA_PIN, uint8_t sclPin = I2C_SCL_PIN) {
    Wire.begin(sdaPin, sclPin);
    Wire.setClock(400000);
    // Lê o WHO_AM_I (0x75) só para registro/identificação; NÃO rejeita valores diferentes
    // de 0x68 (módulos vendidos como MPU-6050 podem responder 0x70, ex.: MPU-6500).
    whoAmI_ = 0;
    Wire.beginTransmission(MPU6050_ADDR);
    Wire.write(MPU_REG_WHO_AM_I);
    if (Wire.endTransmission(false) == 0 && Wire.requestFrom((uint8_t)MPU6050_ADDR, (uint8_t)1) == 1) {
      whoAmI_ = (uint8_t)Wire.read();
    }
    if (!writeReg(MPU_REG_PWR_MGMT_1, 0x00)) return false;    // acorda o sensor
    if (!writeReg(MPU_REG_ACCEL_CONFIG, 0x08)) return false;  // ±4 g
    if (!writeReg(MPU_REG_GYRO_CONFIG, 0x08)) return false;   // ±500 °/s
    ready_ = true;
    return true;
  }

  bool ready() const { return ready_; }

  // Valor lido do registrador WHO_AM_I (0x75); 0 se a leitura falhou.
  uint8_t whoAmI() const { return whoAmI_; }

  bool read(ImuSample &out) {
    if (!ready_) return false;
    Wire.beginTransmission(MPU6050_ADDR);
    Wire.write(MPU_REG_ACCEL_XOUT_H);
    if (Wire.endTransmission(false) != 0) return false;
    if (Wire.requestFrom((uint8_t)MPU6050_ADDR, (uint8_t)14) != 14) return false;

    const int16_t ax = readInt16();
    const int16_t ay = readInt16();
    const int16_t az = readInt16();
    (void)readInt16();  // temperatura
    const int16_t gx = readInt16();
    const int16_t gy = readInt16();
    const int16_t gz = readInt16();

    out.ax = ax / MPU_ACCEL_LSB_PER_G;
    out.ay = ay / MPU_ACCEL_LSB_PER_G;
    out.az = az / MPU_ACCEL_LSB_PER_G;
    out.gx = gx / MPU_GYRO_LSB_PER_DPS;
    out.gy = gy / MPU_GYRO_LSB_PER_DPS;
    out.gz = gz / MPU_GYRO_LSB_PER_DPS;
    out.tMs = millis();
    return true;
  }

 private:
  bool ready_ = false;
  uint8_t whoAmI_ = 0;

  bool writeReg(uint8_t reg, uint8_t value) {
    Wire.beginTransmission(MPU6050_ADDR);
    Wire.write(reg);
    Wire.write(value);
    return Wire.endTransmission() == 0;
  }

  static int16_t readInt16() {
    const uint8_t hi = (uint8_t)Wire.read();
    const uint8_t lo = (uint8_t)Wire.read();
    return (int16_t)(((uint16_t)hi << 8) | lo);
  }
};

}  // namespace fg
