package com.codexbridge.websocks.services

import android.app.*
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.net.Uri
import android.os.*
import android.text.SpannableString
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.webkit.CookieManager
import androidx.core.app.NotificationCompat
import com.codexbridge.websocks.R
import com.codexbridge.websocks.infra.LoopbackForwarder
import com.codexbridge.websocks.infra.ProfileVault
import com.codexbridge.websocks.web.MainActivity
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.util.concurrent.Executors

/** Independent of WebView timers; all requests use the selected computer's tunnel. */
class TaskMonitorService : Service() {
    companion object {
        const val PREFS = "task-notifications-v246"
        const val PROFILE = "taskProfile"
        const val THREAD = "taskThread"
        const val STOP = "com.codexbridge.websocks.STOP_TASK_MONITOR"
        private const val CHANNEL = "computer-tasks-v246"
        private const val GROUP = "computer-tasks-v246"
        private const val SUMMARY = 2460
        fun enabled(context: Context) = context.getSharedPreferences(PREFS, MODE_PRIVATE).getBoolean("enabled", true)
        fun start(context: Context, profileId: String) {
            context.startForegroundService(Intent(context, TaskMonitorService::class.java).putExtra(PROFILE, profileId))
        }
    }
    private val handler = Handler(Looper.getMainLooper())
    private val worker = Executors.newSingleThreadExecutor()
    private val notifications by lazy { getSystemService(NotificationManager::class.java) }
    private var profileId: String? = null
    private var generation = 0
    private var destroyed = false
    private var children = setOf<String>()
    @Volatile private var connection: HttpURLConnection? = null
    private data class Task(val thread: String, val turn: String, val title: String, val status: String)
    private val tick = Runnable { poll() }

    override fun onCreate() {
        super.onCreate()
        notifications.createNotificationChannel(NotificationChannel(CHANNEL, "电脑任务状态", NotificationManager.IMPORTANCE_LOW).apply {
            description = "后台查看当前电脑任务；完成显示绿色圆点"
            setShowBadge(false)
            lockscreenVisibility = Notification.VISIBILITY_PRIVATE
        })
        val notification = summary("正在连接电脑任务状态…", emptyList())
        if (Build.VERSION.SDK_INT >= 29) startForeground(SUMMARY, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE)
        else startForeground(SUMMARY, notification)
    }
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val prefs = getSharedPreferences(PREFS, MODE_PRIVATE)
        if (intent?.action == STOP) prefs.edit().putBoolean("enabled", false).apply()
        if (!enabled(this)) { stopSelf(); return START_NOT_STICKY }
        val next = intent?.getStringExtra(PROFILE) ?: prefs.getString(PROFILE, null)
        if (next.isNullOrBlank()) { stopSelf(); return START_NOT_STICKY }
        if (profileId == next) return START_STICKY
        generation++; connection?.disconnect(); handler.removeCallbacks(tick)
        children.forEach { notifications.cancel(it, 2461) }; children = emptySet()
        profileId = next; prefs.edit().putString(PROFILE, next).apply()
        poll()
        return START_STICKY
    }
    override fun onBind(intent: Intent?) = null
    private fun poll() {
        if (destroyed) return
        val epoch = generation
        val id = profileId ?: return
        val profile = runCatching { ProfileVault(this).read().first.find { it.id == id } }.getOrNull()
        if (profile == null) { stopSelf(); return }
        val cookie = CookieManager.getInstance().getCookie(profile.webUrl)
        worker.execute {
            val result = runCatching {
                check(!cookie.isNullOrBlank()) { "登录已失效，请打开应用连接电脑" }
                LoopbackForwarder(profile).use { proxy ->
                    val request = TunnelHttp.open(proxy, profile.target.resolve("/api/workbench/tasks").toString(), cookie)
                    connection = request
                    request.connectTimeout = 8000; request.readTimeout = 12000
                    try {
                        val code = request.responseCode
                        check(code == 200) { when (code) {
                            401, 403 -> "登录已失效，请打开应用连接电脑"
                            404 -> "电脑端需要更新任务通知接口"
                            else -> "电脑任务状态暂不可用（HTTP $code）"
                        } }
                        val bytes = ByteArrayOutputStream()
                        request.inputStream.use { input ->
                            val buffer = ByteArray(4096)
                            while (true) {
                                val n = input.read(buffer); if (n < 0) break
                                check(bytes.size() + n <= 262144) { "任务摘要过大" }
                                bytes.write(buffer, 0, n)
                            }
                        }
                        val body = JSONObject(bytes.toString("UTF-8"))
                        val rows = body.getJSONArray("tasks")
                        check(rows.length() <= 100) { "任务摘要过大" }
                        (0 until rows.length()).map { index ->
                            val row = rows.getJSONObject(index)
                            val thread = row.getString("threadId")
                            check(thread.matches(Regex("[a-fA-F0-9-]{36}"))) { "任务标识无效" }
                            val status = row.getString("status")
                            check(status in setOf("running", "completed", "failed", "interrupted", "unknown")) { "任务状态未知" }
                            Task(thread, row.getString("turnId").take(128), row.getString("title").replace('\n', ' ').take(120), status)
                        }
                    } finally { request.disconnect(); connection = null }
                }
            }
            handler.post {
                if (destroyed || epoch != generation) return@post
                result.fold(onSuccess = { render(it) }, onFailure = {
                    // Disconnection is never interpreted as task completion.
                    children.forEach { tag -> notifications.cancel(tag, 2461) }; children = emptySet()
                    val message = if (it is IllegalStateException) it.message ?: "状态未知" else "连接中断，任务状态未知；正在重试"
                    notifications.notify(SUMMARY, summary(message, emptyList()))
                })
                handler.postDelayed(tick, if (result.isSuccess) 15000 else 30000)
            }
        }
    }
    private fun openTask(thread: String? = null): PendingIntent {
        val intent = Intent(this, MainActivity::class.java)
            .setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .setData(Uri.parse("codex2m-task://open/${Uri.encode(profileId.orEmpty())}/${thread ?: "recent"}"))
            .putExtra(PROFILE, profileId).putExtra(THREAD, thread)
        return PendingIntent.getActivity(this, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }
    private fun base() = NotificationCompat.Builder(this, CHANNEL)
        .setSmallIcon(R.drawable.ic_task_v246).setOnlyAlertOnce(true).setSilent(true)
        .setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setShowWhen(false)
        .setPublicVersion(NotificationCompat.Builder(this, CHANNEL).setSmallIcon(R.drawable.ic_task_v246)
            .setContentTitle("Codex2M 任务状态").setContentText("解锁查看任务详情").build())
    private fun line(task: Task): CharSequence {
        val state = when (task.status) {
            "completed" -> "● 已完成"
            "running" -> "◉ 运行中"
            "failed" -> "! 失败"
            "interrupted" -> "■ 已中断"
            else -> "○ 待确认"
        }
        val text = SpannableString("$state · ${task.title}")
        if (task.status == "completed") text.setSpan(ForegroundColorSpan(Color.rgb(22, 163, 74)), 0, 1, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        return text
    }
    private fun summary(text: String, tasks: List<Task>): Notification {
        val style = NotificationCompat.InboxStyle().setBigContentTitle("Codex2M · $text")
        tasks.take(8).forEach { style.addLine(line(it)) }
        if (tasks.size > 8) style.setSummaryText("另有 ${tasks.size - 8} 个任务，点开应用查看")
        val stop = PendingIntent.getService(this, 1, Intent(this, TaskMonitorService::class.java).setAction(STOP), PendingIntent.FLAG_IMMUTABLE)
        return base().setContentTitle("Codex2M · 任务通知").setContentText(text).setStyle(style)
            .setOngoing(true).setGroup(GROUP).setGroupSummary(true).setContentIntent(openTask())
            .addAction(0, "关闭任务通知", stop).build()
    }
    private fun render(tasks: List<Task>) {
        val running = tasks.count { it.status == "running" }
        val completed = tasks.count { it.status == "completed" }
        val shown = tasks.filter { it.status == "running" } + tasks.filter { it.status != "running" }.take(5)
        notifications.notify(SUMMARY, summary("运行中 $running · 今日内已完成 $completed", shown))
        val tags = mutableSetOf<String>()
        shown.take(12).forEach { task ->
            val tag = "${profileId}:${task.thread}:${task.turn}"
            tags.add(tag)
            notifications.notify(tag, 2461, base().setContentTitle(line(task))
                .setContentText(if (task.status == "unknown") "长时间未收到进展，点击核对" else "点击打开对应聊天")
                .setStyle(NotificationCompat.BigTextStyle().bigText(line(task)))
                .setContentIntent(openTask(task.thread)).setGroup(GROUP)
                .setOngoing(task.status == "running").setAutoCancel(task.status != "running").build())
        }
        (children - tags).forEach { notifications.cancel(it, 2461) }
        children = tags
    }
    override fun onDestroy() {
        destroyed = true; generation++; handler.removeCallbacksAndMessages(null)
        connection?.disconnect(); worker.shutdownNow()
        children.forEach { notifications.cancel(it, 2461) }
        stopForeground(STOP_FOREGROUND_REMOVE)
        super.onDestroy()
    }
}
