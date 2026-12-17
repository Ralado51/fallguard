// FallGuard — construção do envelope de evidência v2 (contracts/v1.2/evidence-envelope.v2.json).
// ESTADO: NÃO COMPILADO e NÃO TESTADO em hardware (ver firmware/README.md, HV-09).
// Este header apenas serializa JSON; não valida hardware nem substitui o gateway v1.2.
#pragma once

#include <Arduino.h>
#include <math.h>

#include "fg_config.h"

namespace fg {

struct ClockSync {
  bool synced = false;
  String syncedAtIso;  // ISO-8601 UTC quando synced == true
};

struct EnvelopeV2Input {
  String eventId;
  String sessionId;
  String subjectRef;
  String deviceId;
  String deviceKind;
  String bodyPosition;
  String source;
  String inputMode;
  String sourceId;
  String observedAt;
  String clockState;
  ClockSync clock;
  uint32_t sequence = 0;
  String capabilitiesJson;   // array JSON de SensorCapability
  float samplingEffectiveHz; // NaN => null
  String qualityState;       // VALID / DEGRADED / INVALID
  String qualityReasonsJson; // array JSON de strings (padrão "[]")
  String kind;
  String featuresJson;  // objeto JSON de escalares
  String refsJson;      // array JSON de event_ids (obrigatório para eventos derivados)
  String detectorVersion;
  String ruleVersion;  // opcional; obrigatório para eventos derivados
  String provenanceMode;  // LIVE / REPLAY / SYNTHETIC
  String provenanceRef;
  bool hardwareVerified = false;
};

inline String jsonEscape(const String &in) {
  String out;
  out.reserve(in.length() + 8);
  for (size_t i = 0; i < in.length(); ++i) {
    const char c = in[i];
    switch (c) {
      case '"': out += "\\\""; break;
      case '\\': out += "\\\\"; break;
      case '\n': out += "\\n"; break;
      case '\r': out += "\\r"; break;
      case '\t': out += "\\t"; break;
      default:
        if ((uint8_t)c < 0x20) {
          char buf[7];
          snprintf(buf, sizeof(buf), "\\u%04x", (uint8_t)c);
          out += buf;
        } else {
          out += c;
        }
    }
  }
  return out;
}

inline String jsonString(const String &s) { return String("\"") + jsonEscape(s) + "\""; }

inline String jsonNumberOrNull(double value, int decimals) {
  if (!isfinite(value)) return "null";
  return String(value, decimals);
}

inline bool isSafeId(const String &s, size_t maxLen) {
  if (s.length() == 0 || s.length() > maxLen) return false;
  for (size_t i = 0; i < s.length(); ++i) {
    const char c = s[i];
    const bool ok = (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') ||
                    (c >= '0' && c <= '9') || c == '.' || c == '_' || c == ':' || c == '-';
    if (!ok) return false;
  }
  return true;
}

inline bool isDerivedKind(const String &kind) {
  return kind == "STAIR_CANDIDATE" || kind == "STUMBLE_CANDIDATE" ||
         kind == "GAIT_WINDOW_SUMMARY" || kind == "ACTIVITY_SEGMENT";
}

inline bool isAllowedKind(const String &kind) {
  return kind == "POSSIBLE_POSTURE_TRANSITION" || kind == "POSSIBLE_IMPACT_TRANSITION" ||
         kind == "NO_IMPACT_OBSERVED" || kind == "POSSIBLE_IMPACT" || isDerivedKind(kind);
}

inline bool isAllowedBodyPosition(const String &pos) {
  return pos == "WRIST" || pos == "TRUNK" || pos == "CHEST" || pos == "WAIST" ||
         pos == "POCKET" || pos == "HAND" || pos == "FULL_BODY" || pos == "UNKNOWN";
}

inline bool isAllowedDeviceKind(const String &kind) {
  return kind == "PHONE_ANDROID" || kind == "WEAR_OS" || kind == "ESP32_C3_MPU6050" ||
         kind == "WEBCAM" || kind == "REPLAY_FIXTURE";
}

// Declaração de capacidades do dispositivo (ACCEL + GYRO do MPU-6050; sem barômetro).
inline String buildCapabilitiesJson(bool accelAvailable, bool gyroAvailable, float rateHz,
                                    bool syntheticFixture) {
  const String rate = (isfinite(rateHz) && rateHz > 0.0f && rateHz <= 1000.0f)
                          ? jsonNumberOrNull(rateHz, 2)
                          : String("null");
  const String note = syntheticFixture ? String("synthetic_fixture_mode")
                                       : (accelAvailable ? String("") : String("mpu6050_not_detected"));
  const String noteField = note.length() > 0 ? String(",\"note\":") + jsonString(note) : String("");
  return String("[{\"sensor\":\"ACCEL\",\"available\":") +
         (accelAvailable ? "true" : "false") + ",\"sampling_effective_hz\":" + rate + noteField +
         "},{\"sensor\":\"GYRO\",\"available\":" + (gyroAvailable ? "true" : "false") +
         ",\"sampling_effective_hz\":" + rate + noteField + "}]";
}

// Monta o envelope v2. Retorna string vazia se a entrada violar regras básicas do contrato
// (ex.: evento derivado sem refs/rule_version, ou LIVE divergente da proveniência).
inline String buildEnvelopeV2(const EnvelopeV2Input &in) {
  if (!isSafeId(in.eventId, 80) || !isSafeId(in.sessionId, 80) || !isSafeId(in.subjectRef, 80)) {
    return "";
  }
  if (in.deviceId.length() == 0 || in.deviceId.length() > 80) return "";
  if (in.sourceId.length() == 0 || in.sourceId.length() > 128) return "";
  if (in.deviceKind != "ESP32_C3_MPU6050") return "";
  if (!isAllowedBodyPosition(in.bodyPosition)) return "";
  if (!isAllowedKind(in.kind)) return "";
  if (in.source != "IMU" && in.source != "SYSTEM") return "";
  if (in.inputMode != "LIVE" && in.inputMode != "REPLAY" && in.inputMode != "SYNTHETIC") return "";
  if (in.provenanceMode != "LIVE" && in.provenanceMode != "REPLAY" &&
      in.provenanceMode != "SYNTHETIC") {
    return "";
  }
  // Honestidade de proveniência: captura marcada LIVE só pode ter proveniência LIVE e vice-versa.
  if ((in.inputMode == "LIVE") != (in.provenanceMode == "LIVE")) return "";
  if (in.clockState != "SYNCED" && in.clockState != "UNSYNCED" && in.clockState != "UNKNOWN") {
    return "";
  }
  if (in.qualityState != "VALID" && in.qualityState != "DEGRADED" &&
      in.qualityState != "INVALID") {
    return "";
  }
  if (in.detectorVersion.length() == 0 || in.detectorVersion.length() > 128) return "";
  if (in.provenanceRef.length() == 0 || in.provenanceRef.length() > 128) return "";
  if (in.capabilitiesJson.length() == 0 || in.featuresJson.length() == 0) return "";

  const bool hasRefs = in.refsJson.length() > 0 && in.refsJson != "[]";
  const bool derived = isDerivedKind(in.kind);
  if (derived && (!hasRefs || in.ruleVersion.length() == 0)) return "";
  if (in.ruleVersion.length() > 128) return "";

  String out;
  out.reserve(1024);
  out += "{\"schema_version\":\"2.0\"";
  out += String(",\"event_id\":") + jsonString(in.eventId);
  out += String(",\"session_id\":") + jsonString(in.sessionId);
  out += String(",\"subject_ref\":") + jsonString(in.subjectRef);
  out += String(",\"device_id\":") + jsonString(in.deviceId);
  out += String(",\"device_kind\":") + jsonString(in.deviceKind);
  out += String(",\"body_position\":") + jsonString(in.bodyPosition);
  out += String(",\"source\":") + jsonString(in.source);
  out += String(",\"input_mode\":") + jsonString(in.inputMode);
  out += String(",\"source_id\":") + jsonString(in.sourceId);
  out += String(",\"observed_at\":") + jsonString(in.observedAt);
  out += String(",\"sequence\":") + String((unsigned long)in.sequence);
  out += String(",\"clock_state\":") + jsonString(in.clockState);
  out += String(",\"clock_sync\":{\"state\":") + jsonString(in.clock.synced ? "SYNCED" : "UNSYNCED");
  out += String(",\"source\":") + jsonString(in.clock.synced ? "NTP" : "NONE");
  if (in.clock.synced) {
    out += ",\"offset_ms\":0";
    if (in.clock.syncedAtIso.length() > 0) {
      out += String(",\"synced_at\":") + jsonString(in.clock.syncedAtIso);
    }
  }
  out += "}";
  out += String(",\"capabilities\":") + in.capabilitiesJson;
  out += ",\"sampling_effective_hz\":";
  if (isfinite(in.samplingEffectiveHz) && in.samplingEffectiveHz > 0.0f &&
      in.samplingEffectiveHz <= 1000.0f) {
    out += jsonNumberOrNull(in.samplingEffectiveHz, 2);
  } else {
    out += "null";
  }
  out += String(",\"quality\":{\"state\":") + jsonString(in.qualityState);
  out += ",\"reasons\":" +
         (in.qualityReasonsJson.length() > 0 ? in.qualityReasonsJson : String("[]"));
  out += "}";
  out += String(",\"kind\":") + jsonString(in.kind);
  out += String(",\"features\":") + in.featuresJson;
  if (hasRefs) out += String(",\"refs\":") + in.refsJson;
  out += String(",\"detector_version\":") + jsonString(in.detectorVersion);
  if (in.ruleVersion.length() > 0) out += String(",\"rule_version\":") + jsonString(in.ruleVersion);
  out += String(",\"provenance\":{\"mode\":") + jsonString(in.provenanceMode);
  out += String(",\"ref\":") + jsonString(in.provenanceRef);
  out += ",\"hardware_verified\":";
  out += in.hardwareVerified ? "true" : "false";
  out += "}}";
  return out;
}

// ---------------------------------------------------------------------------
// Heartbeat v2 (contracts/v1.2/heartbeat.v2.json) -> POST /v1/v2/coverage/heartbeat.
// Campos extras são proibidos pelo contrato: `sensors` NÃO leva `note` (diferente de
// `capabilities` no envelope v2) e `received_at` é carimbado pelo servidor.
// Regra do gateway v2: quality VALID exige reasons vazio; não VALID exige reasons não vazio.
// ---------------------------------------------------------------------------
struct HeartbeatV2Input {
  String sessionId;
  String deviceId;
  String deviceKind;
  String bodyPosition;
  bool accelAvailable = false;
  bool gyroAvailable = false;
  float samplingEffectiveHz = NAN;  // NaN => null
  String clockState;                // SYNCED / UNSYNCED / UNKNOWN
  String sentAt;                    // ISO-8601 UTC
  uint32_t sequence = 0;
  bool active = true;
  String qualityState;       // VALID / DEGRADED / INVALID
  String qualityReasonsJson; // array JSON de strings (padrão "[]")
};

inline String buildHeartbeatV2(const HeartbeatV2Input &in) {
  if (!isSafeId(in.sessionId, 80)) return "";
  if (in.deviceId.length() == 0 || in.deviceId.length() > 80) return "";
  if (!isAllowedDeviceKind(in.deviceKind)) return "";
  if (!isAllowedBodyPosition(in.bodyPosition)) return "";
  if (in.clockState != "SYNCED" && in.clockState != "UNSYNCED" && in.clockState != "UNKNOWN") {
    return "";
  }
  if (in.sentAt.length() == 0 || in.sentAt.length() > 32) return "";
  if (in.qualityState != "VALID" && in.qualityState != "DEGRADED" &&
      in.qualityState != "INVALID") {
    return "";
  }
  const String reasons =
      in.qualityReasonsJson.length() > 0 ? in.qualityReasonsJson : String("[]");
  const bool hasReasons = reasons != "[]";
  if ((in.qualityState == "VALID") == hasReasons) return "";

  const String rate = (isfinite(in.samplingEffectiveHz) && in.samplingEffectiveHz > 0.0f &&
                      in.samplingEffectiveHz <= 1000.0f)
                         ? jsonNumberOrNull(in.samplingEffectiveHz, 2)
                         : String("null");
  String out;
  out.reserve(512);
  out += "{\"schema_version\":\"2.0\"";
  out += String(",\"session_id\":") + jsonString(in.sessionId);
  out += String(",\"device_id\":") + jsonString(in.deviceId);
  out += String(",\"device_kind\":") + jsonString(in.deviceKind);
  out += String(",\"body_position\":") + jsonString(in.bodyPosition);
  out += ",\"sensors\":[{\"sensor\":\"ACCEL\",\"available\":";
  out += in.accelAvailable ? "true" : "false";
  out += ",\"sampling_effective_hz\":" + rate;
  out += "},{\"sensor\":\"GYRO\",\"available\":";
  out += in.gyroAvailable ? "true" : "false";
  out += ",\"sampling_effective_hz\":" + rate;
  out += "}]";
  out += String(",\"clock_state\":") + jsonString(in.clockState);
  out += String(",\"sent_at\":") + jsonString(in.sentAt);
  out += String(",\"sequence\":") + String((unsigned long)in.sequence);
  out += ",\"active\":";
  out += in.active ? "true" : "false";
  out += String(",\"quality\":{\"state\":") + jsonString(in.qualityState);
  out += ",\"reasons\":" + reasons + "}}";
  return out;
}

}  // namespace fg
