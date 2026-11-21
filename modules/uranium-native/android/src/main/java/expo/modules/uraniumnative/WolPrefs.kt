package expo.modules.uraniumnative

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

class WolPrefs(context: Context) {
  private val sp: SharedPreferences =
    context.applicationContext.getSharedPreferences("uranium_wol", Context.MODE_PRIVATE)

  var mac: String
    get() = sp.getString("mac", DEFAULT_MAC) ?: DEFAULT_MAC
    set(v) = sp.edit().putString("mac", v).apply()

  /** Comma separated broadcast addresses. */
  var targets: String
    get() = sp.getString("targets", DEFAULT_TARGETS) ?: DEFAULT_TARGETS
    set(v) = sp.edit().putString("targets", v).apply()

  var trigger: String
    get() = sp.getString("trigger", DEFAULT_TRIGGER) ?: DEFAULT_TRIGGER
    set(v) = sp.edit().putString("trigger", v).apply()

  /** Only react to WhatsApp notifications whose title contains this (empty = any chat). */
  var sender: String
    get() = sp.getString("sender", "") ?: ""
    set(v) = sp.edit().putString("sender", v).apply()

  /** Whether the embedded WhatsApp (Baileys) listener should run (and restart after boot). */
  var nodeEnabled: Boolean
    get() = sp.getBoolean("nodeEnabled", false)
    set(v) = sp.edit().putBoolean("nodeEnabled", v).apply()

  /** Shared secret between the app UI and the local Node HTTP server. Generated once. */
  val nodeToken: String
    @Synchronized get() {
      val existing = sp.getString("nodeToken", null)
      if (existing != null) return existing
      val fresh = java.util.UUID.randomUUID().toString().replace("-", "")
      sp.edit().putString("nodeToken", fresh).apply()
      return fresh
    }

  fun targetList(): List<String> = targets.split(',', ';', ' ').map { it.trim() }.filter { it.isNotEmpty() }

  @Synchronized
  fun addLog(source: String, message: String, ok: Boolean) {
    val arr = readLog()
    val entry = JSONObject()
      .put("t", System.currentTimeMillis())
      .put("source", source)
      .put("message", message)
      .put("ok", ok)
    val out = JSONArray()
    out.put(entry)
    for (i in 0 until minOf(arr.length(), MAX_LOG - 1)) out.put(arr.getJSONObject(i))
    sp.edit().putString("log", out.toString()).apply()
  }

  @Synchronized
  fun getLog(): List<Map<String, Any>> {
    val arr = readLog()
    return (0 until arr.length()).map { i ->
      val o = arr.getJSONObject(i)
      mapOf(
        "t" to o.getLong("t").toDouble(),
        "source" to o.getString("source"),
        "message" to o.getString("message"),
        "ok" to o.getBoolean("ok")
      )
    }
  }

  @Synchronized
  fun clearLog() {
    sp.edit().remove("log").apply()
  }

  private fun readLog(): JSONArray =
    try {
      JSONArray(sp.getString("log", "[]"))
    } catch (e: Exception) {
      JSONArray()
    }

  companion object {
    const val DEFAULT_MAC = "B0:82:E2:08:7C:96"
    const val DEFAULT_TARGETS = "255.255.255.255,192.168.1.255"
    const val DEFAULT_TRIGGER = "/nyalain-pc-uranium"
    private const val MAX_LOG = 30
  }
}
