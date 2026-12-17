package com.fallguard.wear.core

/** Envelope de evidência v2 (contracts/v1.2/evidence-envelope.v2.json). */

enum class ClockState { SYNCED, UNSYNCED, UNKNOWN }
enum class ClockSource { NTP, NETWORK, DEVICE, NONE }

data class ClockSync(
    val state: ClockState,
    val source: ClockSource = ClockSource.NONE,
    val offsetMs: Double? = null,
    val syncedAt: String? = null,
) {
    fun toMap(): Map<String, Any?> = linkedMapOf(
        "state" to state.name,
        "source" to source.name,
        "offset_ms" to offsetMs,
        "synced_at" to syncedAt,
    ).filterValues { it != null }
}

data class SensorCapability(
    val sensor: String,
    val available: Boolean,
    val samplingEffectiveHz: Double? = null,
    val note: String? = null,
) {
    fun toMap(): Map<String, Any?> = linkedMapOf(
        "sensor" to sensor,
        "available" to available,
        "sampling_effective_hz" to samplingEffectiveHz,
        "note" to note,
    ).filterValues { it != null }
}

data class Quality(
    val state: String = "VALID",
    val reasons: List<String> = emptyList(),
) {
    fun toMap(): Map<String, Any?> = linkedMapOf(
        "state" to state,
        "reasons" to reasons,
    )
}

data class Provenance(
    val mode: String = "LIVE",
    val ref: String = "wear-sensormanager",
    val dataset: String? = null,
    val hardwareVerified: Boolean? = false,
) {
    fun toMap(): Map<String, Any?> = linkedMapOf(
        "mode" to mode,
        "ref" to ref,
        "dataset" to dataset,
        "hardware_verified" to hardwareVerified,
    ).filterValues { it != null }
}

data class EvidenceEnvelope(
    val eventId: String,
    val sessionId: String,
    val subjectRef: String,
    val deviceId: String,
    val deviceKind: String = DEVICE_KIND,
    val bodyPosition: String = BODY_POSITION,
    val source: String,
    val inputMode: String = "LIVE",
    val sourceId: String,
    val observedAt: String,
    val sequence: Long,
    val clockState: ClockState,
    val clockSync: ClockSync,
    val capabilities: List<SensorCapability>,
    val samplingEffectiveHz: Double?,
    val quality: Quality,
    val kind: String,
    val features: Map<String, Any?>,
    val refs: List<String>? = null,
    val detectorVersion: String,
    val ruleVersion: String? = null,
    val provenance: Provenance,
) {
    fun toMap(): Map<String, Any?> = linkedMapOf(
        "schema_version" to SCHEMA_VERSION,
        "event_id" to eventId,
        "session_id" to sessionId,
        "subject_ref" to subjectRef,
        "device_id" to deviceId,
        "device_kind" to deviceKind,
        "body_position" to bodyPosition,
        "source" to source,
        "input_mode" to inputMode,
        "source_id" to sourceId,
        "observed_at" to observedAt,
        "sequence" to sequence,
        "clock_state" to clockState.name,
        "clock_sync" to clockSync.toMap(),
        "capabilities" to capabilities.map { it.toMap() },
        "sampling_effective_hz" to samplingEffectiveHz,
        "quality" to quality.toMap(),
        "kind" to kind,
        "features" to features,
        "refs" to refs,
        "detector_version" to detectorVersion,
        "rule_version" to ruleVersion,
        "provenance" to provenance.toMap(),
    ).filterValues { it != null }

    fun toJson(): String = Json.value(toMap())

    companion object {
        const val SCHEMA_VERSION = "2.0"
        const val DEVICE_KIND = "WEAR_OS"
        const val BODY_POSITION = "WRIST"
    }
}

/**
 * Constrói envelopes WEAR_OS / WRIST a partir de sensores do relógio (SensorManager).
 * Nunca inventa altitude, localização ou sensores: capacidades vêm do coletor.
 */
class EnvelopeBuilder(
    private val deviceId: String,
    private val sessionId: String,
    private val subjectRef: String,
    private val inputMode: String = "LIVE",
    private val provenance: Provenance = Provenance(mode = inputMode, ref = "wear-sensormanager"),
) {
    fun build(
        eventId: String,
        observedAtMs: Long,
        sequence: Long,
        clockSync: ClockSync,
        capabilities: List<SensorCapability>,
        samplingEffectiveHz: Double?,
        kind: String,
        features: Map<String, Any?>,
        sourceId: String = "wear-sensormanager",
        detectorVersion: String = "wear-imu-rules-v1",
        source: String = "IMU",
        quality: Quality = Quality(),
        refs: List<String>? = null,
        ruleVersion: String? = null,
        provenance: Provenance = this.provenance,
    ): EvidenceEnvelope = EvidenceEnvelope(
        eventId = eventId,
        sessionId = sessionId,
        subjectRef = subjectRef,
        deviceId = deviceId,
        deviceKind = EvidenceEnvelope.DEVICE_KIND,
        bodyPosition = EvidenceEnvelope.BODY_POSITION,
        source = source,
        inputMode = inputMode,
        sourceId = sourceId,
        observedAt = Iso8601.formatUtc(observedAtMs),
        sequence = sequence,
        clockState = clockSync.state,
        clockSync = clockSync,
        capabilities = capabilities,
        samplingEffectiveHz = samplingEffectiveHz,
        quality = quality,
        kind = kind,
        features = features,
        refs = refs,
        detectorVersion = detectorVersion,
        ruleVersion = ruleVersion,
        provenance = provenance,
    )
}
