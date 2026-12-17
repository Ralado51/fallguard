package com.fallguard.wear.core

/**
 * Validação local (subconjunto das regras de contracts/v1.2/evidence-envelope.v2.json e
 * capabilities.v2.json). Não substitui o gateway do backend; serve para não enfileirar
 * envelopes inválidos. Retorna lista de erros (vazia = válido).
 */
object EnvelopeValidator {
    private val ID_PATTERN = Regex("^[A-Za-z0-9._:\\-]{1,80}$")
    private val DEVICE_KINDS = setOf("PHONE_ANDROID", "WEAR_OS", "ESP32_C3_MPU6050", "WEBCAM", "REPLAY_FIXTURE")
    private val BODY_POSITIONS = setOf("WRIST", "TRUNK", "CHEST", "WAIST", "POCKET", "HAND", "FULL_BODY", "UNKNOWN")
    private val SOURCES = setOf("VISION", "IMU", "USER", "CAREGIVER", "SYSTEM")
    private val MODES = setOf("LIVE", "REPLAY", "SYNTHETIC")
    private val KINDS = setOf(
        "POSSIBLE_POSTURE_TRANSITION",
        "POSSIBLE_IMPACT_TRANSITION",
        "NO_IMPACT_OBSERVED",
        "POSSIBLE_IMPACT",
        "STAIR_CANDIDATE",
        "STUMBLE_CANDIDATE",
        "GAIT_WINDOW_SUMMARY",
        "ACTIVITY_SEGMENT",
    )
    private val DERIVED_KINDS = setOf("STAIR_CANDIDATE", "STUMBLE_CANDIDATE", "GAIT_WINDOW_SUMMARY", "ACTIVITY_SEGMENT")
    private val SENSORS = setOf("ACCEL", "GYRO", "BARO", "CAMERA", "POSE")
    private val QUALITY_STATES = setOf("VALID", "DEGRADED", "INVALID")
    private val FEATURE_TYPES = setOf("String", "Int", "Long", "Double", "Float", "Boolean")

    fun validate(env: EvidenceEnvelope): List<String> {
        val errors = mutableListOf<String>()
        fun checkId(name: String, value: String) {
            if (!ID_PATTERN.matches(value)) errors += "$name: padrão inválido"
        }
        checkId("event_id", env.eventId)
        checkId("session_id", env.sessionId)
        checkId("subject_ref", env.subjectRef)
        if (env.deviceId.isBlank() || env.deviceId.length > 80) errors += "device_id: vazio ou > 80"
        if (env.deviceKind !in DEVICE_KINDS) errors += "device_kind: inválido"
        if (env.bodyPosition !in BODY_POSITIONS) errors += "body_position: inválido"
        if (env.source !in SOURCES) errors += "source: inválido"
        if (env.inputMode !in MODES) errors += "input_mode: inválido"
        if (env.sourceId.isBlank() || env.sourceId.length > 128) errors += "source_id: vazio ou > 128"
        if (!Regex("^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d+)?(Z|[+-]\\d{2}:\\d{2})$").matches(env.observedAt)) {
            errors += "observed_at: não é date-time ISO-8601"
        }
        if (env.sequence < 0) errors += "sequence: negativo"
        if (env.clockState != env.clockSync.state) errors += "clock_state: diverge de clock_sync.state"
        if (env.capabilities.isEmpty()) errors += "capabilities: vazio"
        for (cap in env.capabilities) {
            if (cap.sensor !in SENSORS) errors += "capabilities[].sensor: inválido (${cap.sensor})"
            val hz = cap.samplingEffectiveHz
            if (hz != null && (hz <= 0.0 || hz > 1000.0)) errors += "capabilities[].sampling_effective_hz: fora da faixa"
            if ((cap.note?.length ?: 0) > 128) errors += "capabilities[].note: > 128"
        }
        val shz = env.samplingEffectiveHz
        if (shz != null && (shz <= 0.0 || shz > 1000.0)) errors += "sampling_effective_hz: fora da faixa"
        if (env.quality.state !in QUALITY_STATES) errors += "quality.state: inválido"
        if (env.quality.reasons.size > 16) errors += "quality.reasons: > 16"
        if (env.quality.reasons.any { it.length > 128 }) errors += "quality.reasons[]: > 128"
        if (env.kind !in KINDS) errors += "kind: inválido (${env.kind})"
        if (env.features.size > 32) errors += "features: > 32 propriedades"
        for ((k, v) in env.features) {
            if (v != null && v::class.simpleName !in FEATURE_TYPES) errors += "features.$k: tipo não escalar"
        }
        if (env.kind in DERIVED_KINDS) {
            if (env.refs.isNullOrEmpty()) errors += "refs: obrigatório e não vazio para $env.kind"
            if (env.ruleVersion.isNullOrBlank()) errors += "rule_version: obrigatório para $env.kind"
        }
        env.refs?.forEach { ref -> if (!ID_PATTERN.matches(ref)) errors += "refs[]: padrão inválido" }
        if (env.detectorVersion.isBlank() || env.detectorVersion.length > 128) errors += "detector_version: vazio ou > 128"
        if (env.ruleVersion != null && (env.ruleVersion.isBlank() || env.ruleVersion.length > 128)) {
            errors += "rule_version: vazio ou > 128"
        }
        if (env.provenance.mode !in MODES) errors += "provenance.mode: inválido"
        if (env.provenance.ref.isBlank() || env.provenance.ref.length > 128) errors += "provenance.ref: vazio ou > 128"
        if ((env.provenance.dataset?.length ?: 0) > 128) errors += "provenance.dataset: > 128"
        return errors
    }
}
