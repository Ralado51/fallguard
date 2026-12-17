// FallGuard — configuração de compilação e pinos do firmware ESP32-C3 + MPU-6050.
// ESTADO: NÃO COMPILADO e NÃO TESTADO em hardware (ver firmware/README.md, HV-09).
#pragma once

#include <Arduino.h>

#ifndef FG_FIRMWARE_VERSION
#define FG_FIRMWARE_VERSION "0.2.0-experimental-v1.2"
#endif

// 0 = captura real do MPU-6050 (provenance LIVE); 1 = janela sintética de bancada (SYNTHETIC).
#ifndef FG_BENCH_FIXTURE_MODE
#define FG_BENCH_FIXTURE_MODE 0
#endif

namespace fg {

// Pinos da placa ESP32-C3 DevKitM-1. GPIO8/GPIO9 são de strapping/USB e NÃO são usados.
constexpr uint8_t I2C_SDA_PIN = 4;
constexpr uint8_t I2C_SCL_PIN = 5;
constexpr uint8_t BTN_HELP_PIN = 6;
constexpr uint8_t BTN_OK_PIN = 7;
constexpr uint8_t BUZZER_PIN = 10;

static_assert(I2C_SDA_PIN != 8 && I2C_SDA_PIN != 9, "GPIO8/9 proibidos (strapping/USB)");
static_assert(I2C_SCL_PIN != 8 && I2C_SCL_PIN != 9, "GPIO8/9 proibidos (strapping/USB)");
static_assert(BTN_HELP_PIN != 8 && BTN_HELP_PIN != 9, "GPIO8/9 proibidos (strapping/USB)");
static_assert(BTN_OK_PIN != 8 && BTN_OK_PIN != 9, "GPIO8/9 proibidos (strapping/USB)");
static_assert(BUZZER_PIN != 8 && BUZZER_PIN != 9, "GPIO8/9 proibidos (strapping/USB)");

constexpr uint8_t MPU6050_ADDR = 0x68;

// Janela e limiares de ENGENHARIA (não clínicos, não calibrados).
constexpr uint32_t WINDOW_MS = 1500;
constexpr uint32_t SAMPLE_INTERVAL_MS = 20;  // alvo ~50 Hz
constexpr int MAX_WINDOW_SAMPLES = 96;       // ~1,9 s a 50 Hz (margem acima da janela)
constexpr float IMPACT_PEAK_G = 2.5f;
constexpr float FREE_FALL_G = 0.3f;
constexpr float STILL_BAND_G = 0.15f;
constexpr uint32_t HEARTBEAT_INTERVAL_MS = 2000;

constexpr const char *DEVICE_KIND = "ESP32_C3_MPU6050";
constexpr const char *DEFAULT_BODY_POSITION = "TRUNK";
constexpr const char *DETECTOR_VERSION = "imu-rules-v1";
constexpr const char *RULE_VERSION = "imu-rules-v1";

}  // namespace fg
