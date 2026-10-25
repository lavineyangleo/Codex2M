package com.codexbridge.websocks.probe

import com.codexbridge.websocks.core.TunnelProfile
import com.codexbridge.websocks.core.UpdateRelease
import com.codexbridge.websocks.infra.LoopbackForwarder
import com.codexbridge.websocks.infra.UpdateTransport
import java.io.File
import java.io.RandomAccessFile
import java.net.ServerSocket
import java.util.Properties

object UpdateProbe {
    @JvmStatic fun main(args: Array<String>) {
        val config = Properties().apply { File(requireNotNull(System.getenv("CODEX2M_UPDATE_PROBE"))).reader(Charsets.UTF_8).use { load(it) } }
        val profile = TunnelProfile(name = "real-update", webUrl = config.getProperty("origin") + "/sessions", direct = false,
            proxyHost = config.getProperty("proxyHost"), proxyPort = config.getProperty("proxyPort").toInt(),
            username = config.getProperty("username"), password = config.getProperty("password"))
        val release = UpdateRelease(1, config.getProperty("packageName"), config.getProperty("versionCode").toLong(),
            config.getProperty("version"), config.getProperty("sha256"), config.getProperty("size").toLong()).validate()
        val cookie = File(config.getProperty("cookieFile")).readText().substringBefore(';')
        val destination = File(config.getProperty("downloadFile"))
        LoopbackForwarder(profile).use { proxy ->
            check(UpdateTransport.manifest(proxy, cookie) == File(config.getProperty("manifestFile")).readText())
            UpdateTransport.download(proxy, cookie, release, destination)
        }
        release.verify(destination)
        check(release.isNewerThan(config.getProperty("baselineCode").toLong()))
        check(!release.isNewerThan(release.versionCode) && !release.isNewerThan(release.versionCode + 1))
        // Damage a copy of the actual downloaded APK, keeping its size unchanged; never publish this copy.
        val damaged = File(destination.parentFile, "damaged-local-check.apk")
        try {
            destination.copyTo(damaged, overwrite = true)
            RandomAccessFile(damaged, "rw").use { file -> val first = file.read(); file.seek(0); file.write(first xor 1) }
            check(runCatching { release.verify(damaged) }.isFailure)
        } finally { damaged.delete() }
        val closedPort = ServerSocket(0).use { it.localPort }
        val disconnected = TunnelProfile(name = "unavailable", webUrl = profile.webUrl, direct = false,
            proxyHost = "127.0.0.1", proxyPort = closedPort)
        val failedFile = File(destination.parentFile, "failed-update.part")
        LoopbackForwarder(disconnected).use { proxy ->
            check(runCatching { UpdateTransport.download(proxy, cookie, release, failedFile) }.isFailure)
        }
        check(!failedFile.exists())
        println("realManifest=true realSocksDownload=true sha256Verified=true upgradeDetected=true sameOrOlderRejected=true corruptionRejected=true failedProxyRejected=true")
    }
}
