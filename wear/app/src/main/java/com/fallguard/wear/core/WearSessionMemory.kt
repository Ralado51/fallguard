package com.fallguard.wear.core

import java.util.concurrent.CopyOnWriteArrayList

/** Sessão ativa no relógio: recebida do celular e mantida SOMENTE em memória. */
data class WearSession(
    val baseUrl: String,
    val sessionId: String,
    val subjectRef: String,
    val token: String,
    val bodyPosition: String,
    val deviceId: String,
)

/**
 * Guarda a sessão pareada apenas na memória do processo (nunca em SharedPreferences,
 * arquivo, log ou Toast). Se o processo morrer, o relógio volta a "Aguardando o celular".
 */
object WearSessionMemory {
    @Volatile
    private var session: WearSession? = null

    @Volatile
    var lastError: String? = null
        private set

    private val listeners = CopyOnWriteArrayList<() -> Unit>()

    fun current(): WearSession? = session

    fun setSession(value: WearSession) {
        session = value
        lastError = null
        notifyListeners()
    }

    fun setError(message: String) {
        lastError = message
        notifyListeners()
    }

    fun clear() {
        session = null
        lastError = null
        notifyListeners()
    }

    fun addListener(listener: () -> Unit) {
        listeners.add(listener)
    }

    fun removeListener(listener: () -> Unit) {
        listeners.remove(listener)
    }

    private fun notifyListeners() {
        for (listener in listeners) {
            runCatching { listener() }
        }
    }
}
