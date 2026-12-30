package com.codexbridge.websocks.web

import android.content.ContentResolver
import android.graphics.BitmapFactory
import android.net.Uri
import com.codexbridge.websocks.core.PairingImage
import com.codexbridge.websocks.core.PairingInvitation

/** Read a temporary system grant, downsampling before allocating a bitmap. */
internal fun readPairingImage(resolver: ContentResolver, uri: Uri): PairingInvitation {
    require(uri.scheme == ContentResolver.SCHEME_CONTENT) { "请选择手机相册中的二维码图片" }
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
    val options = BitmapFactory.Options().apply {
        inSampleSize = PairingImage.sampleSize(bounds.outWidth, bounds.outHeight)
        inScaled = false
    }
    val image = resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, options) }
        ?: throw IllegalArgumentException("无法读取图片，请重新选择")
    val width = image.width
    val height = image.height
    val pixels = try {
        require(width.toLong() * height <= PairingImage.MAX_PIXELS) { "图片过大，请裁剪二维码后重试" }
        IntArray(width * height).also { image.getPixels(it, 0, width, 0, 0, width, height) }
    } finally { image.recycle() }
    // A transparent background on an exported QR is equivalent to white paper.
    for (i in pixels.indices) if (pixels[i] ushr 24 < 128) pixels[i] = -1
    return PairingImage.decode(width, height, pixels)
}
