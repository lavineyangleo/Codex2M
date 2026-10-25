package com.codexbridge.websocks.services

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.webkit.CookieManager
import android.widget.Toast
import androidx.core.content.FileProvider
import com.codexbridge.websocks.BuildConfig
import com.codexbridge.websocks.core.PairingLinks
import com.codexbridge.websocks.core.TunnelProfile
import com.codexbridge.websocks.core.UpdateRelease
import com.codexbridge.websocks.infra.LoopbackForwarder
import com.codexbridge.websocks.infra.UpdateTransport
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger

/** Foreground updates share the selected tunnel. Android retains the final installation consent. */
class AppUpdater(private val activity: Activity) {
    private val worker = Executors.newSingleThreadExecutor()
    private val generation = AtomicInteger()
    private val preferences = activity.getSharedPreferences("update-checks-v1", Activity.MODE_PRIVATE)
    private val directory = File(activity.cacheDir, "apk-updates").apply { mkdirs() }
    private val record = File(directory, "ready.json")
    @Volatile private var proxy: LoopbackForwarder? = null
    private var busy = false
    private var foreground = false
    private var ready: Pair<File, UpdateRelease>? = null
    private var shownDigest: String? = null
    private var dialog: AlertDialog? = null

    private fun parse(raw: String): UpdateRelease {
        check(raw.length <= 32768) { "更新清单过大" }
        val json = JSONObject(raw)
        return UpdateRelease(json.getInt("schemaVersion"), json.getString("packageName"), json.getLong("versionCode"),
            json.getString("version"), json.getString("sha256"), json.getLong("size"), json.optString("notes", "")).validate()
    }
    private fun sha(bytes: ByteArray) = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
    @Suppress("DEPRECATION")
    private fun signatures(info: PackageInfo): Set<String> {
        val values = if (Build.VERSION.SDK_INT >= 28) info.signingInfo?.apkContentsSigners else info.signatures
        return values?.map { sha(it.toByteArray()) }?.toSet() ?: emptySet()
    }
    @Suppress("DEPRECATION")
    private fun verify(file: File, release: UpdateRelease) {
        release.verify(file)
        val flags = if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES
        val candidate = activity.packageManager.getPackageArchiveInfo(file.absolutePath, flags) ?: error("无法解析更新安装包")
        val installed = activity.packageManager.getPackageInfo(activity.packageName, flags)
        val code = if (Build.VERSION.SDK_INT >= 28) candidate.longVersionCode else candidate.versionCode.toLong()
        check(candidate.packageName == activity.packageName && candidate.versionName == release.version && code == release.versionCode
            && release.isNewerThan(BuildConfig.VERSION_CODE.toLong())) { "安装包版本或包名不匹配，已停止更新" }
        check(candidate.applicationInfo?.minSdkVersion?.let { it <= Build.VERSION.SDK_INT } == true) { "新版不支持当前 Android 版本" }
        val expected = signatures(installed)
        check(expected.isNotEmpty() && signatures(candidate) == expected) { "安装包签名不匹配，已停止更新" }
    }
    private fun toast(value: String) { Toast.makeText(activity, value, Toast.LENGTH_LONG).show() }

    fun check(profile: TunnelProfile, manual: Boolean = false) {
        if (busy) { if (manual) toast("正在检查或下载更新，请稍候"); return }
        val cookie = CookieManager.getInstance().getCookie(PairingLinks.origin(profile.webUrl))
        if (cookie.isNullOrBlank()) { if (manual) toast("请先连接电脑完成配对，再检查更新"); return }
        val key = sha(PairingLinks.origin(profile.webUrl).toByteArray()) + "." + BuildConfig.VERSION_CODE
        val now = System.currentTimeMillis()
        if (!manual && now < preferences.getLong(key, 0)) return
        preferences.edit().putLong(key, now + 300000).apply()
        val job = generation.get(); busy = true
        if (manual) toast("正在通过当前连接检查更新…")
        worker.execute {
            var active: LoopbackForwarder? = null
            var partial: File? = null
            try {
                if (job != generation.get()) return@execute
                // A previously verified download can be installed without downloading it again.
                if (manual && record.isFile) {
                    val cached = runCatching {
                        val release = parse(record.readText()); val file = File(directory, release.sha256 + ".apk")
                        verify(file, release); file to release
                    }.getOrNull()
                    if (cached != null) { complete(job, cached, manual); return@execute }
                }
                active = LoopbackForwarder(profile)
                if (job != generation.get()) return@execute
                proxy = active
                if (job != generation.get()) return@execute
                val raw = UpdateTransport.manifest(active, cookie)
                val release = parse(raw)
                if (!release.isNewerThan(BuildConfig.VERSION_CODE.toLong())) {
                    preferences.edit().putLong(key, System.currentTimeMillis() + 3600000).apply()
                    activity.runOnUiThread { if (job == generation.get()) {
                        busy = false; ready = null
                        if (manual) toast("当前已是最新版本 ${BuildConfig.VERSION_NAME}")
                    } }
                    return@execute
                }
                if (manual) activity.runOnUiThread { if (job == generation.get()) toast("发现 ${release.version}，正在下载…") }
                val apk = File(directory, release.sha256 + ".apk")
                if (!runCatching { verify(apk, release) }.isSuccess) {
                    partial = File(directory, "download-$job.part")
                    UpdateTransport.download(active, cookie, release, partial)
                    verify(partial, release)
                    check(job == generation.get()) { "连接已切换" }
                    if (apk.exists()) check(apk.delete()) { "无法替换更新缓存" }
                    check(partial.renameTo(apk)) { "无法保存更新文件" }
                }
                check(job == generation.get()) { "连接已切换" }
                record.writeText(raw)
                directory.listFiles()?.filter { it.extension == "apk" && it.name != apk.name }?.forEach { it.delete() }
                preferences.edit().putLong(key, System.currentTimeMillis() + 3600000).apply()
                complete(job, apk to release, manual)
            } catch (error: Exception) {
                activity.runOnUiThread { if (job == generation.get()) {
                    busy = false
                    if (manual && foreground) toast(error.message?.take(160) ?: "更新失败，请检查电脑连接后重试")
                } }
            } finally {
                partial?.delete(); active?.close()
                if (proxy === active) proxy = null
            }
        }
    }

    private fun complete(job: Int, update: Pair<File, UpdateRelease>, manual: Boolean) {
        activity.runOnUiThread { if (!activity.isDestroyed && job == generation.get()) {
            busy = false; ready = update
            if (manual) shownDigest = null
            showReady()
        } }
    }
    private fun showReady() {
        val update = ready ?: return
        if (!foreground || activity.isFinishing || activity.isDestroyed || shownDigest == update.second.sha256 || dialog?.isShowing == true) return
        shownDigest = update.second.sha256
        val release = update.second
        dialog = AlertDialog.Builder(activity).setTitle("新版 ${release.version} 已下载")
            .setMessage("已验证安装包，安装后保留连接配置。${if (release.notes.isBlank()) "" else "\n\n" + release.notes}")
            .setPositiveButton("安装更新") { _, _ -> install(update) }.setNegativeButton("稍后", null).show()
    }
    private fun install(update: Pair<File, UpdateRelease>) {
        val job = generation.get()
        worker.execute {
            try {
                verify(update.first, update.second)
                activity.runOnUiThread { if (foreground && !activity.isDestroyed && job == generation.get()) {
                    try {
                        if (!activity.packageManager.canRequestPackageInstalls()) {
                            shownDigest = null
                            toast("请允许此应用安装更新，返回后点击“安装更新”")
                            activity.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + activity.packageName)))
                        } else {
                            val uri = FileProvider.getUriForFile(activity, activity.packageName + ".updates", update.first)
                            activity.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
                                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
                        }
                    } catch (_: Exception) { toast("无法打开系统安装界面，请检查安装权限") }
                } }
            } catch (_: Exception) {
                activity.runOnUiThread { if (!activity.isDestroyed && job == generation.get()) toast("更新文件验证失败，请重新检查更新") }
            }
        }
    }
    fun onResume() { foreground = true; showReady() }
    fun onPause() { foreground = false }
    fun cancel() {
        generation.incrementAndGet(); proxy?.close(); proxy = null; busy = false
        dialog?.dismiss(); dialog = null; ready = null; shownDigest = null
    }
    fun close() { cancel(); worker.shutdownNow() }
}
