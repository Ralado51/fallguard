package com.fallguard.mobile.core

import java.util.Base64

/**
 * Caixa de entrada persistente do canal relógio–Android (M12, experimental).
 *
 * O relógio envia envelope v2 e heartbeat v2 pelo Wear OS Data Layer (MessageClient) para os
 * paths abaixo. O receptor no celular grava aqui, sem token, e o CaptureService (que detém o
 * token em memória) drena para a mesma fila idempotente do outbox. Chave de deduplicação:
 * - envelope: `session_id|event_id`
 * - heartbeat: `session_id|hb|device_id|sequence`
 * Mensagens fora dos paths permitidos, payload vazio/grande demais ou sem os campos de
 * identificação são rejeitadas (nunca se adivinha chave). Nenhum payload é logado.
 */
object RelayPaths {
    const val ENVELOPE = "/fallguard/v2/envelope"
    const val HEARTBEAT = "/fallguard/v2/heartbeat"
    val ALLOWED: Set<String> = setOf(ENVELOPE, HEARTBEAT)
}

data class RelayMessage(
    val key: String,
    val path: String,
    val payload: String,
    val createdAtMs: Long = 0L,
)

class RelayInbox(
    private val store: OutboxStore,
    private val maxEntries: Int = 500,
    private val maxPayloadBytes: Int = 16 * 1024,
) {
    private val pending = LinkedHashMap<String, RelayMessage>()
    private val seen = LinkedHashSet<String>()
    var droppedCount: Int = 0
        private set

    init {
        restore()
    }

    /**
     * Aceita uma mensagem relayada. Retorna true se ficou pendente para drenagem; false se
     * path inválido, payload inválido ou chave já vista (duplicata do relógio).
     */
    fun accept(path: String, payload: String, nowMs: Long): Boolean {
        if (path !in RelayPaths.ALLOWED) return false
        if (payload.isBlank() || payload.toByteArray(Charsets.UTF_8).size > maxPayloadBytes) return false
        val key = keyFor(path, payload) ?: return false
        if (pending.containsKey(key) || seen.contains(key)) return false
        if (pending.size >= maxEntries) {
            val oldest = pending.keys.first()
            pending.remove(oldest)
            droppedCount++
        }
        pending[key] = RelayMessage(key, path, payload, nowMs)
        persist()
        return true
    }

    /** Move todos os pendentes para a fila idempotente do outbox e limpa esta caixa. */
    fun drainTo(queue: OutboxQueue, nowMs: Long): Int {
        if (pending.isEmpty()) return 0
        var moved = 0
        for (msg in pending.values.toList()) {
            val enqueued = queue.enqueue(msg.key, msg.payload, nowMs, gatewayPath(msg.path))
            seen.add(msg.key)
            while (seen.size > maxSeenKeys) seen.remove(seen.first())
            pending.remove(msg.key)
            if (enqueued) moved++
        }
        persist()
        return moved
    }

    fun size(): Int = pending.size
    fun isPending(key: String): Boolean = pending.containsKey(key)

    private fun persist() {
        val sb = StringBuilder()
        sb.append(HEADER).append('\n')
        sb.append("dropped=").append(droppedCount).append('\n')
        for (k in seen) sb.append("S\t").append(b64(k)).append('\n')
        for (m in pending.values) {
            sb.append("P\t").append(m.createdAtMs).append('\t').append(b64(m.key)).append('\t')
                .append(b64(m.path)).append('\t').append(b64(m.payload)).append('\n')
        }
        store.save(sb.toString())
    }

    private fun restore() {
        val data = store.load() ?: return
        val lines = data.split('\n').filter { it.isNotEmpty() }
        if (lines.isEmpty() || lines[0] != HEADER) return
        for (line in lines.drop(1)) {
            if (line.startsWith("dropped=")) {
                droppedCount = line.removePrefix("dropped=").toIntOrNull() ?: 0
                continue
            }
            val parts = line.split('\t')
            when (parts[0]) {
                "S" -> if (parts.size == 2) seen.add(unb64(parts[1]))
                "P" -> if (parts.size == 5) {
                    val created = parts[1].toLongOrNull() ?: 0L
                    val msg = RelayMessage(unb64(parts[2]), unb64(parts[3]), unb64(parts[4]), created)
                    pending[msg.key] = msg
                }
            }
        }
    }

    companion object {
        private const val HEADER = "FG-RELAY-1"
        private const val maxSeenKeys = 512

        fun gatewayPath(relayPath: String): String = when (relayPath) {
            RelayPaths.HEARTBEAT -> OutboxEntry.HEARTBEAT_PATH
            else -> OutboxEntry.DEFAULT_EVIDENCE_PATH
        }

        fun keyFor(path: String, payload: String): String? = when (path) {
            RelayPaths.ENVELOPE -> {
                val session = extractString(payload, "session_id")
                val event = extractString(payload, "event_id")
                if (session.isNullOrEmpty() || event.isNullOrEmpty()) null else "$session|$event"
            }
            RelayPaths.HEARTBEAT -> {
                val session = extractString(payload, "session_id")
                val device = extractString(payload, "device_id")
                val seq = extractNumber(payload, "sequence")
                if (session.isNullOrEmpty() || device.isNullOrEmpty() || seq == null) null
                else "$session|hb|$device|$seq"
            }
            else -> null
        }

        private fun extractString(json: String, field: String): String? {
            val re = Regex("\"${Regex.escape(field)}\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\"")
            return re.find(json)?.groupValues?.get(1)
        }

        private fun extractNumber(json: String, field: String): String? {
            val re = Regex("\"${Regex.escape(field)}\"\\s*:\\s*(\\d+)")
            return re.find(json)?.groupValues?.get(1)
        }

        private fun b64(s: String): String =
            Base64.getUrlEncoder().withoutPadding().encodeToString(s.toByteArray(Charsets.UTF_8))

        private fun unb64(s: String): String = String(Base64.getUrlDecoder().decode(s), Charsets.UTF_8)
    }
}
