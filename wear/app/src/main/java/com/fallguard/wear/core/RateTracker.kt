package com.fallguard.wear.core

import java.util.ArrayDeque

/** Mede a taxa efetiva de amostragem (Hz) numa janela deslizante de timestamps. */
class RateTracker(private val windowMs: Long = 2_000L) {
    private val timestamps = ArrayDeque<Long>()

    @Synchronized
    fun add(tMs: Long) {
        timestamps.addLast(tMs)
        while (timestamps.isNotEmpty() && tMs - timestamps.first() > windowMs) {
            timestamps.removeFirst()
        }
    }

    @Synchronized
    fun hz(): Double {
        if (timestamps.size < 2) return 0.0
        val spanMs = timestamps.last() - timestamps.first()
        if (spanMs <= 0L) return 0.0
        return (timestamps.size - 1) * 1000.0 / spanMs
    }

    @Synchronized
    fun clear() = timestamps.clear()
}
