package com.fallguard.mobile.service

import com.fallguard.mobile.core.RelayInbox
import com.fallguard.mobile.storage.FileOutboxStore
import com.google.android.gms.wearable.MessageEvent
import com.google.android.gms.wearable.WearableListenerService
import java.io.File

/**
 * Receptor do transporte VIA_PHONE do relógio (M12, experimental).
 *
 * Escuta os paths `/fallguard/v2/envelope` e `/fallguard/v2/heartbeat` do Wear OS Data Layer
 * e grava na caixa persistente `relay_inbox.txt`. Não guarda token nem envia diretamente:
 * o CaptureService em primeiro plano (com o token em memória) drena para a fila idempotente
 * e faz o POST HTTPS. Sem o serviço de coleta ativo, as mensagens ficam pendentes no arquivo.
 * Nenhum payload é logado.
 */
class WearRelayListenerService : WearableListenerService() {
    override fun onMessageReceived(messageEvent: MessageEvent) {
        val payload = runCatching { String(messageEvent.data, Charsets.UTF_8) }.getOrNull() ?: return
        val inbox = RelayInbox(FileOutboxStore(File(filesDir, "relay_inbox.txt")))
        inbox.accept(messageEvent.path, payload, System.currentTimeMillis())
    }
}
