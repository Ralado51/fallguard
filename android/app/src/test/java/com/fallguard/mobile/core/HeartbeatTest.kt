package com.fallguard.mobile.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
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
    fun payloadContainsV2DeviceClockAndCapabilityFields() {
        val payload = HeartbeatPayloadBuilder.build(
            deviceId = "android-demo-device",
            bodyPosition = "POCKET",
            sourceId = "fallguard-android-imu",
            inputMode = "SYNTHETIC",
            sentAt = "2026-12-17T12:00:00.000Z",
            sequence = 1,
            active = true,
            quality = Quality("VALID"),
            clockSync = ClockSync(ClockState.UNSYNCED, ClockSource.NONE),
            capabilities = DeviceCapabilities.forPhone(true, 50.0, true, 50.0, false, null),
            samplingEffectiveHz = 50.0,
        )
        assertTrue(payload.startsWith("{"))
        assertTrue(payload.endsWith("}"))
        assertTrue(payload.contains("\"schema_version\":\"2.0\""))
        assertTrue(payload.contains("\"heartbeat\":true"))
        assertTrue(payload.contains("\"device_kind\":\"PHONE_ANDROID\""))
        assertTrue(payload.contains("\"body_position\":\"POCKET\""))
        assertTrue(payload.contains("\"clock_state\":\"UNSYNCED\""))
        assertTrue(payload.contains("\"sequence\":1"))
        assertTrue(payload.contains("\"active\":true"))
        assertTrue(payload.contains("\"sensor\":\"BARO\",\"available\":false"))
        assertTrue(payload.contains("\"sampling_effective_hz\":50"))
    }
}
