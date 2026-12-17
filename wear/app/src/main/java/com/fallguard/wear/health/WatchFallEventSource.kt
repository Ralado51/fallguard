package com.fallguard.wear.health

/**
 * Fonte opcional de evento nativo de queda do relógio (Health Services).
 * Qualquer evento daqui é do algoritmo do relógio, não do FallGuard (ver WatchFallEvent).
 */
interface WatchFallEventSource {
    fun isAvailable(): Boolean

    /** Retorna true se o listener foi registrado. */
    fun start(onWatchFall: (detectedAtMs: Long) -> Unit): Boolean

    fun stop()
}
