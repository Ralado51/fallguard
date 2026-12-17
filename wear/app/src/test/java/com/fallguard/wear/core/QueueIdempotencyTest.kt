package com.fallguard.wear.core

import com.fallguard.wear.sync.QueueSender
import com.fallguard.wear.transport.EventTransport
import com.fallguard.wear.transport.SendResult
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.io.File
import java.nio.file.Files

class QueueIdempotencyTest {
    private lateinit var dir: File

    @Before
    fun setUp() {
        dir = Files.createTempDirectory("fg-wear-queue-test").toFile()
    }

    @After
    fun tearDown() {
        dir.deleteRecursively()
    }

    @Test
    fun enqueueSameSessionAndEventIsIdempotent() {
        val queue = LocalQueue(dir, maxSize = 10)
        assertTrue(queue.enqueue("s1", "e1", "{\"n\":1}", nowMs = 1000))
        assertFalse(queue.enqueue("s1", "e1", "{\"n\":2}", nowMs = 2000))
        assertEquals(1, queue.size())
        assertEquals(1, queue.duplicateCount)
        assertEquals("{\"n\":1}", queue.all().single().envelopeJson)
    }

    @Test
    fun sameEventIdInDifferentSessionsIsDistinct() {
        val queue = LocalQueue(dir, maxSize = 10)
        assertTrue(queue.enqueue("s1", "e1", "{}", nowMs = 1000))
        assertTrue(queue.enqueue("s2", "e1", "{}", nowMs = 1000))
        assertEquals(2, queue.size())
    }

    @Test
    fun queueIsBoundedAndEvictsOldest() {
        val queue = LocalQueue(dir, maxSize = 2)
        queue.enqueue("s", "e1", "{}", nowMs = 1)
        queue.enqueue("s", "e2", "{}", nowMs = 2)
        queue.enqueue("s", "e3", "{}", nowMs = 3)
        assertEquals(2, queue.size())
        assertEquals(1, queue.evictedCount)
        assertFalse(queue.contains("s", "e1"))
        assertTrue(queue.contains("s", "e2"))
        assertTrue(queue.contains("s", "e3"))
    }

    @Test
    fun dueRespectsBackoffAfterFailure() {
        val queue = LocalQueue(dir, maxSize = 10)
        queue.enqueue("s", "e1", "{}", nowMs = 0)
        assertEquals(1, queue.due(nowMs = 0).size)

        queue.markFailed("s", "e1", nowMs = 0, baseMs = 1000, maxMs = 10_000)
        assertTrue(queue.due(nowMs = 999).isEmpty())
        assertEquals(1, queue.due(nowMs = 1000).size)

        val failed = queue.all().single()
        assertEquals(1, failed.attempts)
        assertEquals(1000, failed.nextAttemptAtMs)

        queue.markFailed("s", "e1", nowMs = 1000, baseMs = 1000, maxMs = 10_000)
        // 2ª falha: backoff 2000 ms a partir de nowMs=1000 → 3000.
        assertEquals(3000, queue.all().single().nextAttemptAtMs)
    }

    @Test
    fun queuePersistsAcrossInstancesAndMarkSentRemoves() {
        val queue1 = LocalQueue(dir, maxSize = 10)
        queue1.enqueue("s", "e1", "{\"x\":1}", nowMs = 10)
        queue1.markFailed("s", "e1", nowMs = 10)

        val queue2 = LocalQueue(dir, maxSize = 10)
        assertEquals(1, queue2.size())
        val restored = queue2.all().single()
        assertEquals("s|e1", restored.key)
        assertEquals(1, restored.attempts)
        assertEquals("{\"x\":1}", restored.envelopeJson)
        assertFalse(queue2.enqueue("s", "e1", "{}", nowMs = 20))

        queue2.markSent("s", "e1")
        assertEquals(0, queue2.size())
        assertEquals(0, LocalQueue(dir, maxSize = 10).size())
    }

    @Test
    fun senderRetriesOnTransientFailureAndDropsPermanent() {
        val queue = LocalQueue(dir, maxSize = 10)
        queue.enqueue("s", "e1", "{\"a\":1}", nowMs = 0)
        queue.enqueue("s", "e2", "{\"a\":2}", nowMs = 0)

        val transport = object : EventTransport {
            override val name: String = "FAKE"
            override fun send(envelopeJson: String): SendResult =
                if (envelopeJson.contains("\"a\":1")) SendResult.Retryable("offline") else SendResult.Permanent("bad")

            override fun sendHeartbeat(heartbeatJson: String): SendResult = SendResult.Sent
        }
        val report = QueueSender(queue, transport).drain(nowMs = 0)
        assertEquals(0, report.sent)
        assertEquals(1, report.retried)
        assertEquals(1, report.dropped)
        assertEquals(1, queue.size())
        assertTrue(queue.contains("s", "e1"))
    }
}
