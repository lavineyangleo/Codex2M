package com.codexbridge.websocks.web

import android.content.Intent
import android.app.Activity
import android.app.AlertDialog
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.provider.OpenableColumns
import org.json.JSONArray
import org.json.JSONObject
import android.webkit.WebChromeClient

/** Let Android grant access only to the documents the user explicitly selects. */
object SystemAttachments {
    fun parseSelection(resultCode: Int, data: Intent?): Array<Uri>? {
        if (resultCode != Activity.RESULT_OK || data == null) return null
        val selected = linkedSetOf<Uri>()
        data.clipData?.let { clip ->
            for (index in 0 until clip.itemCount) clip.getItemAt(index).uri?.let { selected.add(it) }
        }
        data.data?.let { selected.add(it) }
        return selected.takeIf { it.isNotEmpty() }?.toTypedArray()
    }
    fun choose(activity: Activity, params: WebChromeClient.FileChooserParams, selected: (Array<Uri>?) -> Unit) {
        val types=params.acceptTypes.flatMap { it.split(',') }.map { it.trim() }.filter { it.isNotEmpty() }
        val images=types.isNotEmpty() && types.all { it.startsWith("image/") }
        if(images) {
            val intent=if(Build.VERSION.SDK_INT>=33) Intent(MediaStore.ACTION_PICK_IMAGES).apply {
                type="image/*"
                if(params.mode==WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX,minOf(10,MediaStore.getPickImagesMaxLimit()))
            } else picker(params)
            try { activity.startActivityForResult(intent,101) }
            catch (_: android.content.ActivityNotFoundException) { activity.startActivityForResult(picker(params),101) }
            return
        }
        val preferences=activity.getSharedPreferences("recent-documents-v208",0)
        val saved=runCatching { JSONArray(preferences.getString("items","[]")) }.getOrDefault(JSONArray())
        val grants=activity.contentResolver.persistedUriPermissions.map { it.uri.toString() }.toSet()
        val recent=(0 until saved.length()).map { saved.getJSONObject(it) }.filter { it.getString("uri") in grants }.sortedByDescending { it.optLong("used") }.take(15)
        if(recent.isEmpty()) { activity.startActivityForResult(picker(params),101);return }
        AlertDialog.Builder(activity).setTitle("最近使用的文档")
            .setItems((listOf("浏览全部文档…")+recent.map { it.optString("name","文档") }).toTypedArray()) { _, index ->
                if(index==0) activity.startActivityForResult(picker(params),101)
                else {
                    val uri=Uri.parse(recent[index-1].getString("uri"))
                    val readable=runCatching { activity.contentResolver.openAssetFileDescriptor(uri,"r")?.use { true } ?: false }.getOrDefault(false)
                    if(readable) { remember(activity,arrayOf(uri));selected(arrayOf(uri)) }
                    else { android.widget.Toast.makeText(activity,"文件已移动或不可访问，请重新选择",android.widget.Toast.LENGTH_LONG).show(); activity.startActivityForResult(picker(params),101) }
                }
            }.setOnCancelListener { selected(null) }.show()
    }
    fun remember(activity:Activity, uris:Array<Uri>) {
        val prefs=activity.getSharedPreferences("recent-documents-v208",0)
        val old=runCatching { JSONArray(prefs.getString("items","[]")) }.getOrDefault(JSONArray())
        val records=(0 until old.length()).map { old.getJSONObject(it) }.associateBy { it.getString("uri") }.toMutableMap()
        for(uri in uris) {
            if(runCatching { activity.contentResolver.getType(uri)?.startsWith("image/") }.getOrNull()==true) continue
            val granted=runCatching { activity.contentResolver.takePersistableUriPermission(uri,Intent.FLAG_GRANT_READ_URI_PERMISSION); true }.getOrDefault(false)
            if(!granted) continue
            var name="文档"
            runCatching { activity.contentResolver.query(uri,arrayOf(OpenableColumns.DISPLAY_NAME),null,null,null)?.use { if(it.moveToFirst()) name=it.getString(0) } }
            records[uri.toString()]=JSONObject().put("uri",uri.toString()).put("name",name).put("used",System.currentTimeMillis())
        }
        val keep=records.values.sortedByDescending { it.optLong("used") }.take(15)
        for(record in records.values.filter { it !in keep }) runCatching { activity.contentResolver.releasePersistableUriPermission(Uri.parse(record.getString("uri")),Intent.FLAG_GRANT_READ_URI_PERMISSION) }
        prefs.edit().putString("items",JSONArray(keep).toString()).apply()
    }
    fun picker(params: WebChromeClient.FileChooserParams): Intent {
        val types = params.acceptTypes.flatMap { it.split(',') }.map { it.trim() }.filter { it.contains('/') }.distinct()
        return Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = types.singleOrNull() ?: "*/*"
            if (types.size > 1) putExtra(Intent.EXTRA_MIME_TYPES, types.toTypedArray())
            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.mode == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
        }
    }
}
