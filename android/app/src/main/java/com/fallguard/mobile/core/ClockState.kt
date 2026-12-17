package com.fallguard.mobile.core

enum class ClockState { SYNCED, UNSYNCED, UNKNOWN }

enum class ClockSource { NTP, NETWORK, DEVICE, NONE }

data class ClockSync(
    val state: ClockState,
    val source: ClockSource,
    val offsetMs: Double? = null,
    val syncedAt: String? = null,
)

/**
 * Rastreador puro de sincronização de relógio do aparelho.
 *
 * O celular não tem NTP confiável aqui: usa o relógio do servidor (ex.: cabeçalho HTTP Date)
 * como observação. Antes de qualquer observação o estado é UNSYNCED/NONE — nunca SYNCED por
 * suposição. A sincronização expira após [maxAgeMs].
 */
class ClockTracker(
    private val maxOffsetMs: Double = 2_000.0,
    private val maxAgeMs: Long = 15 * 60 * 1000L,
) {
    private var last: ClockSync = ClockSync(ClockState.UNSYNCED, ClockSource.NONE)
    private var observedAtElapsedMs: Long? = null

    fun observeServerTime(
        serverEpochMs: Long,
        deviceEpochMs: Long,
        elapsedRealtimeMs: Long,
        isoAt: String,
    ): ClockSync {
        val offset = (serverEpochMs - deviceEpochMs).toDouble()
        val state = if (Math.abs(offset) <= maxOffsetMs) ClockState.SYNCED else ClockState.UNSYNCED
        last = ClockSync(
            state = state,
            source = ClockSource.NETWORK,
            offsetMs = offset,
            syncedAt = if (state == ClockState.SYNCED) isoAt else null,
        )
        observedAtElapsedMs = elapsedRealtimeMs
        return last
    }

    fun observeDeviceOnly(): ClockSync {
        last = ClockSync(ClockState.UNSYNCED, ClockSource.DEVICE)
        observedAtElapsedMs = null
        return last
    }

    fun current(nowElapsedMs: Long): ClockSync {
        val at = observedAtElapsedMs ?: return last
        if (last.state == ClockState.SYNCED && nowElapsedMs - at > maxAgeMs) {
            last = ClockSync(ClockState.UNSYNCED, ClockSource.DEVICE, last.offsetMs, null)
        }
        return last
    }

    fun unknown(): ClockSync = ClockSync(ClockState.UNKNOWN, ClockSource.NONE)
}
