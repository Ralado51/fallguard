package com.fallguard.mobile.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class EnvelopeBuilderTest {

    private fun sampleInput(
        kind: String = "NO_IMPACT_OBSERVED",
        refs: List<String>? = null,
        ruleVersion: String? = null,
        features: Map<String, Any?> = linkedMapOf(
            "boot_id" to "boot-boot0001",
            "clock_state" to "UNSYNCED",
            "window_s" to 5.0,
            "sample_rate_hz" to 50.0,
            "accel_unit" to "g",
            "samples" to 250,
            "peak_accel_g" to 1.234,
            "mean_accel_g" to 1.001,
            "min_accel_g" to 0.8,
            "gyro_peak_dps" to 12.5,
        ),
        bodyPosition: String = "POCKET",
        provenance: Provenance = Provenance("SYNTHETIC", "android-build-synthetic", hardwareVerified = false),
    ) = EnvelopeInput(
        eventId = "evt-android-boot0001-1",
        sessionId = "SESSION_ID",
        subjectRef = "SUBJECT_REF",
        deviceId = "android-demo-device",
        bodyPosition = bodyPosition,
        source = "IMU",
        inputMode = "SYNTHETIC",
        sourceId = "fallguard-android-imu",
        observedAt = "2026-12-17T12:00:00.000Z",
        sequence = 1,
        clockSync = ClockSync(ClockState.UNSYNCED, ClockSource.NONE),
        capabilities = DeviceCapabilities.forPhone(
            hasAccel = true, accelHz = 50.0,
            hasGyro = true, gyroHz = 50.0,
            hasBaro = false, baroHz = null,
        ),
        samplingEffectiveHz = 50.0,
        quality = Quality("VALID"),
        kind = kind,
        features = features,
        detectorVersion = EnvelopeContract.DETECTOR_VERSION,
        refs = refs,
        ruleVersion = ruleVersion,
        provenance = provenance,
    )

    @Test
    fun buildsGoldenSyntheticFixture() {
        val expected = javaClass.classLoader!!
            .getResourceAsStream("fixtures/envelope_v2_synthetic.json")!!
            .bufferedReader(Charsets.UTF_8).readText().trim()
        assertEquals(expected, EnvelopeBuilder.build(sampleInput()))
    }

    @Test
    fun barometerAbsentIsDeclaredUnavailableWithoutFakeRate() {
        val caps = DeviceCapabilities.forPhone(true, 50.0, true, 50.0, false, null)
        val baro = caps.first { it.sensor == "BARO" }
        assertEquals(false, baro.available)
        assertEquals(null, baro.samplingEffectiveHz)
        assertTrue(baro.note != null)
    }

    @Test
    fun derivedKindRequiresRefsAndRuleVersion() {
        assertThrows(IllegalArgumentException::class.java) {
            EnvelopeBuilder.build(sampleInput(kind = "GAIT_WINDOW_SUMMARY"))
        }
        assertThrows(IllegalArgumentException::class.java) {
            EnvelopeBuilder.build(sampleInput(kind = "STAIR_CANDIDATE", refs = listOf("evt-1")))
        }
        val json = EnvelopeBuilder.build(
            sampleInput(
                kind = "GAIT_WINDOW_SUMMARY",
                refs = listOf("evt-1"),
                ruleVersion = "mobility-rules-v1",
            ),
        )
        assertTrue(json.contains("\"refs\":[\"evt-1\"]"))
        assertTrue(json.contains("\"rule_version\":\"mobility-rules-v1\""))
    }

    @Test
    fun rejectsInvalidFields() {
        assertThrows(IllegalArgumentException::class.java) {
            EnvelopeBuilder.build(sampleInput(bodyPosition = "KNEE"))
        }
        assertThrows(IllegalArgumentException::class.java) {
            EnvelopeBuilder.build(sampleInput(kind = "FALL_DETECTED"))
        }
        val tooMany = (1..33).associate { "f$it" to it }
        assertThrows(IllegalArgumentException::class.java) {
            EnvelopeBuilder.build(sampleInput(features = tooMany))
        }
        assertThrows(IllegalArgumentException::class.java) {
            EnvelopeBuilder.build(sampleInput(features = mapOf("nested" to listOf(1, 2))))
        }
    }

    @Test
    fun clockSyncedSerializesOffsetAndSyncedAt() {
        val input = sampleInput().copy(
            clockSync = ClockSync(
                ClockState.SYNCED,
                ClockSource.NETWORK,
                offsetMs = 0.0,
                syncedAt = "2026-12-17T12:00:00.000Z",
            ),
        )
        val json = EnvelopeBuilder.build(input)
        assertTrue(json.contains("\"clock_state\":\"SYNCED\""))
        assertTrue(json.contains("\"clock_sync\":{\"state\":\"SYNCED\",\"source\":\"NETWORK\",\"offset_ms\":0,\"synced_at\":\"2026-12-17T12:00:00.000Z\"}"))
    }

    @Test
    fun featuresAreEscapedAndNullsSerialized() {
        val json = EnvelopeBuilder.build(
            sampleInput(features = mapOf("label" to "a\"b\nc", "optional" to null)),
        )
        assertTrue(json.contains("\"features\":{\"label\":\"a\\\"b\\nc\",\"optional\":null}"))
    }
}
