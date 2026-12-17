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
 * Payload de heartbeat v2 do celular conforme o contrato congelado
 * `contracts/v1.2/heartbeat.v2.json` (POST /v1/v2/coverage/heartbeat).
 * Sem campos extras (`additionalProperties: false` no gateway): `sensors` carrega
 * `sensor`/`available`/`sampling_effective_hz` (sem `note`), e `quality` segue a regra
 * VALID ⇒ reasons vazio; DEGRADED/INVALID ⇒ reasons não vazio.
 */
object HeartbeatPayloadBuilder {
    fun build(
        sessionId: String,
        deviceId: String,
        bodyPosition: String,
        sentAt: String,
        sequence: Long,
        active: Boolean,
        quality: Quality,
        clockSync: ClockSync,
        capabilities: List<SensorCapability>,
    ): String {
        require(EnvelopeContract.ID_PATTERN.matches(sessionId)) { "session_id inválido" }
        require(deviceId.length in 1..80) { "device_id inválido" }
        require(bodyPosition in EnvelopeContract.BODY_POSITIONS) { "body_position inválido" }
        require(EnvelopeContract.DATE_TIME.matches(sentAt)) { "sent_at inválido" }
        require(sequence >= 0) { "sequence negativo" }
        require(capabilities.isNotEmpty() && capabilities.size <= 8) { "sensors deve ter 1..8 itens" }
        for (cap in capabilities) {
            require(cap.sensor in EnvelopeContract.SENSORS) { "sensor inválido: ${cap.sensor}" }
            cap.samplingEffectiveHz?.let {
                require(it > 0.0 && it <= 1000.0) { "sampling_effective_hz fora de (0, 1000]" }
            }
        }
        require(quality.state in EnvelopeContract.QUALITY_STATES) { "quality.state inválido" }
        require(quality.reasons.size <= 16) { "quality.reasons > 16" }
        require(quality.reasons.all { it.length <= 128 }) { "quality.reason longa demais" }
        if (quality.state == "VALID") {
            require(quality.reasons.isEmpty()) { "quality VALID exige reasons vazio" }
        } else {
            require(quality.reasons.isNotEmpty()) { "quality não VALID exige reasons não vazio" }
        }
        val sb = StringBuilder(512)
        sb.append('{')
        sb.append("\"schema_version\":").append(Json.quote(EnvelopeContract.SCHEMA_VERSION))
        sb.append(",\"session_id\":").append(Json.quote(sessionId))
        sb.append(",\"device_id\":").append(Json.quote(deviceId))
        sb.append(",\"device_kind\":").append(Json.quote(EnvelopeContract.DEVICE_KIND))
        sb.append(",\"body_position\":").append(Json.quote(bodyPosition))
        sb.append(",\"sensors\":").append(sensorsJson(capabilities))
        sb.append(",\"clock_state\":").append(Json.quote(clockSync.state.name))
        sb.append(",\"sent_at\":").append(Json.quote(sentAt))
        sb.append(",\"sequence\":").append(sequence)
        sb.append(",\"active\":").append(active)
        sb.append(",\"quality\":").append(EnvelopeBuilder.qualityJson(quality))
        sb.append('}')
        return sb.toString()
    }

    /** `sensors` do heartbeat: sem `note` (proibido pelo contrato congelado). */
    private fun sensorsJson(caps: List<SensorCapability>): String =
        caps.joinToString(",", "[", "]") { cap ->
            val sb = StringBuilder("{")
            sb.append("\"sensor\":").append(Json.quote(cap.sensor))
            sb.append(",\"available\":").append(cap.available)
            sb.append(",\"sampling_effective_hz\":")
                .append(cap.samplingEffectiveHz?.let { Json.number(it) } ?: "null")
            sb.append('}').toString()
        }
}
