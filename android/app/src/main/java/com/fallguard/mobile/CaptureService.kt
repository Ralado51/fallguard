package com.fallguard.mobile

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock
import com.fallguard.mobile.core.ClockSync
import com.fallguard.mobile.core.ClockTracker
import com.fallguard.mobile.core.DeviceCapabilities
import com.fallguard.mobile.core.EnvelopeBuilder
import com.fallguard.mobile.core.EnvelopeInput
import com.fallguard.mobile.core.HeartbeatPayloadBuilder
import com.fallguard.mobile.core.HeartbeatScheduler
import com.fallguard.mobile.core.ImpactHeuristic
import com.fallguard.mobile.core.ImuSample
import com.fallguard.mobile.core.OutboxQueue
import com.fallguard.mobile.core.Provenance
import com.fallguard.mobile.core.Quality
import com.fallguard.mobile.core.RelayInbox
import com.fallguard.mobile.core.SessionMemory
import com.fallguard.mobile.core.SensorCapability
import com.fallguard.mobile.core.WindowAccumulator
import com.fallguard.mobile.core.WindowSummary
import com.fallguard.mobile.net.HttpSender
import com.fallguard.mobile.storage.FileOutboxStore
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID
import kotlin.math.PI

/**
 * Foreground service de coleta IMU (RF31).
 *
 * Coleta acelerômetro/giroscópio (e barômetro apenas se o aparelho tiver), monta o envelope
 * v2 e envia por HTTPS com heartbeat a cada 2 s e fila local idempotente persistente.
 * Sem BASE_URL configurado ou sem token de sessão, o serviço não inicia (app desligado por
 * padrão). Nenhum token é persistido ou logado.
 */
class CaptureService : Service(), SensorEventListener {

    private lateinit var sensorManager: SensorManager
    private lateinit var queue: OutboxQueue
    private lateinit var relayInbox: RelayInbox
    private lateinit var sender: HttpSender

    private val clockTracker = ClockTracker()
    private val heartbeat = HeartbeatScheduler(AppConfig.HEARTBEAT_INTERVAL_MS)

    private val accelLock = Any()
    private val accelAccumulator = WindowAccumulator()
    private var latestGx = 0.0
    private var latestGy = 0.0
    private var latestGz = 0.0

    private val baroLock = Any()
    private var baroCount = 0
    private var baroFirstTs = 0L
    private var baroLastTs = 0L
    private var baroSumHpa = 0.0

    @Volatile private var running = false
    @Volatile private var lastWindowElapsedMs = 0L

    private var sessionId = ""
    private var subjectRef = ""
    private var deviceId = ""
    private var bodyPosition = AppConfig.DEFAULT_BODY_POSITION
    private var sessionToken = ""
    private var bootId = ""
    private var eventSequence = 0L

    private var accelSensor: Sensor? = null
    private var gyroSensor: Sensor? = null
    private var baroSensor: Sensor? = null

    private var worker: Thread? = null

    override fun onCreate() {
        super.onCreate()
        sensorManager = getSystemService(Context.SENSOR_SERVICE) as SensorManager
        queue = OutboxQueue(FileOutboxStore(File(filesDir, "outbox.txt")))
        relayInbox = RelayInbox(FileOutboxStore(File(filesDir, "relay_inbox.txt")))
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val baseUrl = intent?.getStringExtra(EXTRA_BASE_URL)?.trim().orEmpty()
            .ifBlank { AppConfig.BASE_URL }
        sessionToken = SessionMemory.takeToken()
        sessionId = intent?.getStringExtra(EXTRA_SESSION_ID).orEmpty()
        subjectRef = intent?.getStringExtra(EXTRA_SUBJECT_REF).orEmpty()
        deviceId = intent?.getStringExtra(EXTRA_DEVICE_ID).orEmpty()
        bodyPosition = intent?.getStringExtra(EXTRA_BODY_POSITION) ?: AppConfig.DEFAULT_BODY_POSITION

        if (baseUrl.isBlank() || sessionToken.isBlank() || sessionId.isBlank() ||
            subjectRef.isBlank() || deviceId.isBlank()
        ) {
            stopSelf()
            return START_NOT_STICKY
        }
        sender = try {
            HttpSender(baseUrl, sessionToken, AppConfig.HTTP_TIMEOUT_MS)
        } catch (e: IllegalArgumentException) {
            stopSelf()
            return START_NOT_STICKY
        }
        if (running) return START_NOT_STICKY

        startForeground(NOTIF_ID, buildNotification())
        bootId = UUID.randomUUID().toString().replace("-", "").take(8)
        clockTracker.observeDeviceOnly()

        accelSensor = sensorManager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
        gyroSensor = sensorManager.getDefaultSensor(Sensor.TYPE_GYROSCOPE)
        baroSensor = sensorManager.getDefaultSensor(Sensor.TYPE_PRESSURE)

        val mainHandler = Handler(Looper.getMainLooper())
        accelSensor?.let { sensorManager.registerListener(this, it, SensorManager.SENSOR_DELAY_GAME, mainHandler) }
        gyroSensor?.let { sensorManager.registerListener(this, it, SensorManager.SENSOR_DELAY_GAME, mainHandler) }
        baroSensor?.let { sensorManager.registerListener(this, it, SensorManager.SENSOR_DELAY_NORMAL, mainHandler) }

        running = true
        lastWindowElapsedMs = SystemClock.elapsedRealtime()
        worker = Thread({ workerLoop() }, "fallguard-outbox").also { it.start() }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        running = false
        sensorManager.unregisterListener(this)
        worker?.interrupt()
        worker = null
        sessionToken = ""
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onSensorChanged(event: SensorEvent) {
        when (event.sensor.type) {
            Sensor.TYPE_ACCELEROMETER -> {
                val g = 9.80665
                val ax = event.values[0] / g
                val ay = event.values[1] / g
                val az = event.values[2] / g
                synchronized(accelLock) {
                    accelAccumulator.add(
                        ImuSample(
                            timestampMs = event.timestamp / 1_000_000L,
                            ax = ax, ay = ay, az = az,
                            gx = latestGx, gy = latestGy, gz = latestGz,
                        ),
                    )
                }
            }
            Sensor.TYPE_GYROSCOPE -> {
                val toDps = 180.0 / PI
                synchronized(accelLock) {
                    latestGx = event.values[0] * toDps
                    latestGy = event.values[1] * toDps
                    latestGz = event.values[2] * toDps
                }
            }
            Sensor.TYPE_PRESSURE -> {
                synchronized(baroLock) {
                    val ts = event.timestamp / 1_000_000L
                    if (baroCount == 0) baroFirstTs = ts
                    baroLastTs = ts
                    baroCount++
                    baroSumHpa += event.values[0]
                }
            }
        }
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

    private fun workerLoop() {
        while (running) {
            try {
                val nowElapsed = SystemClock.elapsedRealtime()
                if (nowElapsed - lastWindowElapsedMs >= AppConfig.WINDOW_MS) {
                    lastWindowElapsedMs = nowElapsed
                    emitWindow(nowElapsed)
                }
                if (heartbeat.isDue(nowElapsed)) sendHeartbeat(nowElapsed)
                // Canal relógio–Android (M12): move mensagens relayadas para a fila idempotente.
                relayInbox.drainTo(queue, nowElapsed)
                drainQueue(nowElapsed)
            } catch (e: Exception) {
                // Falha inesperada não pode derrubar o serviço; a fila persiste o pendente.
            }
            try {
                Thread.sleep(AppConfig.WORKER_TICK_MS)
            } catch (e: InterruptedException) {
                break
            }
        }
    }

    private fun emitWindow(nowElapsed: Long) {
        val summary: WindowSummary
        synchronized(accelLock) {
            summary = accelAccumulator.summary() ?: return
            accelAccumulator.reset()
        }
        val caps = currentCapabilities()
        val accelHz = summary.effectiveHz
        val quality = if (summary.samples >= 10 && accelHz > 0.0) {
            Quality("VALID")
        } else {
            Quality("DEGRADED", listOf("insufficient_samples"))
        }
        val clock = clockTracker.current(nowElapsed)
        val features = LinkedHashMap<String, Any?>()
        features["boot_id"] = "boot-$bootId"
        features["clock_state"] = clock.state.name
        features["window_s"] = round(summary.durationMs / 1000.0, 3)
        features["sample_rate_hz"] = accelHz
        features["accel_unit"] = "g"
        features["samples"] = summary.samples
        features["peak_accel_g"] = summary.peakAccelG
        features["mean_accel_g"] = summary.meanAccelG
        features["min_accel_g"] = summary.minAccelG
        features["gyro_peak_dps"] = summary.peakGyroDps
        synchronized(baroLock) {
            if (baroCount > 0) features["baro_hpa_mean"] = round(baroSumHpa / baroCount, 2)
        }
        val live = AppConfig.LIVE_CAPTURE
        eventSequence += 1
        val eventId = "evt-android-$bootId-$eventSequence"
        val input = EnvelopeInput(
            eventId = eventId,
            sessionId = sessionId,
            subjectRef = subjectRef,
            deviceId = deviceId,
            bodyPosition = bodyPosition,
            source = "IMU",
            inputMode = if (live) "LIVE" else "SYNTHETIC",
            sourceId = AppConfig.SOURCE_ID,
            observedAt = isoUtc(System.currentTimeMillis()),
            sequence = eventSequence,
            clockSync = clock,
            capabilities = caps,
            samplingEffectiveHz = accelHz.takeIf { it > 0.0 },
            quality = quality,
            kind = ImpactHeuristic.classify(summary),
            features = features,
            detectorVersion = ImpactHeuristic.DETECTOR_VERSION,
            provenance = if (live) {
                Provenance("LIVE", AppConfig.LIVE_PROVENANCE_REF, hardwareVerified = true)
            } else {
                Provenance("SYNTHETIC", AppConfig.SYNTHETIC_PROVENANCE_REF, hardwareVerified = false)
            },
        )
        val json = EnvelopeBuilder.build(input)
        queue.enqueue(queue.key(sessionId, eventId), json, nowElapsed)
    }

    private fun sendHeartbeat(nowElapsed: Long) {
        val clock = clockTracker.current(nowElapsed)
        val caps = currentCapabilities()
        val seq = heartbeat.sequence + 1
        val payload = HeartbeatPayloadBuilder.build(
            sessionId = sessionId,
            deviceId = deviceId,
            bodyPosition = bodyPosition,
            sentAt = isoUtc(System.currentTimeMillis()),
            sequence = seq,
            active = true,
            quality = Quality("VALID"),
            clockSync = clock,
            capabilities = caps,
        )
        val result = try {
            sender.post(AppConfig.HEARTBEAT_PATH, payload)
        } catch (e: Exception) {
            null
        }
        // Mantém a cadência mesmo em falha; o próximo heartbeat ocorre após o intervalo.
        heartbeat.markSent(nowElapsed)
        result?.serverDateEpochMs?.let { observeServerClock(it, nowElapsed) }
    }

    private fun drainQueue(nowElapsed: Long) {
        var sent = 0
        while (sent < MAX_SENDS_PER_TICK) {
            val entry = queue.nextDue(nowElapsed) ?: break
            val result = try {
                sender.post(entry.path, entry.payload)
            } catch (e: Exception) {
                queue.nack(entry.key, nowElapsed)
                break
            }
            if (result.isSuccess) {
                // Confirmação somente após resposta HTTP 2xx.
                queue.ack(entry.key)
                result.serverDateEpochMs?.let { observeServerClock(it, nowElapsed) }
                sent++
            } else if (result.code == 401 || result.code == 403 || result.code == 409) {
                // 401/403: credencial inválida; 409: conflito de contrato. Não adianta retentar em loop curto.
                queue.nack(entry.key, nowElapsed)
                break
            } else {
                queue.nack(entry.key, nowElapsed)
                break
            }
        }
    }

    private fun observeServerClock(serverEpochMs: Long, nowElapsed: Long) {
        clockTracker.observeServerTime(
            serverEpochMs = serverEpochMs,
            deviceEpochMs = System.currentTimeMillis(),
            elapsedRealtimeMs = nowElapsed,
            isoAt = isoUtc(serverEpochMs),
        )
    }

    private fun currentCapabilities(): List<SensorCapability> {
        val accelHz = synchronized(accelLock) { accelAccumulator.summary()?.effectiveHz }
        val baroHz = synchronized(baroLock) {
            if (baroCount > 1 && baroLastTs > baroFirstTs) {
                round((baroCount - 1) * 1000.0 / (baroLastTs - baroFirstTs), 1)
            } else {
                null
            }
        }
        return DeviceCapabilities.forPhone(
            hasAccel = accelSensor != null,
            accelHz = accelHz,
            hasGyro = gyroSensor != null,
            gyroHz = accelHz,
            hasBaro = baroSensor != null,
            baroHz = baroHz,
        )
    }

    private fun createNotificationChannel() {
        val channel = NotificationChannel(
            CHANNEL_ID,
            getString(R.string.notif_channel),
            NotificationManager.IMPORTANCE_LOW,
        )
        (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager)
            .createNotificationChannel(channel)
    }

    private fun buildNotification(): Notification =
        Notification.Builder(this, CHANNEL_ID)
            .setContentTitle(getString(R.string.notif_title))
            .setContentText("provenance=${if (AppConfig.LIVE_CAPTURE) "LIVE" else "SYNTHETIC"} · posição=$bodyPosition")
            .setSmallIcon(android.R.drawable.stat_notify_sync)
            .setOngoing(true)
            .build()

    private fun isoUtc(epochMs: Long): String {
        val fmt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
        fmt.timeZone = TimeZone.getTimeZone("GMT")
        return fmt.format(Date(epochMs))
    }

    private fun round(value: Double, digits: Int): Double {
        val factor = Math.pow(10.0, digits.toDouble())
        return Math.round(value * factor) / factor
    }

    companion object {
        const val CHANNEL_ID = "fallguard_capture"
        const val NOTIF_ID = 1
        private const val MAX_SENDS_PER_TICK = 20

        const val EXTRA_BASE_URL = "base_url"
        const val EXTRA_SESSION_ID = "session_id"
        const val EXTRA_SUBJECT_REF = "subject_ref"
        const val EXTRA_DEVICE_ID = "device_id"
        const val EXTRA_BODY_POSITION = "body_position"
    }
}
