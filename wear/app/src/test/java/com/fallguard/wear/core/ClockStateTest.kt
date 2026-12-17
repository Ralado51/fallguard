package com.fallguard.wear.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ClockStateTest {
    @Test
    fun neverSyncedIsUnsyncedWithSourceNone() {
        val tracker = ClockTracker()
        val sync = tracker.current(nowDeviceMs = 10_000)
        assertEquals(ClockState.UNSYNCED, sync.state)
        assertEquals(ClockSource.NONE, sync.source)
        assertNull(sync.offsetMs)
        assertNull(sync.syncedAt)
    }

    @Test
    fun freshSyncIsSyncedWithOffsetAndTimestamp() {
        val tracker = ClockTracker()
        tracker.onSync(deviceTimeMs = 1_000_000, referenceTimeMs = 1_000_500, source = ClockSource.NETWORK)
        val sync = tracker.current(nowDeviceMs = 1_001_000)
        assertEquals(ClockState.SYNCED, sync.state)
        assertEquals(ClockSource.NETWORK, sync.source)
        assertEquals(500.0, sync.offsetMs!!, 0.001)
        assertEquals(Iso8601.formatUtc(1_000_000), sync.syncedAt)
        assertEquals(1_001_500L, tracker.observedAtMs(1_001_000))
    }

    @Test
    fun expiredSyncFallsBackToUnsynced() {
        val tracker = ClockTracker(maxSyncAgeMs = 1_000L)
        tracker.onSync(deviceTimeMs = 0, referenceTimeMs = 0, source = ClockSource.NETWORK)
        assertEquals(ClockState.SYNCED, tracker.current(1_000).state)
        assertEquals(ClockState.UNSYNCED, tracker.current(1_001).state)
    }

    @Test
    fun excessiveOffsetIsUnknown() {
        val tracker = ClockTracker(maxOffsetMs = 2_000.0)
        tracker.onSync(deviceTimeMs = 0, referenceTimeMs = 5_000, source = ClockSource.NETWORK)
        assertEquals(ClockState.UNKNOWN, tracker.current(100).state)
    }

    @Test
    fun resetClearsSync() {
        val tracker = ClockTracker()
        tracker.onSync(0, 0, ClockSource.DEVICE)
        assertEquals(ClockState.SYNCED, tracker.current(0).state)
        tracker.reset()
        assertEquals(ClockState.UNSYNCED, tracker.current(0).state)
        assertEquals(ClockSource.NONE, tracker.current(0).source)
    }
}
