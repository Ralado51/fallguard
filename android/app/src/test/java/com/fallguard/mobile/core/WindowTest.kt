package com.fallguard.mobile.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class WindowTest {

    @Test
    fun accumulatorComputesRatePeaksAndMean() {
        val acc = WindowAccumulator()
        assertNull(acc.summary())
        // 3 amostras em 40 ms => (3-1)*1000/40 = 50 Hz
        acc.add(ImuSample(1_000L, 0.0, 0.0, 1.0, 0.0, 0.0, 10.0))
        acc.add(ImuSample(1_020L, 0.0, 0.0, 1.0, 0.0, 0.0, 20.0))
        acc.add(ImuSample(1_040L, 3.0, 4.0, 0.0, 0.0, 0.0, 0.0))
        val s = acc.summary()!!
        assertEquals(3, s.samples)
        assertEquals(40L, s.durationMs)
        assertEquals(50.0, s.effectiveHz, 0.001)
        assertEquals(5.0, s.peakAccelG, 0.001)
        assertEquals(1.0, s.minAccelG, 0.001)
        assertEquals(20.0, s.peakGyroDps, 0.001)
        assertEquals(2.333, s.meanAccelG, 0.001)
        acc.reset()
        assertNull(acc.summary())
    }

    @Test
    fun heuristicLabelsImpactCandidateOnlyWithFreeFallAndPeak() {
        val impact = WindowSummary(100, 2_000L, 50.0, peakAccelG = 4.3, meanAccelG = 1.2, minAccelG = 0.2, peakGyroDps = 300.0)
        assertEquals("POSSIBLE_IMPACT", ImpactHeuristic.classify(impact))
        val calm = WindowSummary(100, 2_000L, 50.0, peakAccelG = 1.4, meanAccelG = 1.0, minAccelG = 0.7, peakGyroDps = 20.0)
        assertEquals("NO_IMPACT_OBSERVED", ImpactHeuristic.classify(calm))
        val peakWithoutFreeFall = calm.copy(peakAccelG = 5.0, minAccelG = 0.9)
        assertEquals("NO_IMPACT_OBSERVED", ImpactHeuristic.classify(peakWithoutFreeFall))
    }
}
