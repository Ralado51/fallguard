package com.fallguard.wear.sync

import com.fallguard.wear.core.LocalQueue
import com.fallguard.wear.transport.EventTransport
import com.fallguard.wear.transport.SendResult

data class DrainReport(val sent: Int, val retried: Int, val dropped: Int)

/**
 * Esvazia a fila local respeitando backoff. Falha retentável agenda novo envio com backoff
 * exponencial; falha permanente (ex.: 4xx de contrato) é descartada com contagem para não
 * bloquear a fila para sempre.
 */
class QueueSender(
    private val queue: LocalQueue,
    private val transport: EventTransport,
) {
    fun drain(nowMs: Long = System.currentTimeMillis()): DrainReport {
        var sent = 0
        var retried = 0
        var dropped = 0
        for (event in queue.due(nowMs)) {
            when (transport.send(event.envelopeJson)) {
                is SendResult.Sent -> {
                    queue.markSent(event.sessionId, event.eventId)
                    sent++
                }
                is SendResult.Retryable -> {
                    queue.markFailed(event.sessionId, event.eventId, nowMs)
                    retried++
                }
                is SendResult.Permanent -> {
                    queue.markSent(event.sessionId, event.eventId)
                    dropped++
                }
            }
        }
        return DrainReport(sent, retried, dropped)
    }

    fun heartbeat(heartbeatJson: String): SendResult = transport.sendHeartbeat(heartbeatJson)
}
