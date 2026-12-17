package com.fallguard.mobile.core

/** Capacidades e envelope v2 conforme contracts/v1.2/evidence-envelope.v2.json (congelado). */
data class SensorCapability(
    val sensor: String,
    val available: Boolean,
    val samplingEffectiveHz: Double? = null,
    val note: String? = null,
)

data class Quality(
    val state: String,
    val reasons: List<String> = emptyList(),
)

data class Provenance(
    val mode: String,
    val ref: String,
    val dataset: String? = null,
    val hardwareVerified: Boolean? = null,
)

data class EnvelopeInput(
    val eventId: String,
    val sessionId: String,
    val subjectRef: String,
    val deviceId: String,
    val bodyPosition: String,
    val source: String,
    val inputMode: String,
    val sourceId: String,
    val observedAt: String,
    val sequence: Long,
    val clockSync: ClockSync,
    val capabilities: List<SensorCapability>,
    val samplingEffectiveHz: Double?,
    val quality: Quality,
    val kind: String,
    val features: Map<String, Any?>,
    val detectorVersion: String,
    val refs: List<String>? = null,
    val ruleVersion: String? = null,
    val provenance: Provenance,
)

object EnvelopeContract {
    const val SCHEMA_VERSION = "2.0"
    const val DEVICE_KIND = "PHONE_ANDROID"
    const val DETECTOR_VERSION = "android-imu-rules-v1"

    val ID_PATTERN = Regex("^[A-Za-z0-9._:\\-]{1,80}$")
    val DATE_TIME = Regex("^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d+)?(Z|[+-]\\d{2}:\\d{2})$")

    val DEVICE_KINDS = setOf("PHONE_ANDROID", "WEAR_OS", "ESP32_C3_MPU6050", "WEBCAM", "REPLAY_FIXTURE")
    val BODY_POSITIONS = setOf("WRIST", "TRUNK", "CHEST", "WAIST", "POCKET", "HAND", "FULL_BODY", "UNKNOWN")
    val SOURCES = setOf("VISION", "IMU", "USER", "CAREGIVER", "SYSTEM")
    val INPUT_MODES = setOf("LIVE", "REPLAY", "SYNTHETIC")
    val CLOCK_STATES = setOf("SYNCED", "UNSYNCED", "UNKNOWN")
    val CLOCK_SOURCES = setOf("NTP", "NETWORK", "DEVICE", "NONE")
    val SENSORS = setOf("ACCEL", "GYRO", "BARO", "CAMERA", "POSE")
    val QUALITY_STATES = setOf("VALID", "DEGRADED", "INVALID")
    val KINDS = setOf(
        "POSSIBLE_POSTURE_TRANSITION",
        "POSSIBLE_IMPACT_TRANSITION",
        "NO_IMPACT_OBSERVED",
        "POSSIBLE_IMPACT",
        "STAIR_CANDIDATE",
        "STUMBLE_CANDIDATE",
        "GAIT_WINDOW_SUMMARY",
        "ACTIVITY_SEGMENT",
    )
    val DERIVED_KINDS = setOf(
        "STAIR_CANDIDATE",
        "STUMBLE_CANDIDATE",
        "GAIT_WINDOW_SUMMARY",
        "ACTIVITY_SEGMENT",
    )
}

/** Monta e valida o envelope v2. Saída JSON determinística (ordem fixa de campos). */
object EnvelopeBuilder {
    fun build(input: EnvelopeInput): String {
        validate(input)
        val sb = StringBuilder(1024)
        sb.append('{')
        field(sb, "schema_version", Json.quote(EnvelopeContract.SCHEMA_VERSION))
        field(sb, "event_id", Json.quote(input.eventId))
        field(sb, "session_id", Json.quote(input.sessionId))
        field(sb, "subject_ref", Json.quote(input.subjectRef))
        field(sb, "device_id", Json.quote(input.deviceId))
        field(sb, "device_kind", Json.quote(EnvelopeContract.DEVICE_KIND))
        field(sb, "body_position", Json.quote(input.bodyPosition))
        field(sb, "source", Json.quote(input.source))
        field(sb, "input_mode", Json.quote(input.inputMode))
        field(sb, "source_id", Json.quote(input.sourceId))
        field(sb, "observed_at", Json.quote(input.observedAt))
        field(sb, "sequence", input.sequence.toString())
        field(sb, "clock_state", Json.quote(input.clockSync.state.name))
        field(sb, "clock_sync", clockSyncJson(input.clockSync))
        field(sb, "capabilities", capabilitiesJson(input.capabilities))
        field(sb, "sampling_effective_hz", input.samplingEffectiveHz?.let { Json.number(it) } ?: "null")
        field(sb, "quality", qualityJson(input.quality))
        field(sb, "kind", Json.quote(input.kind))
        field(sb, "features", featuresJson(input.features))
        if (!input.refs.isNullOrEmpty()) field(sb, "refs", input.refs.joinToString(",", "[", "]") { Json.quote(it) })
        field(sb, "detector_version", Json.quote(input.detectorVersion))
        if (input.ruleVersion != null) field(sb, "rule_version", Json.quote(input.ruleVersion))
        field(sb, "provenance", provenanceJson(input.provenance))
        sb.append('}')
        return sb.toString()
    }

    fun validate(input: EnvelopeInput) {
        fun requireId(name: String, value: String) {
            require(EnvelopeContract.ID_PATTERN.matches(value)) { "$name inválido: '$value'" }
        }
        requireId("event_id", input.eventId)
        requireId("session_id", input.sessionId)
        requireId("subject_ref", input.subjectRef)
        require(input.deviceId.length in 1..80) { "device_id inválido" }
        require(input.bodyPosition in EnvelopeContract.BODY_POSITIONS) { "body_position inválido" }
        require(input.source in EnvelopeContract.SOURCES) { "source inválido" }
        require(input.inputMode in EnvelopeContract.INPUT_MODES) { "input_mode inválido" }
        require(input.sourceId.length in 1..128) { "source_id inválido" }
        require(EnvelopeContract.DATE_TIME.matches(input.observedAt)) { "observed_at inválido" }
        require(input.sequence >= 0) { "sequence negativo" }
        require(input.clockSync.state.name in EnvelopeContract.CLOCK_STATES) { "clock_state inválido" }
        require(input.clockSync.source.name in EnvelopeContract.CLOCK_SOURCES) { "clock_sync.source inválido" }
        require(input.capabilities.isNotEmpty()) { "capabilities vazio" }
        for (cap in input.capabilities) {
            require(cap.sensor in EnvelopeContract.SENSORS) { "sensor inválido: ${cap.sensor}" }
            cap.samplingEffectiveHz?.let {
                require(it > 0.0 && it <= 1000.0) { "sampling_effective_hz do sensor fora de (0, 1000]" }
            }
            cap.note?.let { require(it.length <= 128) { "note longa demais" } }
        }
        input.samplingEffectiveHz?.let { require(it > 0.0 && it <= 1000.0) { "sampling_effective_hz fora de (0, 1000]" } }
        require(input.quality.state in EnvelopeContract.QUALITY_STATES) { "quality.state inválido" }
        require(input.quality.reasons.size <= 16) { "quality.reasons > 16" }
        require(input.quality.reasons.all { it.length <= 128 }) { "quality.reason longa demais" }
        require(input.kind in EnvelopeContract.KINDS) { "kind inválido: ${input.kind}" }
        require(input.features.size <= 32) { "features > 32" }
        for ((k, v) in input.features) {
            require(k.isNotEmpty()) { "feature sem nome" }
            require(v == null || v is String || v is Number || v is Boolean) { "feature '$k' não é escalar" }
            if (v is Double) require(!v.isNaN() && !v.isInfinite()) { "feature '$k' não finita" }
        }
        require(input.detectorVersion.length in 1..128) { "detector_version inválido" }
        input.ruleVersion?.let { require(it.length in 1..128) { "rule_version inválido" } }
        input.refs?.forEach { requireId("refs", it) }
        if (input.kind in EnvelopeContract.DERIVED_KINDS) {
            require(!input.refs.isNullOrEmpty()) { "kind derivado exige refs não vazio" }
            require(!input.ruleVersion.isNullOrEmpty()) { "kind derivado exige rule_version" }
        }
        require(input.provenance.mode in EnvelopeContract.INPUT_MODES) { "provenance.mode inválido" }
        require(input.provenance.ref.length in 1..128) { "provenance.ref inválido" }
        input.provenance.dataset?.let { require(it.length <= 128) { "provenance.dataset longo demais" } }
    }

    fun clockSyncJson(c: ClockSync): String {
        val sb = StringBuilder("{")
        field(sb, "state", Json.quote(c.state.name))
        field(sb, "source", Json.quote(c.source.name))
        if (c.offsetMs != null) field(sb, "offset_ms", Json.number(c.offsetMs))
        if (c.syncedAt != null) field(sb, "synced_at", Json.quote(c.syncedAt))
        sb.append('}')
        return sb.toString()
    }

    fun capabilitiesJson(caps: List<SensorCapability>): String =
        caps.joinToString(",", "[", "]") { cap ->
            val sb = StringBuilder("{")
            field(sb, "sensor", Json.quote(cap.sensor))
            field(sb, "available", cap.available.toString())
            if (cap.samplingEffectiveHz != null) field(sb, "sampling_effective_hz", Json.number(cap.samplingEffectiveHz))
            if (cap.note != null) field(sb, "note", Json.quote(cap.note))
            sb.append('}').toString()
        }

    fun qualityJson(q: Quality): String {
        val sb = StringBuilder("{")
        field(sb, "state", Json.quote(q.state))
        field(sb, "reasons", q.reasons.joinToString(",", "[", "]") { Json.quote(it) })
        sb.append('}')
        return sb.toString()
    }

    fun featuresJson(features: Map<String, Any?>): String =
        features.entries.joinToString(",", "{", "}") { (k, v) -> "${Json.quote(k)}:${Json.scalar(v)}" }

    fun provenanceJson(p: Provenance): String {
        val sb = StringBuilder("{")
        field(sb, "mode", Json.quote(p.mode))
        field(sb, "ref", Json.quote(p.ref))
        if (p.dataset != null) field(sb, "dataset", Json.quote(p.dataset))
        if (p.hardwareVerified != null) field(sb, "hardware_verified", p.hardwareVerified.toString())
        sb.append('}')
        return sb.toString()
    }

    private fun field(sb: StringBuilder, name: String, rawJson: String) {
        if (sb.length > 1) sb.append(',')
        sb.append(Json.quote(name)).append(':').append(rawJson)
    }
}

/** Capacidades declaradas do celular: ACCEL/GYRO conforme presença; BARO sempre declarado. */
object DeviceCapabilities {
    fun forPhone(
        hasAccel: Boolean,
        accelHz: Double?,
        hasGyro: Boolean,
        gyroHz: Double?,
        hasBaro: Boolean,
        baroHz: Double?,
    ): List<SensorCapability> = listOf(
        if (hasAccel) {
            SensorCapability("ACCEL", true, accelHz)
        } else {
            SensorCapability("ACCEL", false, null, "accelerometer not present")
        },
        if (hasGyro) {
            SensorCapability("GYRO", true, gyroHz)
        } else {
            SensorCapability("GYRO", false, null, "gyroscope not present")
        },
        if (hasBaro) {
            SensorCapability("BARO", true, baroHz)
        } else {
            SensorCapability("BARO", false, null, "barometer not present")
        },
    )
}
