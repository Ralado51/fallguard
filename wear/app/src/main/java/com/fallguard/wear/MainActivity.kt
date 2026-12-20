package com.fallguard.wear

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.content.ContextCompat
import com.fallguard.wear.core.WearSessionMemory
import com.fallguard.wear.service.WearCollectorService

/**
 * Tela redonda do relógio: logo FallGuard, status (Aguardando o celular / Pronto /
 * Coletando / erro humano) e botões Iniciar/Parar. A sessão chega do celular pelo Data
 * Layer e fica só em memória; a coleta só começa com a sessão presente e o toque em Iniciar.
 */
class MainActivity : Activity() {
    private lateinit var statusView: TextView
    private lateinit var startButton: Button
    private lateinit var stopButton: Button
    private lateinit var config: WearConfig

    private val sessionListener: () -> Unit = {
        runOnUiThread { refreshUi() }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        config = WearConfig(this)

        val ink = Color.parseColor("#052B2E")
        val mint = Color.parseColor("#8FF7EC")
        val soft = Color.parseColor("#E2F1F1")

        fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

        val root = FrameLayout(this).apply { setBackgroundColor(ink) }
        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(dp(16), dp(12), dp(16), dp(12))
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
        }

        val logo = ImageView(this).apply {
            setImageResource(R.drawable.ic_fg_logo)
            contentDescription = "FallGuard — escudo com linha de pulso"
            layoutParams = LinearLayout.LayoutParams(dp(32), dp(32))
        }
        val title = TextView(this).apply {
            text = "FallGuard"
            textSize = 16f
            setTypeface(typeface, Typeface.BOLD)
            setTextColor(mint)
            gravity = Gravity.CENTER
        }
        val notice = TextView(this).apply {
            text = getString(R.string.not_medical_device)
            textSize = 9f
            setTextColor(Color.parseColor("#C2D3D6"))
            gravity = Gravity.CENTER
        }
        statusView = TextView(this).apply {
            text = "Aguardando o celular"
            textSize = 13f
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
            setPadding(0, dp(6), 0, dp(6))
        }
        startButton = Button(this).apply {
            text = "Iniciar"
            isAllCaps = false
            textSize = 13f
            setTypeface(typeface, Typeface.BOLD)
            setTextColor(ink)
            backgroundTintList = ColorStateList.valueOf(mint)
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(40))
        }
        stopButton = Button(this).apply {
            text = "Parar"
            isAllCaps = false
            textSize = 13f
            setTextColor(ink)
            backgroundTintList = ColorStateList.valueOf(soft)
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(40))
        }

        startButton.setOnClickListener { onStartClicked() }
        stopButton.setOnClickListener { onStopClicked() }

        content.addView(logo)
        content.addView(title)
        content.addView(notice)
        content.addView(statusView)
        content.addView(startButton)
        content.addView(stopButton)
        root.addView(content)
        setContentView(root)
        refreshUi()
    }

    override fun onResume() {
        super.onResume()
        WearSessionMemory.addListener(sessionListener)
        refreshUi()
    }

    override fun onPause() {
        WearSessionMemory.removeListener(sessionListener)
        super.onPause()
    }

    private fun refreshUi() {
        val session = WearSessionMemory.current()
        val running = WearCollectorService.running
        statusView.text = when {
            !config.buildEnabled -> "Desligado neste build (WEAR_ENABLED=false)"
            session == null -> WearSessionMemory.lastError ?: "Aguardando o celular"
            running -> "Coletando"
            else -> "Pronto"
        }
        startButton.isEnabled = config.buildEnabled && session != null && !running
        stopButton.isEnabled = config.buildEnabled && running
    }

    private fun onStartClicked() {
        if (!config.buildEnabled || WearSessionMemory.current() == null) return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQ_NOTIFICATIONS)
        }
        config.enabled = true
        ContextCompat.startForegroundService(this, Intent(this, WearCollectorService::class.java))
        statusView.postDelayed({ refreshUi() }, 400L)
    }

    private fun onStopClicked() {
        if (!config.buildEnabled) return
        config.enabled = false
        stopService(Intent(this, WearCollectorService::class.java))
        statusView.postDelayed({ refreshUi() }, 400L)
    }

    companion object {
        private const val REQ_NOTIFICATIONS = 42
    }
}
