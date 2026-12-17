package com.fallguard.wear.core

/**
 * Heartbeat v2 do Wear OS conforme o contrato congelado `contracts/v1.2/heartbeat.v2.json`
 * (POST /v1/v2/coverage/heartbeat). Sem campos extras (`additionalProperties: false`):
 * `sensors` carrega `sensor`/`available`/`sampling_effective_hz` (sem `note`), e `quality`
 * segue a regra VALID ⇒ reasons vazio; DEGRADED/INVALID ⇒ reasons não vazio.
 * Nunca inclui nome, localização ou dado pessoal.
 */
object Heartbeat {
    private val ID_PATTERN = Regex("^[A-Za-z0-9._:\\-]{1,80}$")
    private val BODY_POSITIONS = setOf("WRIST", "TRUNK", "CHEST", "WAIST", "POCKET", "HAND", "FULL_BODY", "UNKNOWN")
    private val SENSORS = setOf("ACCEL", "GYRO", "BARO", "CAMERA", "POSE")
    private val QUALITY_STATES = setOf("VALID", "DEGRADED", "INVALID")

    fun payload(
        deviceId: String,
        sessionId: String,
        observedAtMs: Long,
        sequence: Long,
        active: Boolean,
        clockSync: ClockSync,
        capabilities: List<SensorCapability>,
        quality: Quality = Quality(),
    ): Map<String, Any?> {
        require(ID_PATTERN.matches(sessionId)) { "session_id inválido" }
        require(deviceId.length in 1..80) { "device_id inválido" }
        require(sequence >= 0) { "sequence negativo" }
        require(capabilities.isNotEmpty() && capabilities.size <= 8) { "sensors deve ter 1..8 itens" }
        for (cap in capabilities) {
            require(cap.sensor in SENSORS) { "sensor inválido: ${cap.sensor}" }
            cap.samplingEffectiveHz?.let {
                require(it > 0.0 && it <= 1000.0) { "sampling_effective_hz fora de (0, 1000]" }
            }
        }
        require(quality.state in QUALITY_STATES) { "quality.state inválido" }
        require(quality.reasons.size <= 16) { "quality.reasons > 16" }
        require(quality.reasons.all { it.length <= 128 }) { "quality.reason longa demais" }
        if (quality.state == "VALID") {
            require(quality.reasons.isEmpty()) { "quality VALID exige reasons vazio" }
        } else {
            require(quality.reasons.isNotEmpty()) { "quality não VALID exige reasons não vazio" }
        }
        require(EvidenceEnvelope.BODY_POSITION in BODY_POSITIONS)
        return linkedMapOf(
            "schema_version" to EvidenceEnvelope.SCHEMA_VERSION,
            "session_id" to sessionId,
            "device_id" to deviceId,
            "device_kind" to EvidenceEnvelope.DEVICE_KIND,
            "body_position" to EvidenceEnvelope.BODY_POSITION,
            "sensors" to capabilities.map { sensorMap(it) },
            "clock_state" to clockSync.state.name,
            "sent_at" to Iso8601.formatUtc(observedAtMs),
            "sequence" to sequence,
            "active" to active,
            "quality" to linkedMapOf(
                "state" to quality.state,
                "reasons" to quality.reasons,
            ),
        )
    }

    /** Sensor do heartbeat: sem `note` (proibido pelo contrato congelado). */
    private fun sensorMap(cap: SensorCapability): Map<String, Any?> = linkedMapOf(
        "sensor" to cap.sensor,
        "available" to cap.available,
        "sampling_effective_hz" to cap.samplingEffectiveHz,
    )

    fun toJson(payload: Map<String, Any?>): String = Json.value(payload)
}
