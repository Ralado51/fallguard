package com.fallguard.wear.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class HeartbeatTest {
    private val caps = listOf(
        SensorCapability("ACCEL", true, 25.0, note = null),
        SensorCapability("GYRO", false, null, note = "gyroscope_not_present"),
    )

    @Test
    fun payloadMatchesFrozenHeartbeatV2Contract() {
        val payload = Heartbeat.payload(
            deviceId = "galaxy-watch-test",
            sessionId = "session-test-1",
            observedAtMs = 1_766_000_000_000L,
            sequence = 3,
            active = true,
            clockSync = ClockSync(ClockState.UNSYNCED),
            capabilities = caps,
            quality = Quality("VALID"),
        )
        val expected = "{\"schema_version\":\"2.0\",\"session_id\":\"session-test-1\"," +
            "\"device_id\":\"galaxy-watch-test\",\"device_kind\":\"WEAR_OS\"," +
            "\"body_position\":\"WRIST\",\"sensors\":[" +
            "{\"sensor\":\"ACCEL\",\"available\":true,\"sampling_effective_hz\":25.0}," +
            "{\"sensor\":\"GYRO\",\"available\":false,\"sampling_effective_hz\":null}]," +
            "\"clock_state\":\"UNSYNCED\",\"sent_at\":\"2025-12-17T19:33:20.000Z\"," +
            "\"sequence\":3,\"active\":true," +
            "\"quality\":{\"state\":\"VALID\",\"reasons\":[]}}"
        assertEquals(expected, Heartbeat.toJson(payload))
        // Campos antigos/fora do contrato congelado não podem aparecer.
        assertFalse(expected.contains("\"observed_at\""))
        assertFalse(expected.contains("\"clock_sync\""))
        assertFalse(expected.contains("\"capabilities\""))
        assertFalse(expected.contains("\"transport\""))
        assertFalse(expected.contains("\"app_version\""))
        assertFalse(expected.contains("\"note\""))
        assertFalse(expected.contains("\"received_at\""))
    }

    @Test
    fun degradedQualityRequiresReasons() {
        val payload = Heartbeat.payload(
            deviceId = "galaxy-watch-test",
            sessionId = "session-test-1",
            observedAtMs = 1_766_000_000_000L,
            sequence = 1,
            active = false,
            clockSync = ClockSync(ClockState.SYNCED, ClockSource.NETWORK, 0.0, "2025-12-17T19:33:20.000Z"),
            capabilities = caps,
            quality = Quality("DEGRADED", listOf("low_sample_rate")),
        )
        val json = Heartbeat.toJson(payload)
        assertTrue(json.contains("\"clock_state\":\"SYNCED\""))
        assertTrue(json.contains("\"active\":false"))
        assertTrue(json.contains("\"quality\":{\"state\":\"DEGRADED\",\"reasons\":[\"low_sample_rate\"]}"))
    }

    @Test
    fun qualityAndInputRulesAreEnforced() {
        val clock = ClockSync(ClockState.UNSYNCED)
        assertThrows(IllegalArgumentException::class.java) {
            Heartbeat.payload("d", "s", 0L, 1, true, clock, caps, Quality("VALID", listOf("motivo")))
        }
        assertThrows(IllegalArgumentException::class.java) {
            Heartbeat.payload("d", "s", 0L, 1, true, clock, caps, Quality("INVALID"))
        }
        assertThrows(IllegalArgumentException::class.java) {
            Heartbeat.payload("d", "s", 0L, 1, true, clock, emptyList(), Quality("VALID"))
        }
        assertThrows(IllegalArgumentException::class.java) {
            Heartbeat.payload("d", "sessão inválida", 0L, 1, true, clock, caps, Quality("VALID"))
        }
        assertThrows(IllegalArgumentException::class.java) {
            Heartbeat.payload("", "s", 0L, 1, true, clock, caps, Quality("VALID"))
        }
    }
}
