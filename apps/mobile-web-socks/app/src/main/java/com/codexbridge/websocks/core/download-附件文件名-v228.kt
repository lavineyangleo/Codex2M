package com.codexbridge.websocks.core

import java.net.URI
import java.net.URLDecoder
import java.util.Locale

/** Preserve the server's original filename on Android versions without RFC 5987 support. */
object AttachmentDownloadName {
    fun mime(value: String?): String = value?.substringBefore(';')?.trim()?.lowercase(Locale.ROOT)
        ?.takeIf { Regex("[a-z0-9!#$&^_.+-]+/[a-z0-9!#$&^_.+-]+").matches(it) }
        ?: "application/octet-stream"

    fun resolve(url: String, disposition: String?, contentType: String?): String {
        val header = disposition.orEmpty()
        val extended = Regex("(?:^|;)\\s*filename\\*\\s*=\\s*([^;]+)", RegexOption.IGNORE_CASE)
            .find(header)?.groupValues?.get(1)?.trim()?.trim('"')
        val decoded = extended?.let {
            val parts = it.split('\'', limit = 3)
            if (parts.size == 3 && parts[0].equals("UTF-8", true)) decode(parts[2]) else null
        }
        val plain = Regex("(?:^|;)\\s*filename\\s*=\\s*(?:\"((?:[^\"\\\\]|\\\\.)*)\"|([^;]*))", RegexOption.IGNORE_CASE)
            .find(header)?.let { match ->
                match.groupValues[1].ifEmpty { match.groupValues[2].trim() }
                    .replace(Regex("\\\\(.)"), "$1")
            }
        val fromUrl = runCatching { URI(url).rawPath }.getOrNull()?.let {
            if (it.startsWith("/api/local-artifacts/")) null else decode(it.substringAfterLast('/'))
        }
        var name = (decoded?.takeIf { it.isNotBlank() } ?: plain?.takeIf { it.isNotBlank() } ?: fromUrl ?: "附件")
            .replace(Regex("[\\x00-\\x1f\\x7f\\\\/:*?\"<>|]"), "_").trim().trimEnd('.')
        if (name.isBlank() || name == "." || name == "..") name = "附件"
        // A valid original extension wins, including uncommon user file formats.
        if (!Regex("\\.[A-Za-z0-9]{1,16}$").containsMatchIn(name)) {
            val extension = extensions[mime(contentType)]
            if (extension != null) name += ".$extension"
        }
        return name
    }

    private fun decode(value: String): String? = runCatching {
        URLDecoder.decode(value.replace("+", "%2B"), "UTF-8")
    }.getOrNull()

    private val extensions = mapOf(
        "image/png" to "png", "image/jpeg" to "jpg", "image/gif" to "gif", "image/webp" to "webp",
        "image/svg+xml" to "svg", "image/avif" to "avif", "image/heic" to "heic", "image/heif" to "heif",
        "image/bmp" to "bmp", "image/tiff" to "tiff", "application/pdf" to "pdf",
        "application/vnd.ms-powerpoint" to "ppt",
        "application/vnd.openxmlformats-officedocument.presentationml.presentation" to "pptx",
        "application/msword" to "doc",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document" to "docx",
        "application/vnd.ms-excel" to "xls",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" to "xlsx",
        "application/zip" to "zip", "text/plain" to "txt", "text/markdown" to "md", "text/html" to "html",
        "text/csv" to "csv", "application/json" to "json", "video/mp4" to "mp4", "audio/mpeg" to "mp3"
    )
}
