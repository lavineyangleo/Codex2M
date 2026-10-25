package com.codexbridge.websocks.web

import android.content.Intent
import android.webkit.WebChromeClient

/** Let Android grant access only to the documents the user explicitly selects. */
object SystemAttachments {
    fun picker(params: WebChromeClient.FileChooserParams): Intent {
        val types = params.acceptTypes.filter { it.contains('/') && !it.contains(',') }.distinct()
        return Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = types.singleOrNull() ?: "*/*"
            if (types.size > 1) putExtra(Intent.EXTRA_MIME_TYPES, types.toTypedArray())
            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.mode == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
    }
}
