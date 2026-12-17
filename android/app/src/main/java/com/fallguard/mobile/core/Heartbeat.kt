package com.fallguard.mobile.core

/** Cadência de heartbeat (PRD §8.2: 2 s; stale 6 s; unavailable 12 s). Lógica pura. */
class HeartbeatScheduler(private val intervalMs: Long = 2_000L) {
    private var lastSentMs: Long? = null
    var sequence: Long = 0
        private set

    fun isDue(nowMs: Long): Boolean {
        val last = lastSentMs ?: return true
        return nowMs - last >= intervalMs
    }

    fun markSent(nowMs: Long): Long {
        lastSentMs = nowMs
        sequence += 1
        return sequence
    }

    fun nextDueAtMs(): Long? = lastSentMs?.plus(intervalMs)

    fun reset() {
        lastSentMs = null
    }
}

/**
 * Payload de heartbeat v2 do celular. Não é um evento de evidência (não tem `kind`);
 * alimenta a cobertura adaptativa por (device_id, sensor, body_position) no gateway v1.2.
 * Endpoint/rota v2 são da frente 4 (gateway) — caminho configurável no app.
 */
object HeartbeatPayloadBuilder {
    fun build(
        deviceId: String,
        bodyPosition: String,
        sourceId: String,
        inputMode: String,
        sentAt: String,
        sequence: Long,
        active: Boolean,
        quality: Quality,
        clockSync: ClockSync,
        capabilities: List<SensorCapability>,
        samplingEffectiveHz: Double?,
    ): String {
        require(deviceId.length in 1..80) { "device_id inválido" }
        require(bodyPosition in EnvelopeContract.BODY_POSITIONS) { "body_position inválido" }
        require(inputMode in EnvelopeContract.INPUT_MODES) { "input_mode inválido" }
        require(EnvelopeContract.DATE_TIME.matches(sentAt)) { "sent_at inválido" }
        val sb = StringBuilder(512)
        sb.append('{')
        sb.append("\"schema_version\":").append(Json.quote(EnvelopeContract.SCHEMA_VERSION))
        sb.append(",\"heartbeat\":true")
        sb.append(",\"device_id\":").append(Json.quote(deviceId))
        sb.append(",\"device_kind\":").append(Json.quote(EnvelopeContract.DEVICE_KIND))
        sb.append(",\"body_position\":").append(Json.quote(bodyPosition))
        sb.append(",\"source_id\":").append(Json.quote(sourceId))
        sb.append(",\"input_mode\":").append(Json.quote(inputMode))
        sb.append(",\"sent_at\":").append(Json.quote(sentAt))
        sb.append(",\"sequence\":").append(sequence)
        sb.append(",\"active\":").append(active)
        sb.append(",\"quality\":").append(EnvelopeBuilder.qualityJson(quality))
        sb.append(",\"clock_state\":").append(Json.quote(clockSync.state.name))
        sb.append(",\"clock_sync\":").append(EnvelopeBuilder.clockSyncJson(clockSync))
        sb.append(",\"capabilities\":").append(EnvelopeBuilder.capabilitiesJson(capabilities))
        sb.append(",\"sampling_effective_hz\":")
            .append(samplingEffectiveHz?.let { Json.number(it) } ?: "null")
        sb.append('}')
        return sb.toString()
    }
}
