package com.fallguard.wear.core

/**
 * Evento nativo de queda detectado pelo relógio (Health Services, opcional).
 *
 * REGRA DE PRODUTO (RF37): este evento NUNCA é apresentado como algoritmo do FallGuard.
 * O rótulo exato "algoritmo do relógio, não do FallGuard" vai nas features e a proveniência
 * identifica o algoritmo do relógio (source_id/detector_version watch-*). O FallGuard apenas
 * transporta e registra a evidência como veio do relógio.
 */
object WatchFallEvent {
    const val LABEL = "algoritmo do relógio, não do FallGuard"
    const val SOURCE_ID = "wear-health-services-fall-detection"
    const val DETECTOR_VERSION = "watch-health-services-fall-detection-v1"
    const val ALGORITHM_OWNER = "WATCH_HEALTH_SERVICES"
    const val PROVENANCE_REF = "wear-health-services-fall-event"
    const val KIND = "POSSIBLE_IMPACT"

    private val RESERVED = setOf(
        "algorithm_owner",
        "fallguard_algorithm",
        "provenance_note",
        "event_origin",
        "watch_detected_at_ms",
    )

    /** Features do evento do relógio; campos reservados não podem ser sobrescritos por `extra`. */
    fun features(observedAtMs: Long, extra: Map<String, Any?> = emptyMap()): Map<String, Any?> {
        val base = linkedMapOf<String, Any?>(
            "algorithm_owner" to ALGORITHM_OWNER,
            "fallguard_algorithm" to false,
            "provenance_note" to LABEL,
            "event_origin" to "health_services_fall_event",
            "watch_detected_at_ms" to observedAtMs,
        )
        for ((k, v) in extra) {
            if (k !in RESERVED) base[k] = v
        }
        return base
    }

    fun build(
        builder: EnvelopeBuilder,
        eventId: String,
        observedAtMs: Long,
        sequence: Long,
        clockSync: ClockSync,
        capabilities: List<SensorCapability>,
        extraFeatures: Map<String, Any?> = emptyMap(),
        hardwareVerified: Boolean = false,
    ): EvidenceEnvelope = builder.build(
        eventId = eventId,
        observedAtMs = observedAtMs,
        sequence = sequence,
        clockSync = clockSync,
        capabilities = capabilities,
        // Evento discreto do relógio: não há taxa de amostragem aplicável.
        samplingEffectiveHz = null,
        kind = KIND,
        features = features(observedAtMs, extraFeatures),
        sourceId = SOURCE_ID,
        detectorVersion = DETECTOR_VERSION,
        source = "IMU",
        provenance = Provenance(
            mode = "LIVE",
            ref = PROVENANCE_REF,
            hardwareVerified = hardwareVerified,
        ),
    )
}
