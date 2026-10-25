package com.codexbridge.websocks.infra

import com.codexbridge.websocks.core.PairingCredential
import com.codexbridge.websocks.core.PairingLinks
import java.net.HttpURLConnection
import java.net.InetSocketAddress
import java.net.Proxy
import java.net.URI

class PairingResponse(val status: Int, val body: String, val cookies: List<String>)

/** Same real HTTP exchange is used by Android and the JVM verification runner. */
object PairingTransport {
    fun redeem(forwarder: LoopbackForwarder, credential: PairingCredential): PairingResponse {
        val origin = PairingLinks.origin(forwarder.profile.webUrl)
        val connection = URI("$origin/api/pairing/redeem").toURL().openConnection(
            Proxy(Proxy.Type.HTTP, InetSocketAddress("127.0.0.1", forwarder.port))) as HttpURLConnection
        try {
            connection.apply {
                requestMethod = "POST"; doOutput = true
                instanceFollowRedirects = false; connectTimeout = 15_000; readTimeout = 30_000
                setRequestProperty("Content-Type", "application/json")
                setRequestProperty("Accept", "application/json")
                setRequestProperty("Origin", origin)
                setRequestProperty("Connection", "close")
            }
            val body = credential.requestBody().toByteArray(Charsets.UTF_8)
            connection.setFixedLengthStreamingMode(body.size)
            connection.outputStream.use { it.write(body) }
            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val response = stream?.bufferedReader(Charsets.UTF_8)?.use { reader ->
                val buffer = CharArray(8193)
                var size = 0
                while (size < buffer.size) {
                    val read = reader.read(buffer, size, buffer.size - size)
                    if (read < 0) break
                    size += read
                }
                require(size <= 8192) { "配对响应过大，请检查电脑地址" }
                String(buffer, 0, size)
            } ?: ""
            val cookies = connection.headerFields.entries.filter { it.key?.equals("Set-Cookie", true) == true }
                .flatMap { it.value }.filter { it.startsWith("codexbridge_web_session=device.") &&
                    it.contains("httponly", true) && !it.contains('\r') && !it.contains('\n') }
            return PairingResponse(status, response, cookies)
        } finally { connection.disconnect() }
    }
}
