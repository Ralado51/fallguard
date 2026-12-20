package com.fallguard.wear.transport

/**
 * Tenta o envio direto por HTTPS; se falhar de forma retentável (ex.: sem rede), usa o relay
 * via celular já existente (`PhoneRelayTransport` → `WearRelayListenerService`). Erros
 * permanentes do servidor não caem no relay. Nenhum token é logado.
 */
class FallbackTransport(
    private val primary: EventTransport,
    private val fallback: EventTransport,
) : EventTransport {
    override val name: String = primary.name

    override fun send(envelopeJson: String): SendResult {
        val direct = primary.send(envelopeJson)
        if (direct !is SendResult.Retryable) return direct
        return if (fallback.send(envelopeJson) is SendResult.Sent) SendResult.Sent else direct
    }

    override fun sendHeartbeat(heartbeatJson: String): SendResult {
        val direct = primary.sendHeartbeat(heartbeatJson)
        if (direct !is SendResult.Retryable) return direct
        return if (fallback.sendHeartbeat(heartbeatJson) is SendResult.Sent) SendResult.Sent else direct
    }

    override fun fetchServerTimeMs(): Long? = primary.fetchServerTimeMs()
}
