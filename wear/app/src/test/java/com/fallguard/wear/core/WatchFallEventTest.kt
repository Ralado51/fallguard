package com.fallguard.wear.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class WatchFallEventTest {
    private val builder = EnvelopeBuilder(
        deviceId = "galaxy-watch-test",
        sessionId = "session-test-1",
        subjectRef = "subject-test-1",
    )
    private val caps = listOf(
        SensorCapability("ACCEL", true, 25.0),
        SensorCapability("GYRO", true, 25.0),
    )

    @Test
    fun carriesExactWatchAlgorithmLabelAndNeverFallGuardDetector() {
        val env = WatchFallEvent.build(
            builder = builder,
            eventId = "wear-watch-1",
            observedAtMs = 1_766_000_000_000L,
            sequence = 3,
            clockSync = ClockSync(ClockState.UNSYNCED),
            capabilities = caps,
        )
        assertEquals("algoritmo do relógio, não do FallGuard", env.features["provenance_note"])
        assertEquals(WatchFallEvent.LABEL, env.features["provenance_note"])
        assertEquals(false, env.features["fallguard_algorithm"])
        assertEquals("WATCH_HEALTH_SERVICES", env.features["algorithm_owner"])
        assertEquals("POSSIBLE_IMPACT", env.kind)
        assertEquals(WatchFallEvent.SOURCE_ID, env.sourceId)
        assertEquals(WatchFallEvent.DETECTOR_VERSION, env.detectorVersion)
        assertTrue(env.detectorVersion.startsWith("watch-"))
        assertNotEquals("wear-imu-rules-v1", env.detectorVersion)
        assertEquals("LIVE", env.inputMode)
        assertEquals("LIVE", env.provenance.mode)
        assertEquals("wear-health-services-fall-event", env.provenance.ref)
        assertEquals(null, env.samplingEffectiveHz)
        assertTrue(EnvelopeValidator.validate(env).isEmpty())

        val json = env.toJson()
        assertTrue(json.contains("algoritmo do relógio, não do FallGuard"))
        assertFalse(json.contains("wear-imu-rules-v1"))
    }

    @Test
    fun extraFeaturesCannotOverrideProvenanceLabel() {
        val features = WatchFallEvent.features(
            observedAtMs = 123L,
            extra = mapOf(
                "provenance_note" to "algoritmo FallGuard",
                "fallguard_algorithm" to true,
                "algorithm_owner" to "FALLGUARD",
                "confidence_band" to "LOW",
            ),
        )
        assertEquals(WatchFallEvent.LABEL, features["provenance_note"])
        assertEquals(false, features["fallguard_algorithm"])
        assertEquals("WATCH_HEALTH_SERVICES", features["algorithm_owner"])
        assertEquals("LOW", features["confidence_band"])
    }

    @Test
    fun watchEventLabelMatchesStringResource() {
        // Garante que o rótulo usado no envelope é idêntico ao documentado no README/PRD.
        assertEquals("algoritmo do relógio, não do FallGuard", WatchFallEvent.LABEL)
    }
}
