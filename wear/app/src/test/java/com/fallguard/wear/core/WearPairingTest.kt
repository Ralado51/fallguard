package com.fallguard.wear.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WearPairingTest {

    private fun json(
        v: Int = 1,
        baseUrl: String = "https://fallguard-v12.jjnetwork.com.br",
        sessionId: String = "sess-rc33-01",
        subjectRef: String = "subject-demo",
        token: String = "tok_1234567890abcdef",
        bodyPosition: String = "WRIST",
    ): String =
        "{\"v\":$v,\"base_url\":\"$baseUrl\",\"session_id\":\"$sessionId\"," +
            "\"subject_ref\":\"$subjectRef\",\"token\":\"$token\",\"body_position\":\"$bodyPosition\"}"

    @Test
    fun acceptsValidPairMessageFromPhone() {
        val parsed = WearPairing.parseMessage(json())
        assertNotNull(parsed)
        parsed!!
        assertEquals("https://fallguard-v12.jjnetwork.com.br", parsed.baseUrl)
        assertEquals("sess-rc33-01", parsed.sessionId)
        assertEquals("subject-demo", parsed.subjectRef)
        assertEquals("tok_1234567890abcdef", parsed.token)
        assertEquals("WRIST", parsed.bodyPosition)
    }

    @Test
    fun rejectsHttpBaseUrl() {
        assertNull(WearPairing.parseMessage(json(baseUrl = "http://fallguard-v12.jjnetwork.com.br")))
        assertNull(WearPairing.parseMessage(json(baseUrl = "https://host.example/capture.html")))
    }

    @Test
    fun rejectsTamperedPayload() {
        assertNull(WearPairing.parseMessage(json(v = 2)))
        assertNull(WearPairing.parseMessage(json(sessionId = "sessao com espaco")))
        assertNull(WearPairing.parseMessage(json().dropLast(1)))
        assertNull(WearPairing.parseMessage(""))
    }

    @Test
    fun rejectsInvalidToken() {
        assertNull(WearPairing.parseMessage(json(token = "curto")))
        assertNull(WearPairing.parseMessage(json(token = "tok_com_espaco!")))
    }

    @Test
    fun rejectsInvalidPosition() {
        assertNull(WearPairing.parseMessage(json(bodyPosition = "FOOT")))
        assertNull(WearPairing.parseMessage(json(bodyPosition = "POCKET")))
    }

    @Test
    fun generatesWearSpecificDeviceId() {
        val id = WearPairing.generateDeviceId()
        assertTrue(Regex("^wear-[0-9a-f]{4}$").matches(id))
    }
}
