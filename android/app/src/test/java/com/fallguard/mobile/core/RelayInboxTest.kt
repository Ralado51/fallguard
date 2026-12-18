package com.fallguard.mobile.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class RelayInboxTest {

    private val envelope =
        "{\"event_id\":\"evt-wear-1\",\"session_id\":\"S1\",\"device_id\":\"wear-01\",\"sequence\":1}"
    private val heartbeat =
        "{\"session_id\":\"S1\",\"device_id\":\"wear-01\",\"sent_at\":\"2026-12-18T00:00:00.000Z\",\"sequence\":7}"

    @Test
    fun acceptsEnvelopeAndHeartbeatWithDistinctKeys() {
        val inbox = RelayInbox(InMemoryOutboxStore())
        assertTrue(inbox.accept(RelayPaths.ENVELOPE, envelope, 10L))
        assertTrue(inbox.accept(RelayPaths.HEARTBEAT, heartbeat, 11L))
        assertEquals(2, inbox.size())
        assertTrue(inbox.isPending("S1|evt-wear-1"))
        assertTrue(inbox.isPending("S1|hb|wear-01|7"))
    }

    @Test
    fun rejectsUnknownPathAndMalformedPayload() {
        val inbox = RelayInbox(InMemoryOutboxStore())
        assertFalse(inbox.accept("/fallguard/v2/outro", envelope, 1L))
        assertFalse(inbox.accept(RelayPaths.ENVELOPE, "{}", 1L))
        assertFalse(inbox.accept(RelayPaths.HEARTBEAT, "{\"session_id\":\"S1\"}", 1L))
        assertFalse(inbox.accept(RelayPaths.ENVELOPE, "", 1L))
        assertEquals(0, inbox.size())
    }

    @Test
    fun rejectsOversizedPayload() {
        val inbox = RelayInbox(InMemoryOutboxStore(), maxPayloadBytes = 10)
        assertFalse(inbox.accept(RelayPaths.ENVELOPE, envelope, 1L))
        assertEquals(0, inbox.size())
    }

    @Test
    fun deduplicatesRepeatedDeliveryByWearRetry() {
        val store = InMemoryOutboxStore()
        val inbox = RelayInbox(store)
        assertTrue(inbox.accept(RelayPaths.ENVELOPE, envelope, 1L))
        assertFalse(inbox.accept(RelayPaths.ENVELOPE, envelope, 2L))
        assertEquals(1, inbox.size())
        val restored = RelayInbox(store)
        assertEquals(1, restored.size())
        assertFalse(restored.accept(RelayPaths.ENVELOPE, envelope, 3L))
    }

    @Test
    fun drainMovesMessagesIntoOutboxPreservingPathAndIdempotency() {
        val store = InMemoryOutboxStore()
        val inbox = RelayInbox(store)
        val queue = OutboxQueue(InMemoryOutboxStore())
        assertTrue(inbox.accept(RelayPaths.ENVELOPE, envelope, 1L))
        assertTrue(inbox.accept(RelayPaths.HEARTBEAT, heartbeat, 2L))
        assertEquals(2, inbox.drainTo(queue, 100L))
        assertEquals(0, inbox.size())
        assertEquals(2, queue.size())
        val first = queue.nextDue(100L)!!
        assertEquals("S1|evt-wear-1", first.key)
        assertEquals(OutboxEntry.DEFAULT_EVIDENCE_PATH, first.path)
        queue.ack(first.key)
        val second = queue.nextDue(100L)!!
        assertEquals("S1|hb|wear-01|7", second.key)
        assertEquals(OutboxEntry.HEARTBEAT_PATH, second.path)
        // Reentrega do relógio depois da drenagem não volta à fila (chave já vista).
        assertFalse(inbox.accept(RelayPaths.ENVELOPE, envelope, 200L))
    }

    @Test
    fun drainDoesNotDuplicateConfirmedEvent() {
        val inbox = RelayInbox(InMemoryOutboxStore())
        val queue = OutboxQueue(InMemoryOutboxStore())
        queue.enqueue("S1|evt-wear-1", envelope, 1L)
        queue.ack("S1|evt-wear-1")
        assertTrue(inbox.accept(RelayPaths.ENVELOPE, envelope, 2L))
        assertEquals(0, inbox.drainTo(queue, 3L))
        assertEquals(0, queue.size())
    }

    @Test
    fun outboxCodecRoundTripsPathAndLegacyFiveFieldLines() {
        val encoded = OutboxCodec.encode(
            listOf(OutboxEntry("S|E", "{}", 1, 5L, OutboxEntry.HEARTBEAT_PATH)),
            emptyList(),
            0,
        )
        val decoded = OutboxCodec.decode(encoded)
        assertEquals(OutboxEntry.HEARTBEAT_PATH, decoded.entries[0].path)
        // linha legada de 5 campos continua decodificando com rota padrão de evidência
        val legacyLine = "FG-OUTBOX-1\ndropped=0\nP\t0\t0\t${b64("S|E")}\t${b64("{}")}\n"
        assertEquals(OutboxEntry.DEFAULT_EVIDENCE_PATH, OutboxCodec.decode(legacyLine).entries[0].path)
    }

    private fun b64(s: String): String =
        java.util.Base64.getUrlEncoder().withoutPadding().encodeToString(s.toByteArray(Charsets.UTF_8))
}
