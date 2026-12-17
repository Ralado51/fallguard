package com.fallguard.wear.transport

import android.content.Context
import com.google.android.gms.wearable.Wearable

/**
 * Transporte VIA_PHONE pelo Wear OS Data Layer (MessageClient).
 * O receptor no celular NÃO faz parte deste módulo (limitação registrada no README): sem o app
 * do celular escutando o path, o envio falha de forma retentável e a fila local preserva os
 * eventos com backoff. Nenhum dado vai para a nuvem do Google além do transporte do Data Layer.
 */
class PhoneRelayTransport(private val context: Context) : EventTransport {
    override val name: String = "VIA_PHONE"
    private val messageClient = Wearable.getMessageClient(context)

    override fun send(envelopeJson: String): SendResult = relay(PATH_ENVELOPE, envelopeJson)

    override fun sendHeartbeat(heartbeatJson: String): SendResult = relay(PATH_HEARTBEAT, heartbeatJson)

    private fun relay(path: String, payload: String): SendResult {
        return runCatching {
            val nodes = Wearable.getNodeClient(context).connectedNodes.awaitCompat()
            val node = nodes.firstOrNull() ?: return SendResult.Retryable("no_connected_phone_node")
            messageClient.sendMessage(node.id, path, payload.toByteArray(Charsets.UTF_8)).awaitCompat()
            SendResult.Sent
        }.getOrElse { e ->
            SendResult.Retryable("wear_data_layer: " + e.javaClass.simpleName)
        }
    }

    private fun <T> com.google.android.gms.tasks.Task<T>.awaitCompat(): T {
        val latch = java.util.concurrent.CountDownLatch(1)
        var result: T? = null
        var error: Exception? = null
        addOnCompleteListener { task ->
            try {
                if (task.isSuccessful) result = task.result else error = task.exception
            } finally {
                latch.countDown()
            }
        }
        latch.await(10, java.util.concurrent.TimeUnit.SECONDS)
        error?.let { throw it }
        @Suppress("UNCHECKED_CAST")
        return result as T
    }

    companion object {
        const val PATH_ENVELOPE = "/fallguard/v2/envelope"
        const val PATH_HEARTBEAT = "/fallguard/v2/heartbeat"
    }
}
