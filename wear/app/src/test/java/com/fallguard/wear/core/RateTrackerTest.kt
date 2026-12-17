package com.fallguard.wear.core

import org.junit.Assert.assertEquals
import org.junit.Test

class RateTrackerTest {
    @Test
    fun measuresEffectiveHzInWindow() {
        val tracker = RateTracker(windowMs = 1_000L)
        for (t in 0..1_000 step 40) tracker.add(t.toLong())
        // 26 amostras em 1000 ms -> 25 Hz efetivo.
        assertEquals(25.0, tracker.hz(), 0.01)
    }

    @Test
    fun returnsZeroWithInsufficientSamples() {
        val tracker = RateTracker()
        assertEquals(0.0, tracker.hz(), 0.0)
        tracker.add(10)
        assertEquals(0.0, tracker.hz(), 0.0)
    }

    @Test
    fun evictsOldSamplesOutsideWindow() {
        val tracker = RateTracker(windowMs = 500L)
        tracker.add(0)
        tracker.add(10_000)
        tracker.add(10_040)
        assertEquals(25.0, tracker.hz(), 0.01)
    }
}
