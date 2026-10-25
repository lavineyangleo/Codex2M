package com.codexbridge.websocks.infra

import com.codexbridge.websocks.core.PairingLinks
import com.codexbridge.websocks.core.UpdateRelease
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.HttpURLConnection
import java.net.InetSocketAddress
import java.net.Proxy
import java.net.URI

object UpdateTransport {
    private fun open(proxy: LoopbackForwarder, path: String, cookie: String): HttpURLConnection {
        require(cookie.isNotBlank() && !cookie.contains('\r') && !cookie.contains('\n')) { "请先连接电脑完成登录" }
        val url = URI(PairingLinks.origin(proxy.profile.webUrl) + "/api/web-apk-updates/" + path)
        return (url.toURL().openConnection(Proxy(Proxy.Type.HTTP, InetSocketAddress("127.0.0.1", proxy.port))) as HttpURLConnection).apply {
            connectTimeout = 15000; readTimeout = 30000; instanceFollowRedirects = false
            setRequestProperty("Cookie", cookie); setRequestProperty("Accept-Encoding", "identity")
            setRequestProperty("Connection", "close")
        }
    }
    private fun requireSuccess(connection: HttpURLConnection) {
        val status = connection.responseCode
        check(status == 200) { when (status) {
            401, 403 -> "登录已失效，请先重新配对电脑"
            404, 503 -> "电脑端尚未提供更新，请稍后重试"
            else -> "更新服务返回 HTTP $status，请检查连接"
        } }
    }
    fun manifest(proxy: LoopbackForwarder, cookie: String): String {
        val connection = open(proxy, "manifest", cookie)
        try {
            requireSuccess(connection)
            return connection.inputStream.use { input ->
                val out = ByteArrayOutputStream(); val buffer = ByteArray(4096)
                while (true) {
                    val n = input.read(buffer); if (n < 0) break
                    check(out.size() + n <= 32768) { "更新清单过大" }; out.write(buffer, 0, n)
                }
                String(out.toByteArray(), Charsets.UTF_8)
            }
        } finally { connection.disconnect() }
    }
    fun download(proxy: LoopbackForwarder, cookie: String, release: UpdateRelease, destination: File) {
        release.validate()
        val connection = open(proxy, "apk?sha256=" + release.sha256, cookie)
        try {
            requireSuccess(connection)
            val expectedLength = connection.contentLengthLong
            check(expectedLength == -1L || expectedLength == release.size) { "更新大小与清单不一致" }
            connection.inputStream.use { input -> destination.outputStream().use { output ->
                val buffer = ByteArray(65536); var size = 0L
                while (true) {
                    val n = input.read(buffer); if (n < 0) break
                    size += n; check(size <= release.size) { "更新文件超过声明大小" }; output.write(buffer, 0, n)
                }
                check(size == release.size) { "更新下载未完成，请重试" }
            } }
            release.verify(destination)
        } catch (error: Exception) { destination.delete(); throw error }
        finally { connection.disconnect() }
    }
}
