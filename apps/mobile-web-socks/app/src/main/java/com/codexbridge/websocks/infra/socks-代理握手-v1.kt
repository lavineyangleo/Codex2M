package com.codexbridge.websocks.infra

import com.codexbridge.websocks.core.TunnelProfile
import java.io.DataInputStream
import java.io.IOException
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket

object SocksConnector {
    const val TIMEOUT = 12_000

    // The socket is registered by its owner before connect(), so cancellation closes in-flight handshakes too.
    fun connect(socket: Socket, profile: TunnelProfile, host: String, port: Int) {
        socket.tcpNoDelay = true
        socket.soTimeout = TIMEOUT
        try {
            if (profile.direct) {
                socket.connect(InetSocketAddress(host, port), TIMEOUT)
            } else {
                socket.connect(InetSocketAddress(TunnelProfile.normalizeHost(profile.proxyHost), profile.proxyPort), TIMEOUT)
                val input = DataInputStream(socket.getInputStream())
                val output = socket.getOutputStream()
                val authenticated = profile.username.isNotEmpty()
                // Never downgrade a credentialed connection to anonymous authentication.
                output.write(byteArrayOf(5, 1, if (authenticated) 2 else 0)); output.flush()
                checkIo(input.readUnsignedByte() == 5, "代理未返回 SOCKS5 协议")
                checkIo(input.readUnsignedByte() == if (authenticated) 2 else 0, "代理不接受所选认证方式，请检查账号密码")
                if (authenticated) {
                    val username = profile.username.toByteArray(Charsets.UTF_8)
                    val password = profile.password.toByteArray(Charsets.UTF_8)
                    output.write(byteArrayOf(1, username.size.toByte())); output.write(username)
                    output.write(password.size); output.write(password); output.flush()
                    checkIo(input.readUnsignedByte() == 1 && input.readUnsignedByte() == 0, "SOCKS5 用户名或密码错误")
                }
                val normalized = TunnelProfile.normalizeHost(host)
                val address: ByteArray
                val type: Int
                if (normalized.contains(':')) {
                    address = InetAddress.getByName(normalized).address; type = if (address.size == 16) 4 else 1
                } else if (normalized.matches(Regex("[0-9]+\\.[0-9]+\\.[0-9]+\\.[0-9]+"))) {
                    val octets = normalized.split('.').map { it.toInt() }
                    checkIo(octets.all { it in 0..255 }, "IPv4 地址格式不正确")
                    address = octets.map { it.toByte() }.toByteArray(); type = 1
                } else {
                    // Send the domain to SOCKS5, never resolve the destination through phone DNS.
                    val domain = normalized.toByteArray(Charsets.US_ASCII)
                    address = byteArrayOf(domain.size.toByte()) + domain; type = 3
                }
                output.write(byteArrayOf(5, 1, 0, type.toByte())); output.write(address)
                output.write(byteArrayOf((port ushr 8).toByte(), port.toByte())); output.flush()
                checkIo(input.readUnsignedByte() == 5, "无效 SOCKS5 响应")
                val reply = input.readUnsignedByte()
                checkIo(reply == 0, "代理无法访问网页目标（SOCKS5 状态 $reply）")
                checkIo(input.readUnsignedByte() == 0, "无效 SOCKS5 保留字段")
                val length = when (input.readUnsignedByte()) { 1 -> 4; 3 -> input.readUnsignedByte(); 4 -> 16; else -> throw IOException("无效 SOCKS5 地址类型") }
                input.readFully(ByteArray(length + 2))
            }
            socket.soTimeout = 0 // SSE and WebSocket connections must survive idle model turns.
        } catch (error: Exception) {
            socket.close()
            throw error
        }
    }

    private fun checkIo(ok: Boolean, message: String) { if (!ok) throw IOException(message) }
}
