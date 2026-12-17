package com.fallguard.mobile.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ClockStateTest {

    @Test
    fun startsUnsyncedWithNoSource() {
        val tracker = ClockTracker()
        val clock = tracker.current(0L)
        assertEquals(ClockState.UNSYNCED, clock.state)
        assertEquals(ClockSource.NONE, clock.source)
        assertNull(clock.offsetMs)
    }

    @Test
    fun serverObservationWithinToleranceIsSynced() {
        val tracker = ClockTracker(maxOffsetMs = 2_000.0)
        val clock = tracker.observeServerTime(
            serverEpochMs = 1_000_500L,
            deviceEpochMs = 1_000_000L,
            elapsedRealtimeMs = 10L,
            isoAt = "2026-12-17T12:00:00.000Z",
        )
        assertEquals(ClockState.SYNCED, clock.state)
        assertEquals(ClockSource.NETWORK, clock.source)
        assertEquals(500.0, clock.offsetMs!!, 0.001)
        assertEquals("2026-12-17T12:00:00.000Z", clock.syncedAt)
    }

    @Test
    fun serverObservationBeyondToleranceIsUnsyncedWithoutSyncedAt() {
        val tracker = ClockTracker(maxOffsetMs = 2_000.0)
        val clock = tracker.observeServerTime(
            serverEpochMs = 1_010_000L,
            deviceEpochMs = 1_000_000L,
            elapsedRealtimeMs = 10L,
            isoAt = "2026-12-17T12:00:00.000Z",
        )
        assertEquals(ClockState.UNSYNCED, clock.state)
        assertEquals(ClockSource.NETWORK, clock.source)
        assertEquals(10_000.0, clock.offsetMs!!, 0.001)
        assertNull(clock.syncedAt)
    }

    @Test
    fun syncExpiresAfterMaxAge() {
        val tracker = ClockTracker(maxOffsetMs = 2_000.0, maxAgeMs = 1_000L)
        tracker.observeServerTime(1_000_000L, 1_000_000L, elapsedRealtimeMs = 100L, isoAt = "2026-12-17T12:00:00.000Z")
        assertEquals(ClockState.SYNCED, tracker.current(1_100L).state)
        val expired = tracker.current(1_101L)
        assertEquals(ClockState.UNSYNCED, expired.state)
        assertEquals(ClockSource.DEVICE, expired.source)
        assertNull(expired.syncedAt)
    }

    @Test
    fun deviceOnlyObservationIsUnsyncedDevice() {
        val tracker = ClockTracker()
        tracker.observeServerTime(1_000_000L, 1_000_000L, 100L, "2026-12-17T12:00:00.000Z")
        val clock = tracker.observeDeviceOnly()
        assertEquals(ClockState.UNSYNCED, clock.state)
        assertEquals(ClockSource.DEVICE, clock.source)
        assertEquals(ClockState.UNKNOWN, tracker.unknown().state)
    }
}
