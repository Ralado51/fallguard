package com.fallguard.wear.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class EnvelopeBuilderTest {
    private val builder = EnvelopeBuilder(
        deviceId = "galaxy-watch-test",
        sessionId = "session-test-1",
        subjectRef = "subject-test-1",
        inputMode = "LIVE",
        provenance = Provenance(mode = "LIVE", ref = "wear-sensormanager", hardwareVerified = false),
    )

    private val caps = listOf(
        SensorCapability("ACCEL", true, 25.0),
        SensorCapability("GYRO", false, null, "gyroscope_not_present"),
    )

    private val synced = ClockSync(
        state = ClockState.SYNCED,
        source = ClockSource.NETWORK,
        offsetMs = 0.0,
        syncedAt = "2026-12-17T12:00:00.000Z",
    )

    @Test
    fun buildsWearEnvelopeWithRequiredContractFields() {
        val env = builder.build(
            eventId = "wear-evt-1",
            observedAtMs = 1_766_000_000_000L,
            sequence = 1,
            clockSync = synced,
            capabilities = caps,
            samplingEffectiveHz = 25.0,
            kind = "POSSIBLE_IMPACT",
            features = mapOf("peak_accel_g" to 4.3, "window_s" to 1.5, "accel_unit" to "g"),
        )
        assertEquals(EvidenceEnvelope.SCHEMA_VERSION, "2.0")
        assertEquals("WEAR_OS", env.deviceKind)
        assertEquals("WRIST", env.bodyPosition)
        assertEquals("LIVE", env.inputMode)
        assertEquals("SYNCED", env.clockState.name)
        assertTrue(EnvelopeValidator.validate(env).isEmpty())

        val json = env.toJson()
        assertTrue(json.startsWith("{"))
        assertTrue(json.contains("\"schema_version\":\"2.0\""))
        assertTrue(json.contains("\"device_kind\":\"WEAR_OS\""))
        assertTrue(json.contains("\"body_position\":\"WRIST\""))
        assertTrue(json.contains("\"observed_at\":\"2025-12-17T19:33:20.000Z\""))
        assertFalse(json.contains("refs"))
        assertFalse(json.contains("rule_version"))
    }

    @Test
    fun validatorRejectsDerivedEventWithoutRefsAndRuleVersion() {
        val env = builder.build(
            eventId = "wear-gait-1",
            observedAtMs = 1_766_000_000_000L,
            sequence = 2,
            clockSync = synced,
            capabilities = caps,
            samplingEffectiveHz = 25.0,
            kind = "GAIT_WINDOW_SUMMARY",
            features = mapOf("steps_candidate" to 10),
        )
        val errors = EnvelopeValidator.validate(env)
        assertTrue(errors.any { it.startsWith("refs") })
        assertTrue(errors.any { it.startsWith("rule_version") })
    }

    @Test
    fun validatorRejectsInvalidIdsAndRanges() {
        val env = builder.build(
            eventId = "bad id!",
            observedAtMs = 1_766_000_000_000L,
            sequence = -1,
            clockSync = ClockSync(ClockState.UNSYNCED),
            capabilities = emptyList(),
            samplingEffectiveHz = 0.0,
            kind = "UNKNOWN_KIND",
            features = emptyMap(),
        )
        val errors = EnvelopeValidator.validate(env)
        assertTrue(errors.any { it.startsWith("event_id") })
        assertTrue(errors.any { it.startsWith("sequence") })
        assertTrue(errors.any { it.startsWith("capabilities") })
        assertTrue(errors.any { it.startsWith("sampling_effective_hz") })
        assertTrue(errors.any { it.startsWith("kind") })
    }

    @Test
    fun validatorRejectsClockStateMismatch() {
        val env = builder.build(
            eventId = "wear-evt-2",
            observedAtMs = 1_766_000_000_000L,
            sequence = 1,
            clockSync = synced,
            capabilities = caps,
            samplingEffectiveHz = 25.0,
            kind = "POSSIBLE_IMPACT",
            features = emptyMap(),
        ).copy(clockState = ClockState.UNSYNCED)
        assertTrue(EnvelopeValidator.validate(env).any { it.startsWith("clock_state") })
    }

    @Test
    fun jsonEscapesStrings() {
        assertEquals("\"a\\\"b\\\\c\\n\"", Json.quote("a\"b\\c\n"))
        assertEquals("null", Json.value(null))
        assertEquals("[1,\"x\",true]", Json.value(listOf(1, "x", true)))
    }

    @Test
    fun heartbeatPayloadHasNoPersonalFields() {
        val payload = Heartbeat.payload(
            deviceId = "galaxy-watch-test",
            sessionId = "session-test-1",
            observedAtMs = 1_766_000_000_000L,
            clockSync = ClockSync(ClockState.UNSYNCED),
            capabilities = caps,
            samplingEffectiveHz = 25.0,
            transport = "HTTPS_DIRECT",
            appVersion = "0.1.0-v1.2-dev",
        )
        val json = Heartbeat.toJson(payload)
        assertTrue(json.contains("\"device_kind\":\"WEAR_OS\""))
        assertTrue(json.contains("\"body_position\":\"WRIST\""))
        assertTrue(json.contains("\"clock_state\":\"UNSYNCED\""))
        assertFalse(json.contains("subject_ref"))
    }
}
