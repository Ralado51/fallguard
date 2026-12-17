/*
 * FallGuard — firmware EXPERIMENTAL (ESP32-C3 + MPU-6050), contrato envelope v2 (v1.2).
 *
 * ESTADO: NÃO COMPILADO e NÃO TESTADO EM HARDWARE.
 * Nada aqui deve ser apresentado como funcionando. A placa física e o firmware não foram
 * validados; validação em bancada = HV-09 (ver firmware/README.md).
 *
 * Contratos alvo:
 *   - contracts/v1.2/evidence-envelope.v2.json (schema_version "2.0") -> POST /v1/v2/evidence
 *   - contracts/v1.2/heartbeat.v2.json (schema_version "2.0") -> POST /v1/v2/coverage/heartbeat
 *   device_kind = "ESP32_C3_MPU6050", body_position = "TRUNK", source = "IMU",
 *   capabilities = ACCEL + GYRO, clock_state/clock_sync via NTP, provenance LIVE somente em
 *   captura real do MPU-6050; build de bancada (-DFG_BENCH_FIXTURE_MODE=1) gera janela
 *   SINTÉTICA e rotula input_mode/provenance como SYNTHETIC.
 *   hardware_verified permanece false até aprovação do PO após HV-09.
 *
 * Ligações (README.md):
 *   MPU-6050: VCC=3V3, GND, SDA=GPIO4, SCL=GPIO5, AD0=GND (endereço 0x68)
 *   Botão "pedir ajuda": GPIO6 -> GND (INPUT_PULLUP)
 *   Botão "estou bem":   GPIO7 -> GND (INPUT_PULLUP)
 *   Buzzer passivo:      GPIO10 -> buzzer -> GND (via transistor/resistor conforme o módulo)
 *   GPIO8/GPIO9 NÃO são usados (strapping/USB da placa ESP32-C3).
 *
 * Limiares abaixo são de ENGENHARIA para o esqueleto, não clínicos e não calibrados.
 */
#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <time.h>
#include <math.h>

// Segredos ficam em secrets.h (fora do Git; ver .gitignore). Sem ele, compila com o modelo
// secrets.h.example (valores vazios) e o envio HTTPS fica bloqueado.
#if __has_include("secrets.h")
#include "secrets.h"
#else
#include "secrets.h.example"
#endif

#include "fg_config.h"
#include "fg_envelope.h"
#include "fg_mpu6050.h"

#ifndef FG_DEVICE_ID
#define FG_DEVICE_ID "esp32c3-unnamed"
#endif
#ifndef FG_BODY_POSITION
#define FG_BODY_POSITION "TRUNK"
#endif

using namespace fg;

// Cooldown entre envios de evidência (evita inundar a API em bancada).
static const uint32_t EVENT_COOLDOWN_MS = 5000;
static const uint32_t NTP_RETRY_MS = 30000;
static const uint32_t WIFI_RETRY_MS = 10000;

static Mpu6050 mpu;
static bool mpuReady = false;
static String bootId;
static uint32_t eventSeq = 0;
static uint32_t heartbeatSeq = 0;
static String lastIncidentId = "";
static String lastResponseBody = "";
static bool ntpSynced = false;
static String ntpSyncedAtIso = "";
static uint32_t lastHeartbeatMs = 0;
static uint32_t lastNtpConfigMs = 0;
static uint32_t lastWifiAttemptMs = 0;
static uint32_t lastSampleMs = 0;
static uint32_t windowStartMs = 0;
static uint32_t lastEventSentMs = 0;
static uint32_t lastButtonMs = 0;
static bool buttonPrevHelp = false;
static bool buttonPrevOk = false;
static ImuSample samples[MAX_WINDOW_SAMPLES];
static int sampleCount = 0;
static float lastEffectiveHz = NAN;  // última taxa efetiva medida em janela válida (NaN = sem medida)

struct WindowFeatures {
  bool ok = false;
  float windowS = 0.0f;
  float sampleRateHz = 0.0f;
  float peakAccelG = 0.0f;
  float freeFallS = 0.0f;
  float postImpactStillS = 0.0f;
  float orientationChangeDeg = 0.0f;
  bool candidate = false;
};

static void buzzerBeep(uint16_t freq, uint16_t ms) {
  tone(BUZZER_PIN, freq, ms);
}

static float mag3(float x, float y, float z) { return sqrtf(x * x + y * y + z * z); }

static float angleBetweenDeg(float ax1, float ay1, float az1, float ax2, float ay2, float az2) {
  const float m1 = mag3(ax1, ay1, az1), m2 = mag3(ax2, ay2, az2);
  if (m1 < 1e-3f || m2 < 1e-3f) return 0.0f;
  float c = (ax1 * ax2 + ay1 * ay2 + az1 * az2) / (m1 * m2);
  if (c > 1.0f) c = 1.0f;
  if (c < -1.0f) c = -1.0f;
  return acosf(c) * 180.0f / PI;
}

// Tempo ISO-8601 UTC a partir do relógio do sistema (sincronizado por NTP ou epoch).
static String isoTimestamp() {
  time_t now = time(nullptr);
  struct tm t;
  gmtime_r(&now, &t);
  char buf[32];
  strftime(buf, sizeof(buf), "%Y-%m-%dT%H:%M:%SZ", &t);
  return String(buf);
}

static void pollClock() {
  const time_t now = time(nullptr);
  if (now > 1700000000) {
    if (!ntpSynced) {
      ntpSynced = true;
      ntpSyncedAtIso = isoTimestamp();
      Serial.printf("[fg] NTP sincronizado; clock_state=SYNCED at=%s\n", ntpSyncedAtIso.c_str());
    }
  } else {
    ntpSynced = false;
  }
}

static void startClockSync() {
  configTime(0, 0, "pool.ntp.org", "time.google.com");
  lastNtpConfigMs = millis();
}

static void waitForClock(uint32_t timeoutMs) {
  const uint32_t t0 = millis();
  while (millis() - t0 < timeoutMs) {
    pollClock();
    if (ntpSynced) return;
    delay(100);
  }
  pollClock();
}

// POST HTTPS com validação de certificado obrigatória (setCACert). NUNCA usa setInsecure().
static int httpsPostJson(const String &path, const String &body) {
  const String base = String(FG_API_BASE);
  if (base.length() == 0 || String(FG_ROOT_CA_PEM).length() == 0) {
    Serial.println("[fg] config ausente (FG_API_BASE/FG_ROOT_CA_PEM); envio bloqueado");
    return -1;
  }
  if (!base.startsWith("https://")) {
    Serial.println("[fg] FG_API_BASE precisa ser https://; envio bloqueado");
    return -1;
  }
  if (WiFi.status() != WL_CONNECTED) return -1;

  WiFiClientSecure client;
  client.setCACert(FG_ROOT_CA_PEM);  // validação de certificado; sem setInsecure()
  HTTPClient http;
  http.setTimeout(5000);
  if (!http.begin(client, base + path)) return -1;
  http.addHeader("Content-Type", "application/json");
  http.addHeader("Authorization", String("Bearer ") + FG_SESSION_TOKEN);
  const int code = http.POST((uint8_t *)body.c_str(), body.length());
  lastResponseBody = (code > 0) ? http.getString() : "";
  http.end();
  return code;
}

static String extractIncidentId(const String &resp) {
  // Extração mínima sem dependência de JSON: procura "incident_id":"inc-...
  int i = resp.indexOf("\"incident_id\":\"");
  if (i < 0) return "";
  i += 16;
  const int j = resp.indexOf('"', i);
  if (j < 0) return "";
  return resp.substring(i, j);
}

static void heartbeatQuality(String &state, String &reasonsJson) {
  if (FG_BENCH_FIXTURE_MODE) {
    // Contrato heartbeat v2: VALID exige reasons vazio; janela sintética não é sensor real.
    state = "DEGRADED";
    reasonsJson = "[\"synthetic_fixture_mode\"]";
  } else if (!mpuReady) {
    state = "INVALID";
    reasonsJson = "[\"mpu6050_not_detected\"]";
  } else {
    state = "VALID";
    reasonsJson = "[]";
  }
}

static void sendHeartbeat() {
  const bool bench = FG_BENCH_FIXTURE_MODE != 0;
  String qualityState, qualityReasons;
  heartbeatQuality(qualityState, qualityReasons);
  const String bodyPosition = String(FG_BODY_POSITION).length() > 0 ? String(FG_BODY_POSITION)
                                                                    : String(DEFAULT_BODY_POSITION);
  HeartbeatV2Input hb;
  hb.sessionId = FG_SESSION_ID;
  hb.deviceId = FG_DEVICE_ID;
  hb.deviceKind = DEVICE_KIND;
  hb.bodyPosition = bodyPosition;
  hb.accelAvailable = bench ? true : mpuReady;
  hb.gyroAvailable = bench ? true : mpuReady;
  hb.samplingEffectiveHz = lastEffectiveHz;
  hb.clockState = ntpSynced ? "SYNCED" : "UNSYNCED";
  hb.sentAt = isoTimestamp();
  hb.sequence = heartbeatSeq++;
  hb.active = true;
  hb.qualityState = qualityState;
  hb.qualityReasonsJson = qualityReasons;
  const String body = buildHeartbeatV2(hb);
  if (body.length() == 0) {
    Serial.println("[fg] heartbeat v2 rejeitado localmente (contrato)");
    return;
  }
  const int code = httpsPostJson("/v1/v2/coverage/heartbeat", body);
  if (code != 200) Serial.printf("[fg] heartbeat v2 HTTP %d\n", code);
}

// Calcula as features do detector v1 sobre a janela coletada (heurística local, NÃO validada).
static WindowFeatures computeWindowFeatures(const ImuSample *buf, int n) {
  WindowFeatures out;
  if (n < 10) return out;

  float peak = 0.0f;
  int peakIdx = 0;
  uint32_t freeFallMs = 0;
  for (int i = 0; i < n; i++) {
    const float m = mag3(buf[i].ax, buf[i].ay, buf[i].az);
    if (m > peak) {
      peak = m;
      peakIdx = i;
    }
    if (m < FREE_FALL_G && i > 0) freeFallMs += buf[i].tMs - buf[i - 1].tMs;
  }

  // Recuperação: após o pico, tempo em que a magnitude permanece perto de 1 g.
  uint32_t stillMs = 0;
  for (int i = peakIdx + 1; i < n; i++) {
    const float m = mag3(buf[i].ax, buf[i].ay, buf[i].az);
    if (fabsf(m - 1.0f) <= STILL_BAND_G) stillMs += buf[i].tMs - buf[i - 1].tMs;
  }

  const uint32_t durationMs = buf[n - 1].tMs - buf[0].tMs;
  if (durationMs == 0) return out;

  // Mudança de orientação: média inicial vs. média final da gravidade.
  int k = n / 4;
  if (k < 1) k = 1;
  float ax1 = 0, ay1 = 0, az1 = 0, ax2 = 0, ay2 = 0, az2 = 0;
  for (int i = 0; i < k; i++) {
    ax1 += buf[i].ax;
    ay1 += buf[i].ay;
    az1 += buf[i].az;
  }
  for (int i = n - k; i < n; i++) {
    ax2 += buf[i].ax;
    ay2 += buf[i].ay;
    az2 += buf[i].az;
  }

  out.ok = true;
  out.windowS = durationMs / 1000.0f;
  out.sampleRateHz = (n - 1) * 1000.0f / durationMs;
  out.peakAccelG = peak;
  out.freeFallS = freeFallMs / 1000.0f;
  out.postImpactStillS = stillMs / 1000.0f;
  out.orientationChangeDeg =
      angleBetweenDeg(ax1 / k, ay1 / k, az1 / k, ax2 / k, ay2 / k, az2 / k);
  out.candidate = peak >= IMPACT_PEAK_G;
  return out;
}

// Amostra SINTÉTICA determinística para o build de bancada (FG_BENCH_FIXTURE_MODE=1).
// NÃO é captura real de sensor; só exercita o caminho de envio/heartbeat sem hardware.
static ImuSample syntheticSample(int idx, uint32_t tMs) {
  ImuSample s;
  const float noise = 0.01f * sinf((float)idx * 0.7f);
  if (idx < 25) {
    s.ax = noise;
    s.ay = 0.01f * cosf((float)idx * 0.5f);
    s.az = 1.0f + noise;
  } else if (idx < 35) {
    s.ax = noise;
    s.ay = 0.0f;
    s.az = 0.1f;  // queda livre sintética ~0,2 s
  } else if (idx == 35) {
    s.ax = 0.0f;
    s.ay = 0.0f;
    s.az = 4.0f;  // pico sintético de impacto
  } else {
    s.ax = 1.0f + noise;  // gravidade em X após o impacto (mudança de orientação ~90°)
    s.ay = 0.0f;
    s.az = 0.02f * cosf((float)idx * 0.4f);
  }
  s.gx = 0.0f;
  s.gy = 0.0f;
  s.gz = 0.0f;
  s.tMs = tMs;
  return s;
}

static String buildImpactFeaturesJson(const WindowFeatures &w, const String &clockState) {
  return String("{\"boot_id\":") + jsonString(bootId) +
         ",\"clock_state\":" + jsonString(clockState) +
         ",\"window_s\":" + jsonNumberOrNull(w.windowS, 3) +
         ",\"sample_rate_hz\":" + jsonNumberOrNull(w.sampleRateHz, 2) +
         ",\"accel_unit\":\"g\"" +
         ",\"peak_accel_g\":" + jsonNumberOrNull(w.peakAccelG, 3) +
         ",\"free_fall_s\":" + jsonNumberOrNull(w.freeFallS, 3) +
         ",\"post_impact_still_s\":" + jsonNumberOrNull(w.postImpactStillS, 3) +
         ",\"orientation_change_deg\":" + jsonNumberOrNull(w.orientationChangeDeg, 2) + "}";
}

static void evidenceQuality(const WindowFeatures &w, String &state, String &reasonsJson) {
  if (FG_BENCH_FIXTURE_MODE) {
    state = "VALID";
    reasonsJson = "[\"synthetic_fixture_mode\"]";
  } else if (!mpuReady) {
    state = "INVALID";
    reasonsJson = "[\"mpu6050_not_detected\"]";
  } else if (!w.ok) {
    state = "DEGRADED";
    reasonsJson = "[\"insufficient_samples\"]";
  } else if (w.sampleRateHz < 35.0f || w.sampleRateHz > 70.0f) {
    state = "DEGRADED";
    reasonsJson = "[\"sampling_rate_out_of_range\"]";
  } else {
    state = "VALID";
    reasonsJson = "[]";
  }
}

static void sendEvidence(const WindowFeatures &w) {
  const bool bench = FG_BENCH_FIXTURE_MODE != 0;
  // Sem captura real do MPU-6050 não se envia evidência rotulada LIVE.
  if (!bench && !mpuReady) {
    Serial.println("[fg] sem MPU-6050; evidência não enviada");
    return;
  }
  if (!w.ok) return;

  eventSeq++;
  const String bodyPosition = String(FG_BODY_POSITION).length() > 0 ? String(FG_BODY_POSITION)
                                                                    : String(DEFAULT_BODY_POSITION);
  String qualityState, qualityReasons;
  evidenceQuality(w, qualityState, qualityReasons);

  EnvelopeV2Input in;
  in.eventId = String("evt-esp32-") + bootId + "-" + String((unsigned long)eventSeq);
  in.sessionId = FG_SESSION_ID;
  in.subjectRef = FG_SUBJECT_REF;
  in.deviceId = FG_DEVICE_ID;
  in.deviceKind = DEVICE_KIND;
  in.bodyPosition = bodyPosition;
  in.source = "IMU";
  in.inputMode = bench ? "SYNTHETIC" : "LIVE";
  in.sourceId = FG_SOURCE_ID;
  in.observedAt = isoTimestamp();
  in.clockState = ntpSynced ? "SYNCED" : "UNSYNCED";
  in.clock.synced = ntpSynced;
  in.clock.syncedAtIso = ntpSyncedAtIso;
  in.sequence = eventSeq;
  in.capabilitiesJson =
      buildCapabilitiesJson(bench ? true : mpuReady, bench ? true : mpuReady, w.sampleRateHz, bench);
  in.samplingEffectiveHz = w.sampleRateHz;
  in.qualityState = qualityState;
  in.qualityReasonsJson = qualityReasons;
  in.kind = "POSSIBLE_IMPACT";
  in.featuresJson = buildImpactFeaturesJson(w, in.clockState);
  in.refsJson = "";        // POSSIBLE_IMPACT não é evento derivado
  in.ruleVersion = "";     // idem (refs/rule_version obrigatórios só em derivados)
  in.detectorVersion = DETECTOR_VERSION;
  in.provenanceMode = bench ? "SYNTHETIC" : "LIVE";
  in.provenanceRef = bench ? "fixture-bench-esp32c3-mpu6050" : "live-esp32c3-mpu6050";
  in.hardwareVerified = false;  // somente true após HV-09 aprovado pelo PO

  const String body = buildEnvelopeV2(in);
  if (body.length() == 0) {
    Serial.println("[fg] envelope v2 rejeitado localmente (contrato)");
    return;
  }
  const int code = httpsPostJson("/v1/v2/evidence", body);
  Serial.printf("[fg] evidence v2 HTTP %d input_mode=%s provenance=%s\n", code,
                in.inputMode.c_str(), in.provenanceMode.c_str());
  if (code == 201 || code == 200) {
    // Duplicata (200) é idempotente; guarda o incident_id para o botão "estou bem".
    const String id = extractIncidentId(lastResponseBody);
    if (id.length() > 0) lastIncidentId = id;
  }
}

static void requestHelp() {
  const String body = "{\"reason\":\"firmware_botao_ajuda\"}";
  const int code = httpsPostJson("/v1/incidents/manual", body);
  Serial.printf("[fg] manual help HTTP %d\n", code);
  buzzerBeep(880, 120);
}

static void reportOk() {
  if (lastIncidentId.length() == 0) {
    Serial.println("[fg] 'estou bem' sem incidente conhecido");
    buzzerBeep(440, 60);
    return;
  }
  const String body = "{\"response\":\"ok\"}";
  const String path = String("/v1/incidents/") + lastIncidentId + "/check-in";
  const int code = httpsPostJson(path, body);
  Serial.printf("[fg] check-in HTTP %d\n", code);
  buzzerBeep(440, 60);
}

static void serviceButtons() {
  const bool helpDown = digitalRead(BTN_HELP_PIN) == LOW;
  const bool okDown = digitalRead(BTN_OK_PIN) == LOW;
  if (millis() - lastButtonMs > 200) {
    if (helpDown && !buttonPrevHelp) {
      lastButtonMs = millis();
      requestHelp();
    } else if (okDown && !buttonPrevOk) {
      lastButtonMs = millis();
      reportOk();
    }
  }
  buttonPrevHelp = helpDown;
  buttonPrevOk = okDown;
}

static void serviceSampling() {
  if (millis() - lastSampleMs < SAMPLE_INTERVAL_MS) return;
  lastSampleMs = millis();

  ImuSample s;
  bool got = false;
  if (FG_BENCH_FIXTURE_MODE) {
    s = syntheticSample(sampleCount, lastSampleMs);
    got = true;
  } else if (mpuReady) {
    got = mpu.read(s);
  }
  if (got) {
    if (sampleCount == 0) windowStartMs = s.tMs;
    if (sampleCount < MAX_WINDOW_SAMPLES) samples[sampleCount++] = s;
  } else if (sampleCount > 0 && millis() - windowStartMs >= WINDOW_MS * 2) {
    // Leituras falharam por tempo demais: descarta a janela antiga.
    sampleCount = 0;
    windowStartMs = millis();
  }

  if (sampleCount >= 10 &&
      (millis() - windowStartMs >= WINDOW_MS || sampleCount >= MAX_WINDOW_SAMPLES)) {
    const WindowFeatures w = computeWindowFeatures(samples, sampleCount);
    sampleCount = 0;
    windowStartMs = millis();
    if (w.ok && w.sampleRateHz > 0.0f) lastEffectiveHz = w.sampleRateHz;
    if (w.ok && w.candidate && millis() - lastEventSentMs >= EVENT_COOLDOWN_MS) {
      if (FG_BENCH_FIXTURE_MODE || mpuReady) {
        if (WiFi.status() == WL_CONNECTED) {
          if (!ntpSynced) pollClock();
          lastEventSentMs = millis();
          sendEvidence(w);
          buzzerBeep(660, 80);
        }
      }
    }
  }
}

void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println("[fg] FallGuard firmware " FG_FIRMWARE_VERSION
                 " — NÃO COMPILADO/NÃO TESTADO em hardware (HV-09 pendente)");

  pinMode(BTN_HELP_PIN, INPUT_PULLUP);
  pinMode(BTN_OK_PIN, INPUT_PULLUP);
  pinMode(BUZZER_PIN, OUTPUT);

  randomSeed(esp_random());
  char bootBuf[17];
  snprintf(bootBuf, sizeof(bootBuf), "%08x%08x", (unsigned)esp_random(), (unsigned)esp_random());
  bootId = String(bootBuf);
  Serial.printf("[fg] boot_id=%s\n", bootId.c_str());

  if (FG_BENCH_FIXTURE_MODE) {
    Serial.println("[fg] MODO BANCADO SINTÉTICO: amostras sintéticas; provenance=SYNTHETIC");
  } else {
    mpuReady = mpu.begin(I2C_SDA_PIN, I2C_SCL_PIN);
    if (!mpuReady) {
      Serial.println("[fg] MPU-6050 não respondeu em 0x68 (SDA=GPIO4, SCL=GPIO5); sem captura LIVE");
    } else {
      Serial.println("[fg] MPU-6050 ok em 0x68 (SDA=GPIO4, SCL=GPIO5)");
      // Identificação apenas informativa (log): módulo vendido como MPU-6050 pode responder
      // WHO_AM_I=0x70 (ex.: MPU-6500); o driver não rejeita e o payload v2 não muda.
      if (mpu.whoAmI() != 0) {
        Serial.printf("[fg] mpu_who_am_i=0x%02X (addr 0x68; modulo vendido como MPU-6050; chip nao confirmado)\n",
                      mpu.whoAmI());
      } else {
        Serial.println("[fg] mpu_who_am_i=nao_lido (addr 0x68)");
      }
    }
  }

  WiFi.mode(WIFI_STA);
  WiFi.begin(FG_WIFI_SSID, FG_WIFI_PASS);
  lastWifiAttemptMs = millis();
  const uint32_t t0 = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - t0 < 15000) delay(250);
  if (WiFi.status() == WL_CONNECTED) {
    Serial.printf("[fg] Wi-Fi ok; IP=%s\n", WiFi.localIP().toString().c_str());
    startClockSync();
    waitForClock(5000);
    Serial.printf("[fg] clock_state=%s\n", ntpSynced ? "SYNCED" : "UNSYNCED");
  } else {
    Serial.println("[fg] Wi-Fi indisponível; operação local apenas");
  }

  windowStartMs = millis();
  lastSampleMs = millis();
  lastHeartbeatMs = millis();
}

void loop() {
  // Reconexão de Wi-Fi (sem bloquear o laço).
  if (WiFi.status() != WL_CONNECTED && millis() - lastWifiAttemptMs >= WIFI_RETRY_MS) {
    lastWifiAttemptMs = millis();
    WiFi.reconnect();
  }

  // Relógio: verifica NTP periodicamente enquanto não sincronizado.
  pollClock();
  if (WiFi.status() == WL_CONNECTED && !ntpSynced && millis() - lastNtpConfigMs >= NTP_RETRY_MS) {
    startClockSync();
  }

  // Heartbeat a cada 2 s (cobertura IMU), mesmo sem evento.
  if (millis() - lastHeartbeatMs >= HEARTBEAT_INTERVAL_MS) {
    lastHeartbeatMs = millis();
    if (WiFi.status() == WL_CONNECTED) sendHeartbeat();
  }

  serviceButtons();
  serviceSampling();
}
