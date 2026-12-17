package com.fallguard.wear.core

import org.junit.Assert.assertEquals
import org.junit.Test

class BackoffTest {
    @Test
    fun growsExponentiallyAndCaps() {
        assertEquals(1_000L, Backoff.delayMs(0, baseMs = 1_000, maxMs = 10_000))
        assertEquals(2_000L, Backoff.delayMs(1, baseMs = 1_000, maxMs = 10_000))
        assertEquals(4_000L, Backoff.delayMs(2, baseMs = 1_000, maxMs = 10_000))
        assertEquals(8_000L, Backoff.delayMs(3, baseMs = 1_000, maxMs = 10_000))
        assertEquals(10_000L, Backoff.delayMs(4, baseMs = 1_000, maxMs = 10_000))
        assertEquals(10_000L, Backoff.delayMs(50, baseMs = 1_000, maxMs = 10_000))
    }
}
