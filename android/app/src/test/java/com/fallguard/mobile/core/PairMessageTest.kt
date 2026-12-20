package com.fallguard.mobile.core

import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PairMessageTest {

    @Test
    fun buildsWatchPairMessageWithSessionAndWrist() {
        val json = PairMessage.build(
            baseUrl = "https://fallguard-v12.jjnetwork.com.br",
            sessionId = "sess-rc33-01",
            subjectRef = "subject-demo",
            token = "tok_1234567890abcdef",
        )
        assertNotNull(json)
        json!!
        assertTrue(json.contains("\"v\":1"))
        assertTrue(json.contains("\"base_url\":\"https://fallguard-v12.jjnetwork.com.br\""))
        assertTrue(json.contains("\"session_id\":\"sess-rc33-01\""))
        assertTrue(json.contains("\"subject_ref\":\"subject-demo\""))
        assertTrue(json.contains("\"token\":\"tok_1234567890abcdef\""))
        assertTrue(json.contains("\"body_position\":\"WRIST\""))
    }

    @Test
    fun normalizesBaseUrlAndRejectsHttp() {
        val json = PairMessage.build(
            baseUrl = "https://demo.example.org/",
            sessionId = "sess-rc33-01",
            subjectRef = "subject-demo",
            token = "tok_1234567890abcdef",
        )
        assertNotNull(json)
        assertTrue(json!!.contains("\"base_url\":\"https://demo.example.org\""))
        assertNull(
            PairMessage.build(
                baseUrl = "http://demo.example.org",
                sessionId = "sess-rc33-01",
                subjectRef = "subject-demo",
                token = "tok_1234567890abcdef",
            ),
        )
        assertNull(Pairing.normalizeBaseUrl("https://demo.example.org/capture.html"))
    }

    @Test
    fun rejectsInvalidTokenAndSession() {
        assertNull(
            PairMessage.build(
                baseUrl = "https://demo.example.org",
                sessionId = "sess-rc33-01",
                subjectRef = "subject-demo",
                token = "curto",
            ),
        )
        assertNull(
            PairMessage.build(
                baseUrl = "https://demo.example.org",
                sessionId = "sessao com espaco",
                subjectRef = "subject-demo",
                token = "tok_1234567890abcdef",
            ),
        )
    }

    @Test
    fun rejectsPositionOtherThanWrist() {
        assertNull(
            PairMessage.build(
                baseUrl = "https://demo.example.org",
                sessionId = "sess-rc33-01",
                subjectRef = "subject-demo",
                token = "tok_1234567890abcdef",
                bodyPosition = "POCKET",
            ),
        )
        assertFalse(Pairing.isValidPosition("FOOT"))
    }
}
