package com.codexbridge.websocks.core

import java.io.File
import java.security.MessageDigest

data class UpdateRelease(val schemaVersion: Int, val packageName: String, val versionCode: Long,
    val version: String, val sha256: String, val size: Long, val notes: String = "") {
    fun validate(): UpdateRelease {
        require(schemaVersion == 1 && packageName == "com.codexbridge.websocks") { "更新清单不属于当前应用" }
        require(versionCode in 1..Int.MAX_VALUE.toLong() && version.matches(Regex("[0-9]+\\.[0-9]+\\.[0-9]+"))) { "更新版本无效" }
        require(sha256.matches(Regex("[a-f0-9]{64}")) && size in 1..150L * 1024 * 1024 && notes.length <= 2000) { "更新文件信息无效" }
        return this
    }
    fun isNewerThan(installedCode: Long) = validate().versionCode > installedCode
    fun verify(file: File) {
        validate()
        check(file.isFile && file.length() == size && digest(file) == sha256) { "更新文件校验失败，请重新下载" }
    }
    companion object {
        fun digest(file: File): String {
            val hash = MessageDigest.getInstance("SHA-256")
            file.inputStream().use { input ->
                val buffer = ByteArray(65536)
                while (true) { val n = input.read(buffer); if (n < 0) break; hash.update(buffer, 0, n) }
            }
            return hash.digest().joinToString("") { "%02x".format(it) }
        }
    }
}
