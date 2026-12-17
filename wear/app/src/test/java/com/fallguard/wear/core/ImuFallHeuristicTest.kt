package com.fallguard.wear.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Fixtures SINTÉTICAS para lógica pura; não comprovam detecção em humanos (HV-07). */
class ImuFallHeuristicTest {
    @Test
    fun emitsCandidateOnSyntheticFreeFallImpactAndStillness() {
        val heuristic = ImuFallHeuristic()
        var candidate: FallCandidateFeatures? = null

        // 200 ms de quase queda livre (0.2 g), impacto 4.5 g, depois 1.2 s parado (~1 g).
        for (t in 0..200 step 40) {
            assertNull(heuristic.feed(ImuSample(t.toLong(), 0.0, 0.0, 0.2)))
        }
        assertNull(heuristic.feed(ImuSample(240, 0.0, 0.0, 4.5)))
        for (t in 280..1600 step 40) {
            val c = heuristic.feed(ImuSample(t.toLong(), 0.0, 0.0, 1.0))
            if (c != null) candidate = c
        }

        assertNotNull(candidate)
        assertEquals(4.5, candidate!!.peakAccelG, 0.001)
        assertEquals(0.24, candidate.freeFallS, 0.001)
        assertTrue(candidate.postImpactStillS >= 1.0)
        assertTrue(candidate.windowS >= 1.2)
    }

    @Test
    fun ignoresShortLowGBlipWithoutImpact() {
        val heuristic = ImuFallHeuristic()
        var candidate: FallCandidateFeatures? = null
        for (t in 0..1000 step 40) {
            val z = if (t in 200..240) 0.2 else 1.0
            heuristic.feed(ImuSample(t.toLong(), 0.0, 0.0, z))?.let { candidate = it }
        }
        assertNull(candidate)
    }

    @Test
    fun ignoresImpactWithoutPrecedingFreeFall() {
        val heuristic = ImuFallHeuristic()
        var candidate: FallCandidateFeatures? = null
        heuristic.feed(ImuSample(0, 0.0, 0.0, 4.5))
        for (t in 40..1500 step 40) {
            heuristic.feed(ImuSample(t.toLong(), 0.0, 0.0, 1.0))?.let { candidate = it }
        }
        assertNull(candidate)
    }

    @Test
    fun ignoresCandidateWhenMovementContinuesAfterImpact() {
        val heuristic = ImuFallHeuristic()
        var candidate: FallCandidateFeatures? = null
        for (t in 0..200 step 40) heuristic.feed(ImuSample(t.toLong(), 0.0, 0.0, 0.2))
        heuristic.feed(ImuSample(240, 0.0, 0.0, 4.5))
        for (t in 280..1600 step 40) {
            heuristic.feed(ImuSample(t.toLong(), 0.0, 0.0, 2.0))?.let { candidate = it }
        }
        assertNull(candidate)
    }
}
