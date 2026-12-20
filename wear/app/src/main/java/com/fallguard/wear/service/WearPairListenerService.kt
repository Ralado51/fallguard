package com.fallguard.wear.service

import com.fallguard.wear.core.WearPairing
import com.fallguard.wear.core.WearSession
import com.fallguard.wear.core.WearSessionMemory
import com.google.android.gms.wearable.MessageEvent
import com.google.android.gms.wearable.WearableListenerService

/**
 * Recebe a sessão do app do celular pelo Wear OS Data Layer (`/fallguard/pair`).
 * Valida com as mesmas regras do app Android; se inválida, não guarda nada e mostra erro
 * humano na tela. A sessão/token ficam somente em memória (WearSessionMemory). Nenhum
 * payload é logado.
 */
class WearPairListenerService : WearableListenerService() {
    override fun onMessageReceived(messageEvent: MessageEvent) {
        if (messageEvent.path != WearPairing.PATH) return
        val raw = runCatching { String(messageEvent.data, Charsets.UTF_8) }.getOrNull()
        val payload = raw?.let { WearPairing.parseMessage(it) }
        if (payload == null) {
            WearSessionMemory.setError("Sessão inválida recebida do celular. Gere um novo QR e envie de novo.")
            return
        }
        WearSessionMemory.setSession(
            WearSession(
                baseUrl = payload.baseUrl,
                sessionId = payload.sessionId,
                subjectRef = payload.subjectRef,
                token = payload.token,
                bodyPosition = payload.bodyPosition,
                deviceId = WearPairing.generateDeviceId(),
            ),
        )
    }
}
