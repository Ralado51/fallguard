/*
 * FallGuard — firmware EXPERIMENTAL (ESP32-C3 + MPU-6050)
 *
 * ESTADO: ESQUELETO NÃO COMPILADO E NÃO TESTADO EM HARDWARE.
 * Nada aqui deve ser apresentado como funcionando. A placa física e o firmware não foram
 * validados; o contrato alvo é contracts/imu-evidence.v1.json (envelope LIVE/POSSIBLE_IMPACT).
 *
 * Ligações (README.md):
 *   MPU-6050: VCC=3V3, GND, SDA=GPIO4, SCL=GPIO5, AD0=GND (endereço 0x68)
 *   Botão "pedir ajuda": GPIO6 -> GND (INPUT_PULLUP)
 *   Botão "estou bem":   GPIO7 -> GND (INPUT_PULLUP)
 *   Buzzer passivo:      GPIO10 -> buzzer -> GND (via transistor/resistor conforme o módulo)
 *   Evitar GPIO8/GPIO9 (strapping/USB da placa).
 *
 * Funcionalidades esboçadas:
 *  - leitura do MPU-6050 por I2C (0x68), janela de 1,5 s a ~50 Hz;
 *  - cálculo local das features do contrato (acelerômetro em g, giroscópio em °/s);
 *  - sincronização NTP -> clock_state SYNCED/UNSYNCED;
 *  - POST HTTPS /v1/evidence com validação de certificado (setCACert) e event_id idempotente;
 *  - heartbeat a cada 2 s para /v1/coverage/heartbeat;
 *  - dois botões (pedido manual de ajuda e "estou bem") e buzzer.
 *
 * Limiares abaixo são de ENGENHARIA para o esqueleto, não clínicos e não calibrados.
 */
#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <Wire.h>
#include <time.h>
#include <math.h>

// Segredos ficam em secrets.h (fora do Git). Sem ele, compila com os nomes vazios do exemplo
// e o envio HTTPS fica bloqueado (FG_API_BASE/FG_ROOT_CA_PEM vazios).
#if __has_include("secrets.h")
#include "secrets.h"
#else
#include "secrets.example.h"
#endif

#define FG_I2C_SDA 4
#define FG_I2C_SCL 5
#define FG_BTN_HELP 6
#define FG_BTN_OK 7
#define FG_BUZZER 10

#define MPU6050_ADDR 0x68
#define REG_PWR_MGMT_1 0x6B
#define REG_ACCEL_CONFIG 0x1C
#define REG_GYRO_CONFIG 0x1B
#define REG_ACCEL_XOUT_H 0x3B

// Escalas: acelerômetro ±4 g (8192 LSB/g), giroscópio ±500 °/s (65.5 LSB/(°/s)).
static const float ACCEL_LSB_PER_G = 8192.0f;
static const float GYRO_LSB_PER_DPS = 65.5f;

// Janela e limiares de ENGENHARIA (não clínicos, não calibrados).
static const uint32_t WINDOW_MS = 1500;
static const uint32_t SAMPLE_INTERVAL_MS = 20;  // ~50 Hz
static const float IMPACT_PEAK_G = 2.5f;
static const float FREE_FALL_G = 0.3f;
static const float STILL_BAND_G = 0.15f;
static const uint32_t HEARTBEAT_INTERVAL_MS = 2000;

static String bootId;
static uint32_t eventSeq = 0;
static uint32_t heartbeatSeq = 0;
static String lastIncidentId = "";
static String lastResponseBody = "";
static bool timeSynced = false;
static uint32_t lastHeartbeatMs = 0;
static uint32_t lastButtonMs = 0;

struct Sample {
  float ax, ay, az;  // g
  float gx, gy, gz;  // °/s
  uint32_t tMs;
};

struct WindowFeatures {
  float windowS;
  float sampleRateHz;
  float peakAccelG;
  float freeFallS;
  float postImpactStillS;
  float orientationChangeDeg;
  bool candidate;
};

static void buzzerBeep(uint16_t freq, uint16_t ms) {
  tone(FG_BUZZER, freq, ms);
}

static bool mpuInit() {
  Wire.begin(FG_I2C_SDA, FG_I2C_SCL);
  Wire.beginTransmission(MPU6050_ADDR);
  Wire.write(REG_PWR_MGMT_1);
  Wire.write(0x00);  // acorda o sensor
  if (Wire.endTransmission() != 0) return false;
  Wire.beginTransmission(MPU6050_ADDR);
  Wire.write(REG_ACCEL_CONFIG);
  Wire.write(0x08);  // ±4 g
  Wire.endTransmission();
  Wire.beginTransmission(MPU6050_ADDR);
  Wire.write(REG_GYRO_CONFIG);
  Wire.write(0x08);  // ±500 °/s
  Wire.endTransmission();
  return true;
}

static bool mpuRead(Sample &s) {
  Wire.beginTransmission(MPU6050_ADDR);
  Wire.write(REG_ACCEL_XOUT_H);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom((uint8_t)MPU6050_ADDR, (uint8_t)14) != 14) return false;
  auto rd = []() -> int16_t { return (int16_t)((Wire.read() << 8) | Wire.read()); };
  int16_t ax = rd(), ay = rd(), az = rd(), temp = rd(), gx = rd(), gy = rd(), gz = rd();
  (void)temp;
  s.ax = ax / ACCEL_LSB_PER_G;
  s.ay = ay / ACCEL_LSB_PER_G;
  s.az = az / ACCEL_LSB_PER_G;
  s.gx = gx / GYRO_LSB_PER_DPS;
  s.gy = gy / GYRO_LSB_PER_DPS;
  s.gz = gz / GYRO_LSB_PER_DPS;
  s.tMs = millis();
  return true;
}

static float mag(float x, float y, float z) { return sqrtf(x * x + y * y + z * z); }

static float angleBetweenDeg(float ax1, float ay1, float az1, float ax2, float ay2, float az2) {
  float m1 = mag(ax1, ay1, az1), m2 = mag(ax2, ay2, az2);
  if (m1 < 1e-3f || m2 < 1e-3f) return 0.0f;
  float c = (ax1 * ax2 + ay1 * ay2 + az1 * az2) / (m1 * m2);
  if (c > 1.0f) c = 1.0f;
  if (c < -1.0f) c = -1.0f;
  return acosf(c) * 180.0f / PI;
}

// Coleta uma janela e calcula as features do contrato (heurística local, NÃO validada).
static bool collectWindow(WindowFeatures &out) {
  const int maxN = (int)(WINDOW_MS / SAMPLE_INTERVAL_MS) + 8;
  static Sample samples[128];
  int n = 0;
  uint32_t start = millis();
  while (millis() - start < WINDOW_MS && n < maxN) {
    Sample s;
    if (mpuRead(s)) samples[n++] = s;
    delay(SAMPLE_INTERVAL_MS);
  }
  if (n < 10) return false;

  float peak = 0.0f;
  int peakIdx = 0;
  uint32_t freeFallMs = 0;
  for (int i = 0; i < n; i++) {
    float m = mag(samples[i].ax, samples[i].ay, samples[i].az);
    if (m > peak) { peak = m; peakIdx = i; }
    if (m < FREE_FALL_G && i > 0) freeFallMs += samples[i].tMs - samples[i - 1].tMs;
  }
  // Recuperação: após o pico, tempo em que a magnitude permanece perto de 1 g.
  uint32_t stillMs = 0;
  for (int i = peakIdx + 1; i < n; i++) {
    float m = mag(samples[i].ax, samples[i].ay, samples[i].az);
    if (fabsf(m - 1.0f) <= STILL_BAND_G) stillMs += samples[i].tMs - samples[i - 1].tMs;
  }
  uint32_t durationMs = samples[n - 1].tMs - samples[0].tMs;
  out.windowS = durationMs / 1000.0f;
  out.sampleRateHz = (durationMs > 0) ? (n - 1) * 1000.0f / durationMs : 0.0f;
  out.peakAccelG = peak;
  out.freeFallS = freeFallMs / 1000.0f;
  out.postImpactStillS = stillMs / 1000.0f;
  // Mudança de orientação: média inicial vs. média final da gravidade.
  int k = n / 4;
  if (k < 1) k = 1;
  float ax1 = 0, ay1 = 0, az1 = 0, ax2 = 0, ay2 = 0, az2 = 0;
  for (int i = 0; i < k; i++) { ax1 += samples[i].ax; ay1 += samples[i].ay; az1 += samples[i].az; }
  for (int i = n - k; i < n; i++) { ax2 += samples[i].ax; ay2 += samples[i].ay; az2 += samples[i].az; }
  out.orientationChangeDeg = angleBetweenDeg(ax1 / k, ay1 / k, az1 / k, ax2 / k, ay2 / k, az2 / k);
  out.candidate = peak >= IMPACT_PEAK_G;
  return true;
}

static String isoTimestamp() {
  time_t now = time(nullptr);
  struct tm t;
  gmtime_r(&now, &t);
  char buf[32];
  strftime(buf, sizeof(buf), "%Y-%m-%dT%H:%M:%SZ", &t);
  return String(buf);
}

// POST HTTPS com validação de certificado (âncora FG_ROOT_CA_PEM obrigatória).
static int httpsPostJson(const String &path, const String &body) {
  if (String(FG_API_BASE).length() == 0 || String(FG_ROOT_CA_PEM).length() == 0) {
    Serial.println("[fg] config ausente (FG_API_BASE/FG_ROOT_CA_PEM); envio bloqueado");
    return -1;
  }
  WiFiClientSecure client;
  client.setCACert(FG_ROOT_CA_PEM);
  HTTPClient http;
  if (!http.begin(client, String(FG_API_BASE) + path)) return -1;
  http.addHeader("Content-Type", "application/json");
  http.addHeader("Authorization", String("Bearer ") + FG_SESSION_TOKEN);
  int code = http.POST((uint8_t *)body.c_str(), body.length());
  lastResponseBody = (code > 0) ? http.getString() : "";
  http.end();
  return code;
}

static void syncClock() {
  configTime(0, 0, "pool.ntp.org", "time.google.com");
  time_t now = time(nullptr);
  timeSynced = (now > 1700000000);
}

static String extractIncidentId(const String &resp) {
  // Extração mínima sem dependência de JSON: procura "incident_id":"inc-...
  int i = resp.indexOf("\"incident_id\":\"");
  if (i < 0) return "";
  i += 16;
  int j = resp.indexOf('"', i);
  if (j < 0) return "";
  return resp.substring(i, j);
}

static void sendHeartbeat() {
  String streamId = String("imu-") + bootId;
  String body = String("{\"schema_version\":\"1.0\",\"modality\":\"IMU\",\"input_mode\":\"LIVE\",") +
                "\"source_id\":\"" + FG_SOURCE_ID + "\",\"stream_id\":\"" + streamId + "\"," +
                "\"sent_at\":\"" + isoTimestamp() + "\",\"sequence\":" + String(heartbeatSeq++) + "," +
                "\"active\":true,\"quality\":{\"state\":\"VALID\",\"reasons\":[]}}";
  httpsPostJson("/v1/coverage/heartbeat", body);
}

static void sendEvidence(const WindowFeatures &w) {
  eventSeq++;
  String eventId = String("evt-imu-") + bootId + "-" + String(eventSeq);
  String clockState = timeSynced ? "SYNCED" : "UNSYNCED";
  String body = String("{\"schema_version\":\"1.0\",") +
                "\"event_id\":\"" + eventId + "\"," +
                "\"session_id\":\"" + FG_SESSION_ID + "\"," +
                "\"subject_ref\":\"" + FG_SUBJECT_REF + "\"," +
                "\"source\":\"IMU\",\"input_mode\":\"LIVE\"," +
                "\"source_id\":\"" + FG_SOURCE_ID + "\"," +
                "\"observed_at\":\"" + isoTimestamp() + "\"," +
                "\"sequence\":" + String(eventSeq) + "," +
                "\"quality\":{\"state\":\"VALID\",\"reasons\":[]}," +
                "\"kind\":\"POSSIBLE_IMPACT\"," +
                "\"features\":{" +
                "\"boot_id\":\"" + bootId + "\"," +
                "\"clock_state\":\"" + clockState + "\"," +
                "\"window_s\":" + String(w.windowS, 3) + "," +
                "\"sample_rate_hz\":" + String(w.sampleRateHz, 2) + "," +
                "\"accel_unit\":\"g\"," +
                "\"peak_accel_g\":" + String(w.peakAccelG, 3) + "," +
                "\"free_fall_s\":" + String(w.freeFallS, 3) + "," +
                "\"post_impact_still_s\":" + String(w.postImpactStillS, 3) + "," +
                "\"orientation_change_deg\":" + String(w.orientationChangeDeg, 2) + "}," +
                "\"detector_version\":\"imu-rules-v1\"," +
                "\"provenance_ref\":\"live-imu-wearable-v1\"}";
  int code = httpsPostJson("/v1/evidence", body);
  Serial.printf("[fg] evidence HTTP %d\n", code);
  if (code == 201 || code == 200) {
    // Duplicata (200) é idempotente; guarda o incident_id para o botão "estou bem".
    String id = extractIncidentId(lastResponseBody);
    if (id.length() > 0) lastIncidentId = id;
  }
}

static void requestHelp() {
  String body = "{\"reason\":\"firmware_botao_ajuda\"}";
  int code = httpsPostJson("/v1/incidents/manual", body);
  Serial.printf("[fg] manual help HTTP %d\n", code);
  buzzerBeep(880, 120);
}

static void reportOk() {
  if (lastIncidentId.length() == 0) {
    Serial.println("[fg] 'estou bem' sem incidente conhecido");
    return;
  }
  String body = "{\"response\":\"ok\"}";
  String path = String("/v1/incidents/") + lastIncidentId + "/check-in";
  int code = httpsPostJson(path, body);
  Serial.printf("[fg] check-in HTTP %d\n", code);
}

void setup() {
  Serial.begin(115200);
  pinMode(FG_BTN_HELP, INPUT_PULLUP);
  pinMode(FG_BTN_OK, INPUT_PULLUP);
  pinMode(FG_BUZZER, OUTPUT);
  randomSeed(esp_random());
  bootId = String((uint32_t)esp_random(), HEX) + String((uint32_t)esp_random(), HEX);

  if (!mpuInit()) Serial.println("[fg] MPU-6050 não respondeu em 0x68 (verificar ligação)");
  WiFi.begin(FG_WIFI_SSID, FG_WIFI_PASS);
  uint32_t t0 = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - t0 < 15000) delay(250);
  if (WiFi.status() == WL_CONNECTED) {
    syncClock();
    Serial.printf("[fg] Wi-Fi ok; clock_state=%s\n", timeSynced ? "SYNCED" : "UNSYNCED");
  } else {
    Serial.println("[fg] Wi-Fi indisponível; operação local apenas");
  }
}

void loop() {
  // Heartbeat a cada 2 s (cobertura IMU), mesmo sem evento.
  if (millis() - lastHeartbeatMs >= HEARTBEAT_INTERVAL_MS) {
    lastHeartbeatMs = millis();
    if (WiFi.status() == WL_CONNECTED) sendHeartbeat();
  }

  // Botões com debounce simples.
  if (millis() - lastButtonMs > 200) {
    if (digitalRead(FG_BTN_HELP) == LOW) {
      lastButtonMs = millis();
      requestHelp();
    } else if (digitalRead(FG_BTN_OK) == LOW) {
      lastButtonMs = millis();
      reportOk();
    }
  }

  // Janela de análise; só envia evidência candidata (heurística local, não validada).
  WindowFeatures w;
  if (collectWindow(w)) {
    if (w.candidate) {
      if (!timeSynced && WiFi.status() == WL_CONNECTED) syncClock();
      if (WiFi.status() == WL_CONNECTED) {
        sendEvidence(w);
        buzzerBeep(660, 80);
      }
    }
  }
}
