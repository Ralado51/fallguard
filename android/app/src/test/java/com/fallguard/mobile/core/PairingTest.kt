package com.fallguard.mobile.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Base64

class PairingTest {

    private val origin = "https://fallguard-v12.jjnetwork.com.br"

    private fun payloadJson(
        v: Int = 1,
        sessionId: String = "sess-rc32-01",
        subjectRef: String = "subject-demo",
        token: String = "tok_1234567890abcdef",
        deviceId: String = "web-capture-phone",
        bodyPosition: String = "POCKET",
    ): String =
        "{\"v\":$v,\"session_id\":\"$sessionId\",\"subject_ref\":\"$subjectRef\"," +
            "\"token\":\"$token\",\"device_id\":\"$deviceId\",\"body_position\":\"$bodyPosition\"}"

    private fun encode(json: String): String =
        Base64.getUrlEncoder().withoutPadding().encodeToString(json.toByteArray(Charsets.UTF_8))

    private fun link(path: String = "/capture.html", json: String = payloadJson(), base: String = origin): String =
        "$base$path#pair=${encode(json)}"

    @Test
    fun acceptsValidCaptureQrAndDerivesBaseUrl() {
        val parsed = Pairing.parseLink(link())
        assertNotNull(parsed)
        parsed!!
        assertEquals(origin, parsed.baseUrl)
        assertEquals("/capture.html", parsed.endpoint)
        assertEquals("sess-rc32-01", parsed.payload.sessionId)
        assertEquals("subject-demo", parsed.payload.subjectRef)
        assertEquals("tok_1234567890abcdef", parsed.payload.token)
        assertEquals("POCKET", parsed.payload.bodyPosition)
    }

    @Test
    fun acceptsValidSpikeQrAndKeepsNonDefaultPort() {
        val parsed = Pairing.parseLink(link(path = "/spike.html", base = "https://demo.example.org:8443"))
        assertNotNull(parsed)
        assertEquals("https://demo.example.org:8443", parsed!!.baseUrl)
        assertEquals("/spike.html", parsed.endpoint)
        // Porta padrão 443 não é repetida na base URL.
        val defaultPort = Pairing.parseLink(link(base = "https://demo.example.org:443"))
        assertEquals("https://demo.example.org", defaultPort!!.baseUrl)
    }

    @Test
    fun rejectsHttpHost() {
        assertNull(Pairing.parseLink(link(base = "http://fallguard-v12.jjnetwork.com.br")))
    }

    @Test
    fun rejectsTamperedPayload() {
        val encoded = encode(payloadJson())
        val flipped = if (encoded.last() == 'A') encoded.dropLast(1) + 'B' else encoded.dropLast(1) + 'A'
        assertNull(Pairing.decodePayload(flipped))
        // JSON válido em base64url, mas com session_id fora do padrão.
        assertNull(Pairing.parseLink(link(json = payloadJson(sessionId = "sessao com espaco"))))
        // Versão diferente de 1 também é recusada.
        assertNull(Pairing.parseLink(link(json = payloadJson(v = 2))))
    }

    @Test
    fun rejectsInvalidToken() {
        assertNull(Pairing.parseLink(link(json = payloadJson(token = "curto"))))
        assertNull(Pairing.parseLink(link(json = payloadJson(token = "tok_com_espaco!"))))
    }

    @Test
    fun rejectsInvalidPosition() {
        assertNull(Pairing.parseLink(link(json = payloadJson(bodyPosition = "FOOT"))))
        assertNull(Pairing.parseLink(link(json = payloadJson(bodyPosition = "pocket"))))
    }

    @Test
    fun rejectsBrokenBase64() {
        assertNull(Pairing.parseLink("$origin/capture.html#pair=%%%nao-base64%%%"))
        assertNull(Pairing.parseLink("$origin/capture.html#pair=A"))
        assertNull(Pairing.decodePayload(""))
        // Rota fora do contrato do painel também é recusada.
        assertNull(Pairing.parseLink(link(path = "/care.html")))
    }

    @Test
    fun generatesAndroidSpecificDeviceId() {
        val id = Pairing.generateDeviceId()
        assertTrue(Regex("^android-app-[0-9a-f]{4}$").matches(id))
        assertTrue(id != "web-capture-phone")
    }
}
