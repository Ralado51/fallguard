package com.fallguard.wear.transport

sealed class SendResult {
    object Sent : SendResult()
    data class Retryable(val reason: String) : SendResult()
    data class Permanent(val reason: String) : SendResult()
}

interface EventTransport {
    /** Nome do transporte conforme capabilities.v2.json: HTTPS_DIRECT ou VIA_PHONE. */
    val name: String

    fun send(envelopeJson: String): SendResult

    fun sendHeartbeat(heartbeatJson: String): SendResult

    /** Tenta obter hora de referência do servidor (Date HTTP) para clock_state. */
    fun fetchServerTimeMs(): Long? = null
}
