package com.fallguard.wear.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import com.fallguard.wear.MainActivity
import com.fallguard.wear.R
import com.fallguard.wear.WearConfig
import com.fallguard.wear.core.ClockSource
import com.fallguard.wear.core.ClockTracker
import com.fallguard.wear.core.EnvelopeBuilder
import com.fallguard.wear.core.EnvelopeValidator
import com.fallguard.wear.core.EvidenceEnvelope
import com.fallguard.wear.core.Heartbeat
import com.fallguard.wear.core.ImuFallHeuristic
import com.fallguard.wear.core.LocalQueue
import com.fallguard.wear.core.Quality
import com.fallguard.wear.core.WatchFallEvent
import com.fallguard.wear.core.WearSession
import com.fallguard.wear.core.WearSessionMemory
import com.fallguard.wear.health.HealthServicesFallSource
import com.fallguard.wear.health.WatchFallEventSource
import com.fallguard.wear.sensor.WearSensorCollector
import com.fallguard.wear.sync.QueueSender
import com.fallguard.wear.transport.EventTransport
import com.fallguard.wear.transport.TransportFactory
import java.io.File
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicLong

/**
 * Foreground service (tipo dataSync) que coleta SensorManager, avalia a heurística candidata,
 * enfileira envelopes v2 idempotentes e drena a fila com backoff + heartbeat.
 */
class WearCollectorService : Service() {
    private lateinit var config: WearConfig
    private lateinit var queue: LocalQueue
    private lateinit var collector: WearSensorCollector
    private lateinit var transport: EventTransport
    private lateinit var sender: QueueSender
    private lateinit var builder: EnvelopeBuilder
    private lateinit var fallSource: WatchFallEventSource

    private val clockTracker = ClockTracker()
    private val sequence = AtomicLong(0)
    private val heartbeatSequence = AtomicLong(0)
    private val heuristic = ImuFallHeuristic()
    private val scheduler = Executors.newSingleThreadScheduledExecutor()
    private val bootId: String = "boot-" + UUID.randomUUID().toString().substring(0, 8)
    private var started = false
    private var session: WearSession? = null

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
        val notification = buildNotification()
        ServiceCompat.startForeground(
            this,
            NOTIFICATION_ID,
            notification,
            ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC,
        )
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (started) return START_NOT_STICKY
        config = WearConfig(this)
        val paired = WearSessionMemory.current()
        if (!config.active || paired == null) {
            Log.i(TAG, "Coleta não iniciada (WEAR_ENABLED/usuário/sessão do celular ausente); encerrando")
            stopSelf()
            return START_NOT_STICKY
        }
        session = paired
        setup(paired)
        running = true
        started = true
        return START_NOT_STICKY
    }

    private fun setup(paired: WearSession) {
        transport = TransportFactory.create(this, config, paired)
        queue = LocalQueue(File(filesDir, "queue"), maxSize = config.queueMaxSize)
        sender = QueueSender(queue, transport)
        builder = EnvelopeBuilder(
            deviceId = paired.deviceId,
            sessionId = paired.sessionId,
            subjectRef = paired.subjectRef,
            inputMode = "LIVE",
        )

        collector = WearSensorCollector(this, config.samplingHz) { sample ->
            val candidate = heuristic.feed(sample) ?: return@WearSensorCollector
            val clock = clockTracker.current(sample.tMs)
            val features = linkedMapOf<String, Any?>(
                "boot_id" to bootId,
                "clock_state" to clock.state.name,
                "window_s" to candidate.windowS,
                "sample_rate_hz" to config.samplingHz,
                "accel_unit" to "g",
                "peak_accel_g" to candidate.peakAccelG,
                "free_fall_s" to candidate.freeFallS,
                "post_impact_still_s" to candidate.postImpactStillS,
            )
            val envelope = builder.build(
                eventId = "wear-" + UUID.randomUUID().toString(),
                observedAtMs = clockTracker.observedAtMs(sample.tMs),
                sequence = sequence.incrementAndGet(),
                clockSync = clock,
                capabilities = collector.capabilities(),
                samplingEffectiveHz = collector.effectiveHz().takeIf { it > 0.0 },
                kind = "POSSIBLE_IMPACT",
                features = features,
                detectorVersion = "wear-imu-rules-v1",
                quality = Quality("VALID"),
            )
            enqueueIfValid(envelope)
        }
        if (!collector.start()) {
            Log.w(TAG, "Acelerômetro indisponível; coleta não iniciada")
        }

        if (config.healthServicesFallEnabled) {
            fallSource = HealthServicesFallSource(this)
            fallSource.start { detectedAtMs ->
                val clock = clockTracker.current(detectedAtMs)
                val envelope = WatchFallEvent.build(
                    builder = builder,
                    eventId = "wear-watch-" + UUID.randomUUID().toString(),
                    observedAtMs = clockTracker.observedAtMs(detectedAtMs),
                    sequence = sequence.incrementAndGet(),
                    clockSync = clock,
                    capabilities = collector.capabilities(),
                    hardwareVerified = false,
                )
                enqueueIfValid(envelope)
            }
        }

        scheduler.execute { syncClock() }
        scheduler.scheduleWithFixedDelay({ drainQueue() }, DRAIN_INTERVAL_MS, DRAIN_INTERVAL_MS, TimeUnit.MILLISECONDS)
        scheduler.scheduleWithFixedDelay(
            { sendHeartbeat() },
            config.heartbeatIntervalMs,
            config.heartbeatIntervalMs,
            TimeUnit.MILLISECONDS,
        )
    }

    private fun enqueueIfValid(envelope: EvidenceEnvelope) {
        val errors = EnvelopeValidator.validate(envelope)
        if (errors.isNotEmpty()) {
            Log.w(TAG, "Envelope inválido descartado: $errors")
            return
        }
        queue.enqueue(envelope.sessionId, envelope.eventId, envelope.toJson())
    }

    private fun syncClock() {
        val serverMs = runCatching { transport.fetchServerTimeMs() }.getOrNull() ?: return
        clockTracker.onSync(System.currentTimeMillis(), serverMs, ClockSource.NETWORK)
    }

    private fun drainQueue() {
        runCatching { sender.drain() }.onFailure { Log.w(TAG, "Falha ao drenar fila: ${it.javaClass.simpleName}") }
    }

    private fun sendHeartbeat() {
        if (!::collector.isInitialized) return
        val paired = session ?: return
        val now = System.currentTimeMillis()
        val payload = Heartbeat.payload(
            deviceId = paired.deviceId,
            sessionId = paired.sessionId,
            observedAtMs = clockTracker.observedAtMs(now),
            sequence = heartbeatSequence.incrementAndGet(),
            active = true,
            clockSync = clockTracker.current(now),
            capabilities = collector.capabilities(),
            quality = Quality("VALID"),
        )
        runCatching { sender.heartbeat(Heartbeat.toJson(payload)) }
    }

    override fun onDestroy() {
        running = false
        if (::collector.isInitialized) collector.stop()
        if (::fallSource.isInitialized) fallSource.stop()
        scheduler.shutdownNow()
        session = null
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun createNotificationChannel() {
        val channel = NotificationChannel(
            CHANNEL_ID,
            getString(R.string.service_channel_name),
            NotificationManager.IMPORTANCE_LOW,
        )
        val manager = getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(channel)
    }

    private fun buildNotification(): Notification {
        val intent = Intent(this, MainActivity::class.java)
        val pending = PendingIntent.getActivity(
            this,
            0,
            intent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle(getString(R.string.service_notification_title))
            .setContentText(getString(R.string.service_notification_text))
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setOngoing(true)
            .setContentIntent(pending)
            .build()
    }

    companion object {
        private const val TAG = "FallGuardWearService"
        private const val CHANNEL_ID = "fallguard_wear_collector"
        private const val NOTIFICATION_ID = 1001
        private const val DRAIN_INTERVAL_MS = 5_000L

        /** Indica se a coleta está ativa no processo (para o status da tela do relógio). */
        @Volatile
        var running: Boolean = false
            private set
    }
}
