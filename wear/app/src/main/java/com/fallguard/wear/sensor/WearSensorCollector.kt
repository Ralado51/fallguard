package com.fallguard.wear.sensor

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Handler
import android.os.Looper
import com.fallguard.wear.core.ImuSample
import com.fallguard.wear.core.RateTracker
import com.fallguard.wear.core.SensorCapability

/**
 * Coleta apenas via Android SensorManager (acelerômetro; giroscópio se existir).
 * NÃO usa Samsung Health Sensor SDK (exige parceria) nem qualquer sensor não declarado.
 * Acelerômetro do Android entrega m/s²; convertemos para g no ImuSample.
 */
class WearSensorCollector(
    context: Context,
    private val samplingHz: Int,
    private val onSample: (ImuSample) -> Unit,
) {
    private val sensorManager = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
    private val accel: Sensor? = sensorManager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
    private val gyro: Sensor? = sensorManager.getDefaultSensor(Sensor.TYPE_GYROSCOPE)

    private val accelRate = RateTracker()
    private val gyroRate = RateTracker()
    private var gyroValues = DoubleArray(3)
    private var running = false

    private val accelListener = object : SensorEventListener {
        override fun onSensorChanged(event: SensorEvent) {
            val tMs = System.currentTimeMillis()
            accelRate.add(tMs)
            val ax = event.values[0] / STANDARD_GRAVITY
            val ay = event.values[1] / STANDARD_GRAVITY
            val az = event.values[2] / STANDARD_GRAVITY
            onSample(ImuSample(tMs, ax, ay, az, gyroValues[0], gyroValues[1], gyroValues[2]))
        }

        override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit
    }

    private val gyroListener = object : SensorEventListener {
        override fun onSensorChanged(event: SensorEvent) {
            gyroRate.add(System.currentTimeMillis())
            gyroValues = doubleArrayOf(
                event.values[0].toDouble(),
                event.values[1].toDouble(),
                event.values[2].toDouble(),
            )
        }

        override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit
    }

    fun start(): Boolean {
        if (running) return true
        val accelSensor = accel ?: return false
        val periodUs = (1_000_000L / samplingHz.coerceIn(1, 100)).toInt()
        val handler = Handler(Looper.getMainLooper())
        val accelOk = sensorManager.registerListener(accelListener, accelSensor, periodUs, handler)
        if (gyro != null) {
            sensorManager.registerListener(gyroListener, gyro!!, periodUs, handler)
        }
        running = accelOk
        return accelOk
    }

    fun stop() {
        if (!running) return
        sensorManager.unregisterListener(accelListener)
        sensorManager.unregisterListener(gyroListener)
        running = false
        accelRate.clear()
        gyroRate.clear()
    }

    /** Taxa efetiva medida do acelerômetro (Hz). */
    fun effectiveHz(): Double = accelRate.hz()

    fun capabilities(): List<SensorCapability> {
        val accelHz = accelRate.hz().takeIf { it > 0.0 }
        val gyroHz = gyroRate.hz().takeIf { it > 0.0 }
        return listOf(
            SensorCapability(
                sensor = "ACCEL",
                available = accel != null,
                samplingEffectiveHz = if (accel != null) accelHz else null,
                note = if (accel == null) "accelerometer_missing" else null,
            ),
            SensorCapability(
                sensor = "GYRO",
                available = gyro != null,
                samplingEffectiveHz = if (gyro != null) gyroHz else null,
                note = if (gyro == null) "gyroscope_not_present" else null,
            ),
        )
    }

    companion object {
        private const val STANDARD_GRAVITY = 9.80665
    }
}
