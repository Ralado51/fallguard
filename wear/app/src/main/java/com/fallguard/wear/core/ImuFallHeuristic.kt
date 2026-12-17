package com.fallguard.wear.core

import kotlin.math.sqrt

data class ImuSample(
    val tMs: Long,
    val ax: Double,
    val ay: Double,
    val az: Double,
    val gx: Double = 0.0,
    val gy: Double = 0.0,
    val gz: Double = 0.0,
) {
    /** Magnitude em g (acelerômetro do Android já reporta em m/s²; converter antes de criar). */
    val magnitudeG: Double get() = sqrt(ax * ax + ay * ay + az * az)
}

data class FallCandidateFeatures(
    val peakAccelG: Double,
    val freeFallS: Double,
    val postImpactStillS: Double,
    val windowS: Double,
)

/**
 * Heurística determinística e experimental do FallGuard sobre o IMU do pulso (SensorManager).
 * Gera apenas CANDIDATO (POSSIBLE_IMPACT) — sem alegação clínica. Regras de engenharia para
 * demonstração; limiares não são parâmetros clínicos e precisam de HV-07 no relógio físico.
 */
class ImuFallHeuristic(
    private val freeFallThresholdG: Double = 0.35,
    private val impactThresholdG: Double = 3.0,
    private val minFreeFallMs: Long = 120L,
    private val postImpactStillMs: Long = 1_000L,
    private val stillThresholdG: Double = 1.5,
    private val maxWindowMs: Long = 4_000L,
) {
    private enum class State { IDLE, FREE_FALL, IMPACT_WAIT_STILL }

    private var state = State.IDLE
    private var freeFallStartMs = 0L
    private var impactMs = 0L
    private var peak = 0.0
    private var freeFallMs = 0L
    private var stillSinceMs = -1L
    private var windowStartMs = 0L

    fun reset() {
        state = State.IDLE
        freeFallStartMs = 0L
        impactMs = 0L
        peak = 0.0
        freeFallMs = 0L
        stillSinceMs = -1L
        windowStartMs = 0L
    }

    fun feed(sample: ImuSample): FallCandidateFeatures? {
        val m = sample.magnitudeG
        when (state) {
            State.IDLE -> {
                if (m < freeFallThresholdG) {
                    state = State.FREE_FALL
                    freeFallStartMs = sample.tMs
                    windowStartMs = sample.tMs
                    peak = 0.0
                }
            }

            State.FREE_FALL -> {
                if (sample.tMs - freeFallStartMs > maxWindowMs) {
                    reset()
                } else if (m > impactThresholdG) {
                    val ff = sample.tMs - freeFallStartMs
                    if (ff >= minFreeFallMs) {
                        state = State.IMPACT_WAIT_STILL
                        impactMs = sample.tMs
                        peak = m
                        freeFallMs = ff
                        stillSinceMs = -1L
                    } else {
                        reset()
                    }
                }
            }

            State.IMPACT_WAIT_STILL -> {
                if (m > peak) peak = m
                if (sample.tMs - impactMs > maxWindowMs) {
                    reset()
                } else if (m < stillThresholdG) {
                    if (stillSinceMs < 0) stillSinceMs = sample.tMs
                    if (sample.tMs - stillSinceMs >= postImpactStillMs) {
                        val result = FallCandidateFeatures(
                            peakAccelG = peak,
                            freeFallS = freeFallMs / 1000.0,
                            postImpactStillS = (sample.tMs - impactMs) / 1000.0,
                            windowS = (sample.tMs - windowStartMs) / 1000.0,
                        )
                        reset()
                        return result
                    }
                } else {
                    stillSinceMs = -1L
                }
            }
        }
        return null
    }
}
