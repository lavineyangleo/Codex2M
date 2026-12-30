package com.codexbridge.websocks.core

import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.RGBLuminanceSource
import com.google.zxing.ReaderException
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.multi.qrcode.QRCodeMultiReader
import com.google.zxing.qrcode.QRCodeReader

/** Also used by the desktop probe. Only accept an unambiguous Codex2M invitation. */
object PairingImage {
    const val MAX_PIXELS = 3_200_000

    fun sampleSize(width: Int, height: Int): Int {
        require(width in 1..65536 && height in 1..65536) { "图片无法读取，请重新选择" }
        var sample = 1
        while (maxOf(width, height) > 4096 * sample ||
            ((width + sample - 1) / sample).toLong() * ((height + sample - 1) / sample) > MAX_PIXELS) {
            sample *= 2
        }
        return sample
    }

    fun decode(width: Int, height: Int, pixels: IntArray): PairingInvitation {
        require(width.toLong() * height == pixels.size.toLong() && pixels.size <= MAX_PIXELS)
        val source = RGBLuminanceSource(width, height, pixels)
        val hints = mapOf(DecodeHintType.TRY_HARDER to true)
        var sawCode = false
        for (luma in listOf(source, source.invert())) {
            val image = BinaryBitmap(HybridBinarizer(luma))
            val codes = try {
                QRCodeMultiReader().decodeMultiple(image, hints).map { it.text }.distinct()
            } catch (_: ReaderException) { emptyList() }
            val candidates = codes.ifEmpty {
                try { listOf(QRCodeReader().decode(image, hints).text) }
                catch (_: ReaderException) { emptyList() }
            }
            if (candidates.isEmpty()) continue
            sawCode = true
            val invitations = candidates.mapNotNull { runCatching { PairingLinks.scan(it) }.getOrNull() }
            require(invitations.size <= 1) { "图中有多个配对码，请裁剪到只保留一个" }
            invitations.singleOrNull()?.let { return it }
        }
        throw IllegalArgumentException(if (sawCode) "请选用电脑“连接手机”页的聊天配对二维码"
            else "没有识别到二维码，请选择清晰的原图或裁剪后重试")
    }
}
