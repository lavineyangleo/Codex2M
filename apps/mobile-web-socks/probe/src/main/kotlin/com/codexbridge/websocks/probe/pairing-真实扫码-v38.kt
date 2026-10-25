package com.codexbridge.websocks.probe

import com.codexbridge.websocks.core.PairingLinks
import com.codexbridge.websocks.core.PairingCredential
import com.codexbridge.websocks.core.TunnelProfile
import com.codexbridge.websocks.infra.LoopbackForwarder
import com.codexbridge.websocks.infra.PairingTransport
import com.google.zxing.BinaryBitmap
import com.google.zxing.MultiFormatReader
import com.google.zxing.RGBLuminanceSource
import com.google.zxing.common.HybridBinarizer
import java.io.File
import java.util.Properties
import javax.imageio.ImageIO

object PairingProbe {
    @JvmStatic fun main(args: Array<String>) {
        val config = Properties().apply { File(requireNotNull(System.getenv("CODEX2M_PAIRING_PROBE"))).reader(Charsets.UTF_8).use { load(it) } }
        val scanned = config.getProperty("qrFile")?.let { file ->
            val image = ImageIO.read(File(file))
            val pixels = image.getRGB(0, 0, image.width, image.height, null, 0, image.width)
            MultiFormatReader().decode(BinaryBitmap(HybridBinarizer(RGBLuminanceSource(image.width, image.height, pixels)))).text
        }
        val invitation = scanned?.let { PairingLinks.scan(it) }
        if (invitation != null) {
            check(invitation.origin == config.getProperty("expectedOrigin"))
            // These rejection cases mutate a real generated invitation, never fabricate successful responses.
            for (invalid in listOf(scanned!!.replace("/pair#", "/other#"), "$scanned&token=duplicate", scanned.replace("#token=", "?token="))) {
                check(runCatching { PairingLinks.scan(invalid) }.isFailure)
            }
        }
        val target = config.getProperty("targetOrigin", invitation?.origin)
        val base = TunnelProfile(name = "live-pairing", webUrl = "$target/sessions",
            direct = config.getProperty("direct", "true").toBoolean(), proxyHost = config.getProperty("proxyHost", "127.0.0.1"),
            proxyPort = config.getProperty("proxyPort", "1080").toInt(), username = config.getProperty("username", ""), password = config.getProperty("password", ""))
        val profile = if (invitation != null && target == invitation.origin) PairingLinks.profile(invitation, base) else PairingLinks.profile(target, base)
        val credential = invitation?.credential ?: PairingCredential.code(config.getProperty("code"))
        LoopbackForwarder(profile).use { proxy ->
            val response = PairingTransport.redeem(proxy, credential)
            File(config.getProperty("bodyFile")).writeText(response.body)
            File(config.getProperty("cookieFile")).writeText(response.cookies.joinToString("\n"))
            File(config.getProperty("statusFile")).writeText(response.status.toString())
            println("qrDecoded=${invitation != null} importedSocks=${invitation?.proxy != null} httpStatus=${response.status} sessionCookieCount=${response.cookies.size}")
        }
    }
}
