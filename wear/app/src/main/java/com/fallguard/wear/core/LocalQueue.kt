package com.fallguard.wear.core

import java.io.File
import java.security.MessageDigest

data class QueuedEvent(
    val key: String,
    val sessionId: String,
    val eventId: String,
    val envelopeJson: String,
    val attempts: Int,
    val nextAttemptAtMs: Long,
    val enqueuedAtMs: Long,
)

/**
 * Fila local idempotente e limitada, persistida em disco (um arquivo por chave).
 * Idempotência = (session_id, event_id), igual ao contrato v2. Reenfileirar a mesma chave é
 * ignorado (não duplica). Quando atinge maxSize, descarta o mais antigo por enqueuedAtMs.
 * Persistência em texto simples: 5 linhas por arquivo (metadados + envelope JSON em 1 linha).
 */
class LocalQueue(
    private val dir: File,
    private val maxSize: Int = DEFAULT_MAX_SIZE,
    private val clock: () -> Long = System::currentTimeMillis,
) {
    private val entries = LinkedHashMap<String, QueuedEvent>()
    var evictedCount: Int = 0
        private set
    var duplicateCount: Int = 0
        private set

    init {
        require(maxSize > 0) { "maxSize deve ser > 0" }
        dir.mkdirs()
        load()
    }

    fun key(sessionId: String, eventId: String): String = "$sessionId|$eventId"

    @Synchronized
    fun enqueue(sessionId: String, eventId: String, envelopeJson: String, nowMs: Long = clock()): Boolean {
        val k = key(sessionId, eventId)
        if (entries.containsKey(k)) {
            duplicateCount++
            return false
        }
        while (entries.size >= maxSize) {
            val oldest = entries.values.minByOrNull { it.enqueuedAtMs } ?: break
            entries.remove(oldest.key)
            File(dir, fileName(oldest.key)).delete()
            evictedCount++
        }
        val event = QueuedEvent(
            key = k,
            sessionId = sessionId,
            eventId = eventId,
            envelopeJson = envelopeJson,
            attempts = 0,
            nextAttemptAtMs = nowMs,
            enqueuedAtMs = nowMs,
        )
        entries[k] = event
        persist(event)
        return true
    }

    @Synchronized
    fun contains(sessionId: String, eventId: String): Boolean = entries.containsKey(key(sessionId, eventId))

    @Synchronized
    fun size(): Int = entries.size

    /** Eventos prontos para envio (nextAttemptAtMs <= nowMs), mais antigos primeiro. */
    @Synchronized
    fun due(nowMs: Long = clock()): List<QueuedEvent> =
        entries.values.filter { it.nextAttemptAtMs <= nowMs }.sortedBy { it.enqueuedAtMs }

    @Synchronized
    fun all(): List<QueuedEvent> = entries.values.sortedBy { it.enqueuedAtMs }

    @Synchronized
    fun markSent(sessionId: String, eventId: String) {
        val k = key(sessionId, eventId)
        entries.remove(k)
        File(dir, fileName(k)).delete()
    }

    @Synchronized
    fun markFailed(sessionId: String, eventId: String, nowMs: Long = clock(), baseMs: Long = 1_000L, maxMs: Long = 300_000L) {
        val k = key(sessionId, eventId)
        val current = entries[k] ?: return
        val attempts = current.attempts + 1
        val updated = current.copy(
            attempts = attempts,
            // 1ª falha (attempts == 1) agenda baseMs; 2ª agenda 2*baseMs; etc.
            nextAttemptAtMs = nowMs + Backoff.delayMs(attempts - 1, baseMs, maxMs),
        )
        entries[k] = updated
        persist(updated)
    }

    private fun load() {
        val files = dir.listFiles { f -> f.isFile && f.name.endsWith(SUFFIX) } ?: return
        for (file in files) {
            val lines = runCatching { file.readLines() }.getOrNull() ?: continue
            if (lines.size < 5) {
                file.delete()
                continue
            }
            val k = lines[3]
            val parts = k.split("|", limit = 2)
            if (parts.size != 2) {
                file.delete()
                continue
            }
            val event = QueuedEvent(
                key = k,
                sessionId = parts[0],
                eventId = parts[1],
                envelopeJson = lines.drop(4).joinToString("\n"),
                attempts = lines[0].toIntOrNull() ?: 0,
                nextAttemptAtMs = lines[1].toLongOrNull() ?: 0L,
                enqueuedAtMs = lines[2].toLongOrNull() ?: 0L,
            )
            entries[k] = event
        }
    }

    private fun persist(event: QueuedEvent) {
        dir.mkdirs()
        val content = buildString {
            append(event.attempts).append('\n')
            append(event.nextAttemptAtMs).append('\n')
            append(event.enqueuedAtMs).append('\n')
            append(event.key).append('\n')
            append(event.envelopeJson)
        }
        File(dir, fileName(event.key)).writeText(content)
    }

    private fun fileName(key: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(key.toByteArray(Charsets.UTF_8))
        return digest.joinToString("") { "%02x".format(it) } + SUFFIX
    }

    companion object {
        const val DEFAULT_MAX_SIZE = 500
        private const val SUFFIX = ".q"
    }
}
