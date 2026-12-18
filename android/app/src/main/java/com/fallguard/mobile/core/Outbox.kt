package com.fallguard.mobile.core

import java.util.Base64

object Backoff {
    /** Backoff exponencial determinístico: base * 2^(attempt-1), limitado a maxMs. */
    fun delayMs(attempt: Int, baseMs: Long = 1_000L, maxMs: Long = 60_000L): Long {
        require(attempt >= 1) { "attempt deve ser >= 1" }
        var delay = baseMs
        repeat(attempt - 1) {
            delay = if (delay >= maxMs) maxMs else delay * 2
        }
        return minOf(delay, maxMs)
    }
}

data class OutboxEntry(
    val key: String,
    val payload: String,
    val attempts: Int = 0,
    val nextAttemptAtMs: Long = 0L,
    /** Rota do gateway v1.2; padrão evidência. Heartbeats relayados usam /v1/v2/coverage/heartbeat. */
    val path: String = DEFAULT_EVIDENCE_PATH,
) {
    companion object {
        const val DEFAULT_EVIDENCE_PATH = "/v1/v2/evidence"
        const val HEARTBEAT_PATH = "/v1/v2/coverage/heartbeat"
    }
}

interface OutboxStore {
    fun load(): String?
    fun save(data: String)
}

class InMemoryOutboxStore(initial: String? = null) : OutboxStore {
    private var data: String? = initial
    override fun load(): String? = data
    override fun save(data: String) {
        this.data = data
    }
}

object OutboxCodec {
    private const val HEADER = "FG-OUTBOX-1"

    fun encode(entries: List<OutboxEntry>, confirmed: List<String>, droppedCount: Int): String {
        val sb = StringBuilder()
        sb.append(HEADER).append('\n')
        sb.append("dropped=").append(droppedCount).append('\n')
        for (key in confirmed) sb.append("C\t").append(b64(key)).append('\n')
        for (e in entries) {
            sb.append("P\t").append(e.attempts).append('\t').append(e.nextAttemptAtMs)
                .append('\t').append(b64(e.key)).append('\t').append(b64(e.payload))
                .append('\t').append(b64(e.path)).append('\n')
        }
        return sb.toString()
    }

    fun decode(data: String): Decoded {
        val lines = data.split('\n').filter { it.isNotEmpty() }
        if (lines.isEmpty() || lines[0] != HEADER) return Decoded(emptyList(), emptyList(), 0)
        var dropped = 0
        val entries = ArrayList<OutboxEntry>()
        val confirmed = ArrayList<String>()
        for (line in lines.drop(1)) {
            if (line.startsWith("dropped=")) {
                dropped = line.removePrefix("dropped=").toIntOrNull() ?: 0
                continue
            }
            val parts = line.split('\t')
            when (parts[0]) {
                "C" -> if (parts.size == 2) confirmed.add(unb64(parts[1]))
                "P" -> if (parts.size == 5 || parts.size == 6) {
                    val attempts = parts[1].toIntOrNull() ?: 0
                    val next = parts[2].toLongOrNull() ?: 0L
                    val path = if (parts.size == 6) unb64(parts[5]) else OutboxEntry.DEFAULT_EVIDENCE_PATH
                    entries.add(OutboxEntry(unb64(parts[3]), unb64(parts[4]), attempts, next, path))
                }
            }
        }
        return Decoded(entries, confirmed, dropped)
    }

    data class Decoded(val entries: List<OutboxEntry>, val confirmed: List<String>, val droppedCount: Int)

    private fun b64(s: String): String = Base64.getUrlEncoder().withoutPadding().encodeToString(s.toByteArray(Charsets.UTF_8))
    private fun unb64(s: String): String = String(Base64.getUrlDecoder().decode(s), Charsets.UTF_8)
}

/**
 * Fila local idempotente do outbox.
 *
 * - Chave de idempotência: `session_id|event_id` (contrato x-idempotency-key).
 * - Confirmação (ack) só deve ser chamada após resposta HTTP 2xx; antes disso a entrada
 *   permanece pendente e é reenviada com backoff.
 * - Chaves confirmadas ficam em cache limitado para não reenfileirar o mesmo evento.
 * - Tamanho limitado: ao encher, a pendência mais antiga é descartada e contabilizada.
 */
class OutboxQueue(
    private val store: OutboxStore,
    private val maxEntries: Int = 1_000,
    private val maxConfirmedKeys: Int = 512,
    private val backoff: (Int) -> Long = { Backoff.delayMs(it) },
) {
    private val pending = LinkedHashMap<String, OutboxEntry>()
    private val confirmed = LinkedHashSet<String>()
    var droppedCount: Int = 0
        private set

    init {
        restore()
    }

    fun key(sessionId: String, eventId: String): String = "$sessionId|$eventId"

    /** true se enfileirou; false se a chave já está pendente ou já foi confirmada. */
    fun enqueue(key: String, payload: String, nowMs: Long, path: String = OutboxEntry.DEFAULT_EVIDENCE_PATH): Boolean {
        require(key.isNotEmpty() && payload.isNotEmpty()) { "key e payload obrigatórios" }
        if (pending.containsKey(key) || confirmed.contains(key)) return false
        if (pending.size >= maxEntries) {
            val oldest = pending.keys.first()
            pending.remove(oldest)
            droppedCount++
        }
        pending[key] = OutboxEntry(key, payload, attempts = 0, nextAttemptAtMs = nowMs, path = path)
        persist()
        return true
    }

    /** Próxima entrada pronta para envio (FIFO entre as que já venceram o backoff). */
    fun nextDue(nowMs: Long): OutboxEntry? = pending.values.firstOrNull { it.nextAttemptAtMs <= nowMs }

    fun peekHead(): OutboxEntry? = pending.values.firstOrNull()

    /** Confirmação: chamar SOMENTE após resposta HTTP 2xx. */
    fun ack(key: String) {
        if (pending.remove(key) != null) {
            confirmed.add(key)
            while (confirmed.size > maxConfirmedKeys) confirmed.remove(confirmed.first())
            persist()
        }
    }

    /** Falha de envio: incrementa tentativas e agenda novo envio com backoff. */
    fun nack(key: String, nowMs: Long): OutboxEntry? {
        val entry = pending[key] ?: return null
        val attempts = entry.attempts + 1
        val updated = entry.copy(attempts = attempts, nextAttemptAtMs = nowMs + backoff(attempts))
        pending[key] = updated
        persist()
        return updated
    }

    fun size(): Int = pending.size
    fun isPending(key: String): Boolean = pending.containsKey(key)
    fun isConfirmed(key: String): Boolean = confirmed.contains(key)
    fun nextAttemptAtMs(key: String): Long? = pending[key]?.nextAttemptAtMs
    fun attempts(key: String): Int? = pending[key]?.attempts

    private fun persist() {
        store.save(OutboxCodec.encode(pending.values.toList(), confirmed.toList(), droppedCount))
    }

    private fun restore() {
        val data = store.load() ?: return
        val decoded = OutboxCodec.decode(data)
        pending.clear()
        confirmed.clear()
        for (entry in decoded.entries) pending[entry.key] = entry
        confirmed.addAll(decoded.confirmed)
        droppedCount = decoded.droppedCount
    }
}
