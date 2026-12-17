package com.fallguard.mobile.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class OutboxQueueTest {

    @Test
    fun keyUsesSessionIdAndEventId() {
        val queue = OutboxQueue(InMemoryOutboxStore())
        assertEquals("S1|E1", queue.key("S1", "E1"))
    }

    @Test
    fun enqueueIsIdempotentByKey() {
        val queue = OutboxQueue(InMemoryOutboxStore())
        assertTrue(queue.enqueue("S1|E1", "{\"a\":1}", 1_000L))
        assertFalse(queue.enqueue("S1|E1", "{\"a\":1}", 1_500L))
        assertEquals(1, queue.size())
        assertEquals(1, queue.nextDue(1_000L)?.let { 1 } ?: 0)
    }

    @Test
    fun ackRemovesPendingAndBlocksReenqueueOfConfirmedKey() {
        val queue = OutboxQueue(InMemoryOutboxStore())
        queue.enqueue("S1|E1", "{}", 0L)
        queue.ack("S1|E1")
        assertEquals(0, queue.size())
        assertTrue(queue.isConfirmed("S1|E1"))
        assertFalse(queue.enqueue("S1|E1", "{}", 10L))
    }

    @Test
    fun nackAppliesExponentialBackoff() {
        val queue = OutboxQueue(InMemoryOutboxStore())
        queue.enqueue("S1|E1", "{}", 0L)
        val first = queue.nack("S1|E1", 1_000L)
        assertEquals(1, first?.attempts)
        assertEquals(2_000L, first?.nextAttemptAtMs)
        assertNull(queue.nextDue(1_999L))
        assertNotNull(queue.nextDue(2_000L))

        val second = queue.nack("S1|E1", 2_000L)
        assertEquals(2, second?.attempts)
        assertEquals(4_000L, second?.nextAttemptAtMs)
        val third = queue.nack("S1|E1", 4_000L)
        assertEquals(8_000L, third?.nextAttemptAtMs)
    }

    @Test
    fun backoffIsCappedAtSixtySeconds() {
        assertEquals(1_000L, Backoff.delayMs(1))
        assertEquals(2_000L, Backoff.delayMs(2))
        assertEquals(32_000L, Backoff.delayMs(6))
        assertEquals(60_000L, Backoff.delayMs(7))
        assertEquals(60_000L, Backoff.delayMs(20))
    }

    @Test
    fun queuePersistsAndRestoresPendingConfirmedAndDropped() {
        val store = InMemoryOutboxStore()
        val queue = OutboxQueue(store)
        queue.enqueue("S1|E1", "{\"x\":\"linha1\\nlinha2 ç\"}", 0L)
        queue.enqueue("S1|E2", "{\"x\":2}", 0L)
        queue.ack("S1|E1")
        queue.nack("S1|E2", 5_000L)

        val restored = OutboxQueue(store)
        assertEquals(1, restored.size())
        assertTrue(restored.isConfirmed("S1|E1"))
        assertFalse(restored.isPending("S1|E1"))
        assertEquals(1, restored.attempts("S1|E2"))
        assertEquals(6_000L, restored.nextAttemptAtMs("S1|E2"))
        assertEquals("{\"x\":2}", restored.nextDue(6_000L)?.payload)
    }

    @Test
    fun codecRoundTripsPayloadsWithTabsNewlinesAndUnicode() {
        val entries = listOf(
            OutboxEntry("S|E\t1", "{\"t\":\"a\\tb\\nc ✓\"}", 3, 123_456L),
            OutboxEntry("S|E2", "{}", 0, 0L),
        )
        val encoded = OutboxCodec.encode(entries, listOf("S|E0"), 4)
        val decoded = OutboxCodec.decode(encoded)
        assertEquals(entries, decoded.entries)
        assertEquals(listOf("S|E0"), decoded.confirmed)
        assertEquals(4, decoded.droppedCount)
    }

    @Test
    fun boundedQueueDropsOldestPendingAndCountsIt() {
        val queue = OutboxQueue(InMemoryOutboxStore(), maxEntries = 2)
        assertTrue(queue.enqueue("S|E1", "{}", 0L))
        assertTrue(queue.enqueue("S|E2", "{}", 0L))
        assertTrue(queue.enqueue("S|E3", "{}", 0L))
        assertEquals(2, queue.size())
        assertEquals(1, queue.droppedCount)
        assertFalse(queue.isPending("S|E1"))
        assertEquals("S|E2", queue.peekHead()?.key)
    }

    @Test
    fun confirmedKeysCacheIsBounded() {
        val queue = OutboxQueue(InMemoryOutboxStore(), maxConfirmedKeys = 2)
        for (i in 1..3) {
            queue.enqueue("S|E$i", "{}", 0L)
            queue.ack("S|E$i")
        }
        assertFalse(queue.isConfirmed("S|E1"))
        assertTrue(queue.isConfirmed("S|E2"))
        assertTrue(queue.isConfirmed("S|E3"))
        assertTrue(queue.enqueue("S|E1", "{}", 0L))
    }
}
