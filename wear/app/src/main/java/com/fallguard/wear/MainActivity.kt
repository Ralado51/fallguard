package com.fallguard.wear

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.content.ContextCompat
import com.fallguard.wear.service.WearCollectorService

/**
 * Tela mínima: mostra o status e permite iniciar/parar a coleta explicitamente.
 * App desligado por padrão: com BuildConfig.WEAR_ENABLED=false o botão fica desabilitado.
 */
class MainActivity : Activity() {
    private lateinit var statusView: TextView
    private lateinit var toggleButton: Button
    private lateinit var config: WearConfig

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        config = WearConfig(this)

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(24, 24, 24, 24)
        }
        statusView = TextView(this).apply {
            text = getString(R.string.not_medical_device)
            gravity = Gravity.CENTER
        }
        toggleButton = Button(this).apply {
            setOnClickListener { onToggleClicked() }
        }
        root.addView(statusView)
        root.addView(toggleButton)
        setContentView(root)
        refreshUi()
    }

    private fun refreshUi() {
        if (!config.buildEnabled) {
            statusView.text = getString(R.string.not_medical_device) +
                "\nApp desligado por padrão (WEAR_ENABLED=false)."
            toggleButton.text = "Desligado"
            toggleButton.isEnabled = false
            return
        }
        statusView.text = getString(R.string.not_medical_device) +
            "\nTransporte: ${config.transport} | ${config.samplingHz} Hz" +
            "\nEvento do relógio: ${if (config.healthServicesFallEnabled) "habilitado" else "desabilitado"}"
        toggleButton.text = if (config.enabledByUser) "Parar coleta" else "Iniciar coleta"
    }

    private fun onToggleClicked() {
        if (!config.buildEnabled) return
        if (config.enabledByUser) {
            config.enabled = false
            stopService(Intent(this, WearCollectorService::class.java))
        } else {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) !=
                PackageManager.PERMISSION_GRANTED
            ) {
                requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQ_NOTIFICATIONS)
            }
            config.enabled = true
            ContextCompat.startForegroundService(this, Intent(this, WearCollectorService::class.java))
        }
        refreshUi()
    }

    companion object {
        private const val REQ_NOTIFICATIONS = 42
    }
}
