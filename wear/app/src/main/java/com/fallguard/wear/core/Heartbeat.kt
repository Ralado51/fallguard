package com.fallguard.wear.core

/**
 * Heartbeat mínimo do dispositivo Wear OS.
 * Observação de contrato: contracts/v1.2/ não congela um schema de heartbeat; o backend v1.1
 * usa POST /v1/coverage/heartbeat. Este payload é experimental e deve ser reconciliado com o
 * gateway v1.2 na integração. Nunca inclui nome, localização ou dado pessoal.
 */
object Heartbeat {
    fun payload(
        deviceId: String,
        sessionId: String,
        observedAtMs: Long,
        clockSync: ClockSync,
        capabilities: List<SensorCapability>,
        samplingEffectiveHz: Double?,
        transport: String,
        appVersion: String,
    ): Map<String, Any?> = linkedMapOf(
        "device_id" to deviceId,
        "device_kind" to EvidenceEnvelope.DEVICE_KIND,
        "body_position" to EvidenceEnvelope.BODY_POSITION,
        "session_id" to sessionId,
        "observed_at" to Iso8601.formatUtc(observedAtMs),
        "clock_state" to clockSync.state.name,
        "clock_sync" to clockSync.toMap(),
        "capabilities" to capabilities.map { it.toMap() },
        "sampling_effective_hz" to samplingEffectiveHz,
        "transport" to transport,
        "app_version" to appVersion,
    )

    fun toJson(payload: Map<String, Any?>): String = Json.value(payload)
}
