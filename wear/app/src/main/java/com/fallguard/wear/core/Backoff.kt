package com.fallguard.wear.core

/** Backoff exponencial determinístico (sem jitter) para reenvio da fila local. */
object Backoff {
    fun delayMs(attempt: Int, baseMs: Long = 1_000L, maxMs: Long = 300_000L): Long {
        require(attempt >= 0) { "attempt deve ser >= 0" }
        require(baseMs > 0) { "baseMs deve ser > 0" }
        require(maxMs >= baseMs) { "maxMs deve ser >= baseMs" }
        var delay = baseMs
        var remaining = attempt
        while (remaining > 0 && delay < maxMs) {
            delay = if (delay > maxMs / 2) maxMs else delay * 2
            remaining--
        }
        return delay.coerceAtMost(maxMs)
    }
}
