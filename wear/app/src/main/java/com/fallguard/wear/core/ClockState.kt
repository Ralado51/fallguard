package com.fallguard.wear.core

import kotlin.math.abs

/**
 * Relógio do relógio + clock_state (contracts/v1.2/capabilities.v2.json).
 *
 * Regras:
 * - nunca sincronizado -> UNSYNCED (source NONE)
 * - sincronizado há mais de maxSyncAgeMs -> UNSYNCED (sync expirado)
 * - offset absoluto acima de maxOffsetMs -> UNKNOWN (não confiamos no relógio)
 * - caso contrário -> SYNCED com offset_ms e synced_at
 */
class ClockTracker(
    private val maxSyncAgeMs: Long = DEFAULT_MAX_SYNC_AGE_MS,
    private val maxOffsetMs: Double = DEFAULT_MAX_OFFSET_MS,
) {
    private var syncedAtDeviceMs: Long? = null
    private var offsetMs: Double = 0.0
    private var source: ClockSource = ClockSource.NONE

    fun onSync(deviceTimeMs: Long, referenceTimeMs: Long, source: ClockSource = ClockSource.NETWORK) {
        require(source != ClockSource.NONE) { "source de sincronização não pode ser NONE" }
        syncedAtDeviceMs = deviceTimeMs
        offsetMs = (referenceTimeMs - deviceTimeMs).toDouble()
        this.source = source
    }

    fun reset() {
        syncedAtDeviceMs = null
        offsetMs = 0.0
        source = ClockSource.NONE
    }

    fun current(nowDeviceMs: Long): ClockSync {
        val syncedAt = syncedAtDeviceMs ?: return ClockSync(ClockState.UNSYNCED, ClockSource.NONE)
        val syncedAtUtc = Iso8601.formatUtc(syncedAt)
        if (nowDeviceMs - syncedAt > maxSyncAgeMs) {
            return ClockSync(ClockState.UNSYNCED, source, offsetMs, syncedAtUtc)
        }
        if (abs(offsetMs) > maxOffsetMs) {
            return ClockSync(ClockState.UNKNOWN, source, offsetMs, syncedAtUtc)
        }
        return ClockSync(ClockState.SYNCED, source, offsetMs, syncedAtUtc)
    }

    /** Instante observado em UTC corrigido pelo offset conhecido (0 se não houver sync). */
    fun observedAtMs(nowDeviceMs: Long): Long = (nowDeviceMs + offsetMs).toLong()

    companion object {
        const val DEFAULT_MAX_SYNC_AGE_MS = 24L * 60L * 60L * 1000L
        const val DEFAULT_MAX_OFFSET_MS = 2_000.0
    }
}
