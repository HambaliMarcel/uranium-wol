package expo.modules.uraniumnative

import android.content.Context
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.File
import java.security.SecureRandom
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec

/** What the owner set up and what happened since. Stays in the app's private storage and out of backups. */
internal class Store(context: Context) {
  private val app = context.applicationContext
  private val prefs = app.getSharedPreferences("uranium_wol", Context.MODE_PRIVATE)

  init {
    synchronized(LOCK) { if (prefs.getInt("schema", 1) < SCHEMA) migrate() }
  }

  // Settings

  val pc: JSONObject get() = read("pc")
  val chat: JSONObject get() = read("chat")

  val hosts: List<Wire.Host> get() = pc.optJSONArray("hosts").strings().mapNotNull(Wire::parseHost)
  val secret: ByteArray? get() = Wire.fromHex(pc.optString("secret"))?.takeIf { it.size == 32 }
  val words: JSONObject get() = chat.optJSONObject("words") ?: JSONObject(DEFAULT_WORDS)
  val allow: List<String> get() = chat.optJSONArray("allow").strings()

  /** Fields that are left out keep their value. That is how the screens change one thing without sending secrets back. */
  fun savePc(change: JSONObject) = merge("pc", change)

  fun saveChat(change: JSONObject) {
    if (change.has("passphrase")) {
      val plain = change.optString("passphrase").trim()
      change.put("passphrase", if (plain.isEmpty()) JSONObject.NULL else hash(plain))
    }
    merge("chat", change)
  }

  private fun merge(key: String, change: JSONObject) = synchronized(LOCK) {
    val next = read(key)
    for (name in change.keys()) next.put(name, change.get(name))
    prefs.edit().putString(key, next.toString()).apply()
  }

  private fun read(key: String): JSONObject = try {
    JSONObject(prefs.getString(key, null) ?: "{}")
  } catch (_: JSONException) {
    JSONObject()
  }

  // Events, newest first

  val events: JSONArray get() = synchronized(LOCK) {
    try {
      JSONArray(prefs.getString("events", null) ?: "[]")
    } catch (_: JSONException) {
      JSONArray()
    }
  }

  /** Adds an entry and returns its id, so a command that takes a while can fill in how it ended. */
  fun log(action: String, source: String, from: String, outcome: Outcome): Long = synchronized(LOCK) {
    val old = events
    val id = maxOf(System.currentTimeMillis(), (old.optJSONObject(0)?.optLong("id") ?: 0) + 1)
    val entry = JSONObject().put("id", id).put("action", action).put("source", source).put("from", from).with(outcome)
    val next = JSONArray().put(entry)
    for (i in 0 until minOf(old.length(), MAX_EVENTS - 1)) next.put(old.get(i))
    prefs.edit().putString("events", next.toString()).apply()
    id
  }

  fun amend(id: Long, outcome: Outcome) = synchronized(LOCK) {
    val all = events
    for (i in 0 until all.length()) all.getJSONObject(i).let { if (it.optLong("id") == id) it.with(outcome) }
    prefs.edit().putString("events", all.toString()).apply()
  }

  fun clearEvents() = prefs.edit().remove("events").apply()

  private fun JSONObject.with(outcome: Outcome) =
    put("ok", outcome.ok).put("code", outcome.code).put("detail", outcome.detail).put("ms", outcome.ms)

  /** How long this computer usually takes to come up: the median of its last five wakes. */
  fun typicalBootMs(): Long? {
    val all = events
    val times = (0 until all.length()).map(all::getJSONObject)
      .filter { it.optString("action") == "wake" && it.optString("code") == "on" }
      .map { it.optLong("ms") }.take(5).sorted()
    return times.getOrNull(times.size / 2)
  }

  // Passphrase: only a salted hash is kept

  private fun hash(plain: String): JSONObject {
    val salt = ByteArray(16).also { SecureRandom().nextBytes(it) }
    val spec = PBEKeySpec(plain.toCharArray(), salt, HASH_ROUNDS, 256)
    val bytes = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded
    return JSONObject().put("salt", Wire.toHex(salt)).put("hash", Wire.toHex(bytes)).put("rounds", HASH_ROUNDS)
  }

  /** 1.x kept two copies of the settings, one of them written by Node, and knew one computer, called Uranium. */
  private fun migrate() {
    val file = File(app.filesDir, "node-data/config.json")
    val node = try {
      JSONObject(file.readText())
    } catch (_: Exception) {
      JSONObject()
    }
    val old = { name: String -> node.optString(name).ifEmpty { prefs.getString(name, "").orEmpty() } }
    val edit = prefs.edit()
    if (old("mac").isNotEmpty()) {
      val hosts = old("pcUrls").split(',', ';', ' ').mapNotNull(Wire::parseHost).map { "$it" }
      val words = JSONObject(DEFAULT_WORDS)
      mapOf("wake" to "trigger", "shutdown" to "triggerShutdown", "restart" to "triggerRestart")
        .forEach { (word, name) -> old(name).trim().takeIf { it.isNotEmpty() }?.let { words.put(word, it) } }
      val sender = old("sender").filter(Char::isDigit)
      edit.putString("pc", JSONObject().put("name", "Uranium").put("mac", old("mac")).put("hosts", JSONArray(hosts)).put("secret", old("pcSecret")).toString())
      edit.putString("chat", JSONObject()
        .put("enabled", prefs.getBoolean("nodeEnabled", false))
        .put("words", words)
        .put("allow", JSONArray(listOfNotNull(sender.takeIf { it.length >= 8 })))
        .put("passphrase", old("shutdownPass").takeIf { it.isNotEmpty() }?.let(::hash) ?: JSONObject.NULL)
        .toString())
    }
    listOf("mac", "targets", "trigger", "sender", "log", "nodeToken", "nodeEnabled").forEach(edit::remove)
    edit.putInt("schema", SCHEMA).commit()
    file.delete()
    File(app.filesDir, "node-data/log.json").delete()
  }

  companion object {
    private val LOCK = Any()
    private const val SCHEMA = 2
    private const val MAX_EVENTS = 100
    private const val HASH_ROUNDS = 120_000
    private const val DEFAULT_WORDS = """{"wake":"/wake","shutdown":"/shutdown","restart":"/restart","status":"/status"}"""

    fun JSONArray?.strings(): List<String> = if (this == null) emptyList() else (0 until length()).map(::optString)
  }
}
