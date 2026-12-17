package com.fallguard.mobile.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class HeartbeatTest {

    @Test
    fun firstHeartbeatIsDueImmediately() {
        val scheduler = HeartbeatScheduler(2_000L)
        assertTrue(scheduler.isDue(0L))
        assertEquals(1L, scheduler.markSent(0L))
        assertEquals(2_000L, scheduler.nextDueAtMs())
    }

    @Test
    fun heartbeatRespectsTwoSecondCadence() {
        val scheduler = HeartbeatScheduler(2_000L)
        scheduler.markSent(1_000L)
        assertFalse(scheduler.isDue(2_999L))
        assertTrue(scheduler.isDue(3_000L))
        assertEquals(2L, scheduler.markSent(3_000L))
    }

    @Test
    fun missedTicksDoNotBurst() {
        val scheduler = HeartbeatScheduler(2_000L)
        scheduler.markSent(0L)
        assertTrue(scheduler.isDue(10_000L))
        scheduler.markSent(10_000L)
        assertFalse(scheduler.isDue(10_200L))
        assertEquals(2L, scheduler.sequence)
    }

    @Test
    fun payloadMatchesFrozenHeartbeatV2Contract() {
        val payload = HeartbeatPayloadBuilder.build(
            sessionId = "SESSION_ID",
            deviceId = "android-demo-device",
            bodyPosition = "POCKET",
            sentAt = "2026-12-17T12:00:00.000Z",
            sequence = 1,
            active = true,
            quality = Quality("VALID"),
            clockSync = ClockSync(ClockState.UNSYNCED, ClockSource.NONE),
            capabilities = DeviceCapabilities.forPhone(true, 50.0, true, 50.0, false, null),
        )
        val expected = "{\"schema_version\":\"2.0\",\"session_id\":\"SESSION_ID\"," +
            "\"device_id\":\"android-demo-device\",\"device_kind\":\"PHONE_ANDROID\"," +
            "\"body_position\":\"POCKET\",\"sensors\":[" +
            "{\"sensor\":\"ACCEL\",\"available\":true,\"sampling_effective_hz\":50}," +
            "{\"sensor\":\"GYRO\",\"available\":true,\"sampling_effective_hz\":50}," +
            "{\"sensor\":\"BARO\",\"available\":false,\"sampling_effective_hz\":null}]," +
            "\"clock_state\":\"UNSYNCED\",\"sent_at\":\"2026-12-17T12:00:00.000Z\"," +
            "\"sequence\":1,\"active\":true," +
            "\"quality\":{\"state\":\"VALID\",\"reasons\":[]}}"
        assertEquals(expected, payload)
        // Campos do payload antigo/fora do contrato congelado não podem aparecer.
        assertFalse(payload.contains("\"heartbeat\""))
        assertFalse(payload.contains("\"source_id\""))
        assertFalse(payload.contains("\"input_mode\""))
        assertFalse(payload.contains("\"clock_sync\""))
        assertFalse(payload.contains("\"capabilities\""))
        assertFalse(payload.contains("\"note\""))
        assertFalse(payload.contains("\"received_at\""))
    }

    @Test
    fun degradedQualityRequiresReasons() {
        val payload = HeartbeatPayloadBuilder.build(
            sessionId = "SESSION_ID",
            deviceId = "android-demo-device",
            bodyPosition = "POCKET",
            sentAt = "2026-12-17T12:00:00.000Z",
            sequence = 2,
            active = true,
            quality = Quality("DEGRADED", listOf("insufficient_samples")),
            clockSync = ClockSync(ClockState.UNSYNCED, ClockSource.NONE),
            capabilities = DeviceCapabilities.forPhone(true, 50.0, true, 50.0, false, null),
        )
        assertTrue(payload.contains("\"quality\":{\"state\":\"DEGRADED\",\"reasons\":[\"insufficient_samples\"]}"))
    }

    @Test
    fun qualityRulesAreEnforced() {
        val caps = DeviceCapabilities.forPhone(true, 50.0, true, 50.0, false, null)
        val clock = ClockSync(ClockState.UNSYNCED, ClockSource.NONE)
        assertThrows(IllegalArgumentException::class.java) {
            HeartbeatPayloadBuilder.build(
                "SESSION_ID", "android-demo-device", "POCKET", "2026-12-17T12:00:00.000Z",
                1, true, Quality("VALID", listOf("motivo")), clock, caps,
            )
        }
        assertThrows(IllegalArgumentException::class.java) {
            HeartbeatPayloadBuilder.build(
                "SESSION_ID", "android-demo-device", "POCKET", "2026-12-17T12:00:00.000Z",
                1, true, Quality("INVALID"), clock, caps,
            )
        }
        assertThrows(IllegalArgumentException::class.java) {
            HeartbeatPayloadBuilder.build(
                "SESSION_ID", "android-demo-device", "POCKET", "2026-12-17T12:00:00.000Z",
                1, true, Quality("VALID"), clock, emptyList(),
            )
        }
        assertThrows(IllegalArgumentException::class.java) {
            HeartbeatPayloadBuilder.build(
                "sessão inválida", "android-demo-device", "POCKET", "2026-12-17T12:00:00.000Z",
                1, true, Quality("VALID"), clock, caps,
            )
        }
    }
}
