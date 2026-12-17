package com.fallguard.mobile.core

/** Amostra IMU já convertida: acelerômetro em g, giroscópio em graus/s. */
data class ImuSample(
    val timestampMs: Long,
    val ax: Double,
    val ay: Double,
    val az: Double,
    val gx: Double,
    val gy: Double,
    val gz: Double,
)

data class WindowSummary(
    val samples: Int,
    val durationMs: Long,
    val effectiveHz: Double,
    val peakAccelG: Double,
    val meanAccelG: Double,
    val minAccelG: Double,
    val peakGyroDps: Double,
)

/** Acumula amostras de uma janela e calcula taxa efetiva e picos. Lógica pura. */
class WindowAccumulator {
    private var firstTs: Long? = null
    private var lastTs: Long? = null
    private var count = 0
    private var sumAccel = 0.0
    private var peakAccel = 0.0
    private var minAccel = Double.MAX_VALUE
    private var peakGyro = 0.0

    fun add(sample: ImuSample) {
        val accelMag = Math.sqrt(sample.ax * sample.ax + sample.ay * sample.ay + sample.az * sample.az)
        val gyroMag = Math.sqrt(sample.gx * sample.gx + sample.gy * sample.gy + sample.gz * sample.gz)
        if (firstTs == null) firstTs = sample.timestampMs
        lastTs = sample.timestampMs
        count++
        sumAccel += accelMag
        if (accelMag > peakAccel) peakAccel = accelMag
        if (accelMag < minAccel) minAccel = accelMag
        if (gyroMag > peakGyro) peakGyro = gyroMag
    }

    fun isEmpty(): Boolean = count == 0

    fun summary(): WindowSummary? {
        if (count == 0) return null
        val duration = (lastTs!! - firstTs!!).coerceAtLeast(0L)
        val hz = if (duration > 0) (count - 1) * 1000.0 / duration else 0.0
        return WindowSummary(
            samples = count,
            durationMs = duration,
            effectiveHz = Math.round(hz * 10.0) / 10.0,
            peakAccelG = Math.round(peakAccel * 1000.0) / 1000.0,
            meanAccelG = Math.round((sumAccel / count) * 1000.0) / 1000.0,
            minAccelG = Math.round(minAccel * 1000.0) / 1000.0,
            peakGyroDps = Math.round(peakGyro * 100.0) / 100.0,
        )
    }

    fun reset() {
        firstTs = null
        lastTs = null
        count = 0
        sumAccel = 0.0
        peakAccel = 0.0
        minAccel = Double.MAX_VALUE
        peakGyro = 0.0
    }
}

/**
 * Heurística de engenharia (NÃO clínica): queda livre curta seguida de pico de aceleração.
 * Só rotula evidência candidata; a decisão de incidente é do backend determinístico.
 */
object ImpactHeuristic {
    const val DETECTOR_VERSION = "android-imu-rules-v1"
    const val PEAK_IMPACT_G = 3.0
    const val FREE_FALL_G = 0.5

    fun classify(summary: WindowSummary): String =
        if (summary.peakAccelG >= PEAK_IMPACT_G && summary.minAccelG <= FREE_FALL_G) {
            "POSSIBLE_IMPACT"
        } else {
            "NO_IMPACT_OBSERVED"
        }
}
