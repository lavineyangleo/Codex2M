package com.codexbridge.websocks.infra

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import com.codexbridge.websocks.core.TunnelProfile
import org.json.JSONArray
import org.json.JSONObject
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

class ProfileVault(context: Context) {
    private val prefs = context.getSharedPreferences("tunnel-vault-v1", Context.MODE_PRIVATE)
    private val alias = "codex2m-socks-profiles-v1"

    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(alias, null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
        }.generateKey()
    }

    fun read(): Pair<MutableList<TunnelProfile>, String?> {
        val encoded = prefs.getString("encrypted", null) ?: return mutableListOf<TunnelProfile>() to null
        val bytes = Base64.decode(encoded, Base64.NO_WRAP)
        require(bytes.size > 28) { "保存的配置损坏" }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, bytes.copyOfRange(0, 12)))
        val json = JSONObject(String(cipher.doFinal(bytes.copyOfRange(12, bytes.size)), Charsets.UTF_8))
        val list = json.getJSONArray("profiles")
        val profiles = mutableListOf<TunnelProfile>()
        for (i in 0 until list.length()) {
            val item = list.getJSONObject(i)
            profiles.add(TunnelProfile(item.getString("id"), item.getString("name"), item.getString("webUrl"),
                item.getBoolean("direct"), item.getString("proxyHost"), item.getInt("proxyPort"),
                item.getString("username"), item.getString("password")).validate())
        }
        return profiles to json.optString("selected").takeIf { it.isNotBlank() }
    }

    fun write(profiles: List<TunnelProfile>, selected: String?) {
        val array = JSONArray()
        profiles.forEach { p ->
            array.put(JSONObject().put("id", p.id).put("name", p.name).put("webUrl", p.webUrl)
                .put("direct", p.direct).put("proxyHost", p.proxyHost).put("proxyPort", p.proxyPort)
                .put("username", p.username).put("password", p.password))
        }
        val bytes = JSONObject().put("profiles", array).put("selected", selected ?: "").toString().toByteArray(Charsets.UTF_8)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, key()) }
        val encoded = Base64.encodeToString(cipher.iv + cipher.doFinal(bytes), Base64.NO_WRAP)
        check(prefs.edit().putString("encrypted", encoded).commit()) { "无法保存连接配置" }
    }

    fun reset() { check(prefs.edit().clear().commit()) }
}
