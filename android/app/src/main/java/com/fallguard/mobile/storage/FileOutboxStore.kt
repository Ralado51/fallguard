package com.fallguard.mobile.storage

import com.fallguard.mobile.core.OutboxStore
import java.io.File

/** Persistência simples e atômica (arquivo temporário + rename) do outbox no diretório privado. */
class FileOutboxStore(private val file: File) : OutboxStore {
    override fun load(): String? = if (file.exists()) file.readText(Charsets.UTF_8) else null

    override fun save(data: String) {
        val tmp = File(file.parentFile, file.name + ".tmp")
        tmp.writeText(data, Charsets.UTF_8)
        if (!tmp.renameTo(file)) {
            file.writeText(data, Charsets.UTF_8)
            tmp.delete()
        }
    }
}
