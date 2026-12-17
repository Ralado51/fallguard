package com.fallguard.mobile

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.text.InputType
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView

/**
 * Tela mínima de controle manual. O app fica DESLIGADO por padrão: a coleta só começa com
 * BASE_URL https configurado no build e token de sessão digitado pelo operador (mantido só em
 * memória). Nenhum dado pessoal é exibido ou persistido.
 */
class MainActivity : Activity() {

    private lateinit var baseUrlField: EditText
    private lateinit var tokenField: EditText
    private lateinit var sessionIdField: EditText
    private lateinit var subjectRefField: EditText
    private lateinit var deviceIdField: EditText
    private lateinit var bodyPositionField: EditText
    private lateinit var statusView: TextView

    private var pendingStart = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(48, 48, 48, 48)
        }

        fun label(labelText: String) = TextView(this).apply { text = labelText }
        fun field(hintText: String, initial: String = "", password: Boolean = false) = EditText(this).apply {
            hint = hintText
            setText(initial)
            if (password) inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        }

        baseUrlField = field("Base URL HTTPS", AppConfig.BASE_URL)
        tokenField = field("Token de sessão (memória apenas)", password = true)
        sessionIdField = field("session_id")
        subjectRefField = field("subject_ref")
        deviceIdField = field("device_id", "android-demo-device")
        bodyPositionField = field("body_position (POCKET/HAND/UNKNOWN)", AppConfig.DEFAULT_BODY_POSITION)
        statusView = label(
            "Status: parado. App experimental — não é dispositivo médico. " +
                "Validação em aparelho físico pendente (HV-11).",
        )

        val startButton = Button(this).apply { text = "Iniciar coleta" }
        val stopButton = Button(this).apply { text = "Parar coleta" }
        startButton.setOnClickListener { requestPermissionsAndStart() }
        stopButton.setOnClickListener { stopCapture() }

        root.addView(label("FallGuard Mobile — coleta IMU experimental"))
        root.addView(baseUrlField)
        root.addView(tokenField)
        root.addView(sessionIdField)
        root.addView(subjectRefField)
        root.addView(deviceIdField)
        root.addView(bodyPositionField)
        root.addView(startButton)
        root.addView(stopButton)
        root.addView(statusView)
        setContentView(root)
    }

    private fun requestPermissionsAndStart() {
        val needed = ArrayList<String>()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
            checkSelfPermission(Manifest.permission.ACTIVITY_RECOGNITION) != PackageManager.PERMISSION_GRANTED
        ) {
            needed.add(Manifest.permission.ACTIVITY_RECOGNITION)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            needed.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        if (needed.isEmpty()) {
            startCapture()
        } else {
            pendingStart = true
            requestPermissions(needed.toTypedArray(), REQ_PERMISSIONS)
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != REQ_PERMISSIONS) return
        val activityGranted = Build.VERSION.SDK_INT < Build.VERSION_CODES.Q ||
            checkSelfPermission(Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED
        if (pendingStart && activityGranted) {
            pendingStart = false
            startCapture()
        } else {
            pendingStart = false
            statusView.text = "Status: permissão de reconhecimento de atividade negada; coleta não iniciada."
        }
    }

    private fun startCapture() {
        val baseUrl = baseUrlField.text.toString().trim()
        val token = tokenField.text.toString().trim()
        if (!baseUrl.startsWith("https://")) {
            statusView.text = "Status: BASE_URL deve usar https:// (cleartext proibido)."
            return
        }
        if (token.isEmpty() || sessionIdField.text.isBlank() || subjectRefField.text.isBlank() ||
            deviceIdField.text.isBlank()
        ) {
            statusView.text = "Status: preencha token, session_id, subject_ref e device_id."
            return
        }
        val intent = Intent(this, CaptureService::class.java).apply {
            putExtra(CaptureService.EXTRA_BASE_URL, baseUrl)
            putExtra(CaptureService.EXTRA_TOKEN, token)
            putExtra(CaptureService.EXTRA_SESSION_ID, sessionIdField.text.toString().trim())
            putExtra(CaptureService.EXTRA_SUBJECT_REF, subjectRefField.text.toString().trim())
            putExtra(CaptureService.EXTRA_DEVICE_ID, deviceIdField.text.toString().trim())
            putExtra(CaptureService.EXTRA_BODY_POSITION, bodyPositionField.text.toString().trim().uppercase())
        }
        startForegroundService(intent)
        statusView.text = "Status: coleta iniciada (provenance=${if (AppConfig.LIVE_CAPTURE) "LIVE" else "SYNTHETIC"})."
    }

    private fun stopCapture() {
        stopService(Intent(this, CaptureService::class.java))
        statusView.text = "Status: coleta parada."
    }

    companion object {
        private const val REQ_PERMISSIONS = 1001
    }
}
