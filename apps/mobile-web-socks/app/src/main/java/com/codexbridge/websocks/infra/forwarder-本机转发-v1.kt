package com.codexbridge.websocks.infra

import com.codexbridge.websocks.core.TunnelProfile
import java.io.ByteArrayOutputStream
import java.io.Closeable
import java.io.IOException
import java.io.InputStream
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URI
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.SynchronousQueue
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicLong

/** HTTP forward/CONNECT proxy; TLS stays end-to-end inside WebView. No direct fallback. */
class LoopbackForwarder(profile: TunnelProfile) : Closeable {
    val profile = profile.validate()
    private val server = ServerSocket().apply { bind(InetSocketAddress(InetAddress.getByName("127.0.0.1"), 0), 64) }
    private val sockets = ConcurrentHashMap.newKeySet<Socket>()
    private val pool = ThreadPoolExecutor(0, 64, 30, TimeUnit.SECONDS, SynchronousQueue(), { task ->
        Thread(task, "codex2m-tunnel").apply { isDaemon = true }
    })
    @Volatile private var closed = false
    val port: Int get() = server.localPort
    val bytesUp = AtomicLong()
    val bytesDown = AtomicLong()
    val connections = AtomicLong()

    init {
        Thread({
            while (!closed) {
                val socket = try { server.accept() } catch (_: IOException) { break }
                sockets.add(socket)
                try { pool.execute { handle(socket) } }
                catch (_: RuntimeException) { sockets.remove(socket); socket.close() }
            }
        }, "codex2m-proxy-listener").apply { isDaemon = true; start() }
    }

    private fun handle(client: Socket) {
        var upstream: Socket? = null
        var committed = false
        try {
            client.soTimeout = SocksConnector.TIMEOUT
            client.tcpNoDelay = true
            val input = client.getInputStream()
            val header = readHeader(input)
            val lines = header.split("\r\n")
            val first = lines.first().split(' ')
            require(first.size == 3 && first[2] in listOf("HTTP/1.0", "HTTP/1.1"))
            val method = first[0]
            require(method.matches(Regex("[A-Z]+")))
            val connect = method == "CONNECT"
            val uri = URI(if (connect) "https://${first[1]}/" else first[1])
            val host = uri.host ?: throw IOException("请求缺少目标主机")
            val targetPort = if (uri.port != -1) uri.port else if (uri.scheme in listOf("https", "wss")) 443 else 80
            require(uri.rawUserInfo == null && profile.allows(host, targetPort))
            require(if (connect) profile.target.scheme == "https" else uri.scheme in listOf("http", "ws") && profile.target.scheme == "http")
            upstream = Socket()
            sockets.add(upstream)
            if (closed) throw IOException("隧道已停止")
            SocksConnector.connect(upstream, profile, TunnelProfile.normalizeHost(host), targetPort)
            connections.incrementAndGet()
            if (connect) {
                client.getOutputStream().write("HTTP/1.1 200 Connection Established\r\n\r\n".toByteArray(Charsets.US_ASCII))
            } else {
                val requestPath = (uri.rawPath.takeUnless { it.isNullOrEmpty() } ?: "/") + (uri.rawQuery?.let { "?$it" } ?: "")
                val upgrade = lines.any { it.startsWith("Upgrade:", true) }
                val headers = lines.drop(1).filter { it.isNotEmpty() &&
                    !it.startsWith("Proxy-", true) && !it.startsWith("Host:", true) && !it.startsWith("Connection:", true) }
                val authority = (if (host.contains(':') && !host.startsWith('[')) "[$host]" else host) + ":$targetPort"
                val rewritten = "$method $requestPath HTTP/1.1\r\nHost: $authority\r\n" +
                    headers.joinToString("\r\n", postfix = if (headers.isEmpty()) "" else "\r\n") +
                    "Connection: ${if (upgrade) "Upgrade" else "close"}\r\n\r\n"
                upstream.getOutputStream().write(rewritten.toByteArray(Charsets.ISO_8859_1))
            }
            committed = true
            client.soTimeout = 0
            val remote = upstream
            pool.execute {
                try { pump(input, remote, bytesUp); runCatching { remote.shutdownOutput() } }
                catch (_: IOException) { runCatching { client.close() }; runCatching { remote.close() } }
            }
            pump(remote.getInputStream(), client, bytesDown)
        } catch (_: Exception) {
            if (!committed && !closed) runCatching {
                val body = "Tunnel unavailable. Check your selected SOCKS5 and web address."
                client.getOutputStream().write(("HTTP/1.1 502 Bad Gateway\r\nContent-Type: text/plain\r\nContent-Length: ${body.length}\r\nConnection: close\r\n\r\n$body").toByteArray(Charsets.US_ASCII))
            }
        } finally {
            sockets.remove(client); runCatching { client.close() }
            upstream?.let { sockets.remove(it); runCatching { it.close() } }
        }
    }

    private fun readHeader(input: InputStream): String {
        val bytes = ByteArrayOutputStream()
        var suffix = 0
        while (bytes.size() < 64 * 1024) {
            val next = input.read()
            if (next == -1) throw IOException("代理请求提前结束")
            bytes.write(next)
            suffix = (suffix shl 8) or next
            if (suffix == 0x0d0a0d0a) return bytes.toString("ISO-8859-1")
        }
        throw IOException("代理请求头过长")
    }

    private fun pump(input: InputStream, target: Socket, count: AtomicLong) {
        val output = target.getOutputStream()
        val buffer = ByteArray(32768)
        while (!closed) {
            val size = input.read(buffer)
            if (size < 0) return
            output.write(buffer, 0, size); output.flush(); count.addAndGet(size.toLong())
        }
    }

    override fun close() {
        closed = true
        runCatching { server.close() }
        sockets.forEach { runCatching { it.close() } }
        sockets.clear()
        pool.shutdownNow()
    }
}
