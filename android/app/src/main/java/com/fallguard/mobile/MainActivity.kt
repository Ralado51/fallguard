package com.fallguard.mobile

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.os.Build
import android.os.Bundle
import android.text.InputType
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import com.fallguard.mobile.core.PairMessage
import com.fallguard.mobile.core.Pairing
import com.fallguard.mobile.core.SessionMemory
import com.google.android.gms.common.api.ApiException
import com.google.android.gms.common.api.CommonStatusCodes
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions
import com.google.android.gms.wearable.Wearable
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning

/**
 * Tela mínima de controle manual. O app fica DESLIGADO por padrão: a coleta só começa com
 * BASE_URL https configurado no build e sessão preenchida pelo QR do painel (ou digitada).
 * O token fica apenas em memória do processo e nunca vai para log, Toast, arquivo, extra de
 * Intent ou SharedPreferences.
 */
class MainActivity : Activity() {

    private lateinit var baseUrlField: EditText
    private lateinit var tokenField: EditText
    private lateinit var sessionIdField: EditText
    private lateinit var subjectRefField: EditText
    private lateinit var deviceIdField: EditText
    private lateinit var bodyPositionField: EditText
    private lateinit var pasteLinkField: EditText
    private lateinit var sendToWatchButton: Button
    private lateinit var statusView: TextView

    private var pendingStart = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val ink = Color.parseColor("#052B2E")
        val mint = Color.parseColor("#8FF7EC")
        val paper = Color.parseColor("#F2F6F7")
        val muted = Color.parseColor("#45595E")
        val primaryStrong = Color.parseColor("#0D5C61")
        val primarySoft = Color.parseColor("#E2F1F1")

        fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(paper)
        }

        // Cabeçalho de marca: logo (escudo com linha de pulso) + nome + aviso.
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(ink)
            setPadding(dp(20), dp(20), dp(20), dp(20))
        }
        val logo = ImageView(this).apply {
            setImageResource(R.drawable.ic_fg_logo)
            contentDescription = "FallGuard — escudo com linha de pulso"
            layoutParams = LinearLayout.LayoutParams(dp(48), dp(48))
        }
        val brandBox = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
            ).apply { marginStart = dp(12) }
        }
        val brandName = TextView(this).apply {
            text = "FallGuard"
            textSize = 24f
            setTypeface(typeface, Typeface.BOLD)
            setTextColor(mint)
        }
        val notice = TextView(this).apply {
            text = "Protótipo experimental · não aciona emergência"
            textSize = 12f
            setTextColor(Color.parseColor("#C2D3D6"))
        }
        brandBox.addView(brandName)
        brandBox.addView(notice)
        header.addView(logo)
        header.addView(brandBox)
        root.addView(header)

        val body = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(20), dp(20), dp(20))
        }

        fun label(labelText: String, color: Int = ink) = TextView(this).apply {
            text = labelText
            setTextColor(color)
            textSize = 14f
        }
        fun field(hintText: String, initial: String = "", password: Boolean = false) = EditText(this).apply {
            hint = hintText
            setText(initial)
            setTextColor(ink)
            if (password) inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        }
        fun primaryButton(labelText: String) = Button(this).apply {
            text = labelText
            isAllCaps = false
            textSize = 18f
            setTypeface(typeface, Typeface.BOLD)
            setTextColor(ink)
            backgroundTintList = ColorStateList.valueOf(mint)
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(56))
        }
        fun secondaryButton(labelText: String, tint: Int, textColor: Int) = Button(this).apply {
            text = labelText
            isAllCaps = false
            setTextColor(textColor)
            backgroundTintList = ColorStateList.valueOf(tint)
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(48))
        }

        val scanButton = primaryButton("Ler QR do painel")
        pasteLinkField = field("Colar link do QR").apply {
            hint = "Colar link do QR"
            setSingleLine(true)
        }
        val pasteButton = secondaryButton("Usar link", primarySoft, ink)
        sendToWatchButton = secondaryButton("Enviar ao relógio", primarySoft, ink).apply {
            isEnabled = false
        }
        val manualLabel = label("Ou digite os dados manualmente:", muted)

        baseUrlField = field("Base URL HTTPS", AppConfig.BASE_URL)
        tokenField = field("Token de sessão (memória apenas)", password = true)
        sessionIdField = field("session_id")
        subjectRefField = field("subject_ref")
        deviceIdField = field("device_id", Pairing.generateDeviceId())
        bodyPositionField = field("body_position (POCKET padrão)", AppConfig.DEFAULT_BODY_POSITION)
        statusView = label(
            "Status: parado. App experimental — não é dispositivo médico. " +
                "Validação em aparelho físico pendente (HV-11).",
            muted,
        )

        val startButton = secondaryButton("Iniciar coleta", primaryStrong, Color.WHITE)
        val stopButton = secondaryButton("Parar coleta", primarySoft, ink)
        scanButton.setOnClickListener { launchQrScanner() }
        pasteButton.setOnClickListener { applyPairingLink(pasteLinkField.text.toString()) }
        sendToWatchButton.setOnClickListener { sendPairingToWatch() }
        startButton.setOnClickListener { requestPermissionsAndStart() }
        stopButton.setOnClickListener { stopCapture() }

        body.addView(scanButton)
        body.addView(pasteLinkField)
        body.addView(pasteButton)
        body.addView(sendToWatchButton)
        body.addView(manualLabel)
        body.addView(baseUrlField)
        body.addView(tokenField)
        body.addView(sessionIdField)
        body.addView(subjectRefField)
        body.addView(deviceIdField)
        body.addView(bodyPositionField)
        body.addView(startButton)
        body.addView(stopButton)
        body.addView(statusView)

        val scroll = ScrollView(this).apply {
            setBackgroundColor(paper)
            addView(body)
        }
        root.addView(
            scroll,
            LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f),
        )
        setContentView(root)
    }

    private fun launchQrScanner() {
        try {
            val options = GmsBarcodeScannerOptions.Builder()
                .setBarcodeFormats(Barcode.FORMAT_QR_CODE)
                .build()
            GmsBarcodeScanning.getClient(this, options)
                .startScan()
                .addOnSuccessListener { barcode ->
                    val raw = barcode.rawValue
                    if (raw.isNullOrBlank()) {
                        statusView.text = "Status: QR sem conteúdo. Nada foi preenchido."
                    } else {
                        applyPairingLink(raw)
                    }
                }
                .addOnCanceledListener {
                    statusView.text = "Status: leitura do QR cancelada. Nada foi preenchido."
                }
                .addOnFailureListener { error ->
                    val code = (error as? ApiException)?.statusCode
                    statusView.text = when (code) {
                        CommonStatusCodes.SERVICE_DISABLED ->
                            "Status: Google Play Services indisponível para ler o QR. " +
                                "Use o link colado ou a digitação manual."
                        else ->
                            "Status: não foi possível abrir a leitura do QR. " +
                                "Use o link colado ou a digitação manual."
                    }
                }
        } catch (e: Exception) {
            statusView.text = "Status: não foi possível abrir a leitura do QR. " +
                "Use o link colado ou a digitação manual."
        }
    }

    /** Valida o QR/link; se inválido, nada é preenchido. O token fica só em memória. */
    private fun applyPairingLink(raw: String) {
        val link = Pairing.parseLink(raw)
        if (link == null) {
            statusView.text = "Status: QR inválido ou não é do painel do FallGuard. Nada foi preenchido."
            return
        }
        baseUrlField.setText(link.baseUrl)
        tokenField.setText(link.payload.token)
        sessionIdField.setText(link.payload.sessionId)
        subjectRefField.setText(link.payload.subjectRef)
        deviceIdField.setText(Pairing.generateDeviceId())
        bodyPositionField.setText(link.payload.bodyPosition)
        pasteLinkField.setText("")
        sendToWatchButton.isEnabled = true
        statusView.text = "Status: QR lido. Confira os dados e toque em Iniciar coleta ou Enviar ao relógio."
    }

    /**
     * Envia a sessão ao relógio Wear OS pelo Data Layer (`/fallguard/pair`).
     * O token vai só no payload transitório em memória; nenhum log/Toast/arquivo/preferência.
     */
    private fun sendPairingToWatch() {
        val json = PairMessage.build(
            baseUrl = baseUrlField.text.toString(),
            sessionId = sessionIdField.text.toString().trim(),
            subjectRef = subjectRefField.text.toString().trim(),
            token = tokenField.text.toString().trim(),
            bodyPosition = PairMessage.WATCH_BODY_POSITION,
        )
        if (json == null) {
            statusView.text = "Status: dados incompletos ou inválidos para enviar ao relógio."
            return
        }
        statusView.text = "Status: procurando relógio conectado..."
        Wearable.getNodeClient(this).connectedNodes
            .addOnSuccessListener { nodes ->
                val watch = nodes.firstOrNull()
                if (watch == null) {
                    statusView.text = "Status: nenhum relógio conectado. Confira o Wear OS e tente novamente."
                    return@addOnSuccessListener
                }
                Wearable.getMessageClient(this)
                    .sendMessage(watch.id, PairMessage.PATH, json.toByteArray(Charsets.UTF_8))
                    .addOnSuccessListener {
                        statusView.text = "Status: sessão enviada ao relógio. Toque em Iniciar no relógio."
                    }
                    .addOnFailureListener {
                        statusView.text = "Status: falha ao enviar ao relógio. Tente novamente."
                    }
            }
            .addOnFailureListener {
                statusView.text = "Status: não foi possível procurar o relógio conectado."
            }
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
        // Token só em memória do processo: nunca em extra de Intent, arquivo ou log.
        SessionMemory.putToken(token)
        val intent = Intent(this, CaptureService::class.java).apply {
            putExtra(CaptureService.EXTRA_BASE_URL, baseUrl)
            putExtra(CaptureService.EXTRA_SESSION_ID, sessionIdField.text.toString().trim())
            putExtra(CaptureService.EXTRA_SUBJECT_REF, subjectRefField.text.toString().trim())
            putExtra(CaptureService.EXTRA_DEVICE_ID, deviceIdField.text.toString().trim())
            putExtra(CaptureService.EXTRA_BODY_POSITION, bodyPositionField.text.toString().trim().uppercase())
        }
        startForegroundService(intent)
        statusView.text = "Status: coleta iniciada (provenance=${if (AppConfig.LIVE_CAPTURE) "LIVE" else "SYNTHETIC"})."
    }

    private fun stopCapture() {
        SessionMemory.clear()
        stopService(Intent(this, CaptureService::class.java))
        statusView.text = "Status: coleta parada."
    }

    companion object {
        private const val REQ_PERMISSIONS = 1001
    }
}
