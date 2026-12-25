package expo.modules.uraniumnative

import android.content.Context
import android.net.LocalSocket
import android.net.LocalSocketAddress
import android.text.format.DateFormat
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.IOException
import java.io.OutputStream
import java.util.Date
import java.util.concurrent.CopyOnWriteArraySet

/**
 * The app's side of the WhatsApp listener. Node runs in its own process and is reached over a unix socket in the
 * app's private folder. The messages are described in docs/architecture.md.
 */
internal object Chat {
  private val listeners = CopyOnWriteArraySet<() -> Unit>()
  private var link: Link? = null

  /** `state` is off, starting, connecting, unlinked, connected or error. */
  @Volatile var state: JSONObject = JSONObject().put("state", "off")
    private set

  val connected get() = state.optString("state") == "connected"

  fun subscribe(listener: () -> Unit) = listeners.add(listener)
  fun unsubscribe(listener: () -> Unit) = listeners.remove(listener)

  private fun set(next: JSONObject) {
    state = next
    listeners.forEach { it() }
  }

  @Synchronized
  fun attach(context: Context) {
    if (link != null) return
    starting()
    link = Link(context.applicationContext).also(Thread::start)
  }

  @Synchronized
  fun detach() {
    link?.close()
    link = null
    set(JSONObject().put("state", "off"))
  }

  fun configure(context: Context) = send(config(Store(context)))
  fun linking(on: Boolean) = send(JSONObject().put("type", "link").put("on", on))
  fun unlink() = send(JSONObject().put("type", "unlink"))

  fun pair(phone: String) {
    set(copy().put("code", JSONObject.NULL).put("codeError", JSONObject.NULL).put("codePending", true))
    send(JSONObject().put("type", "pair").put("phone", phone))
  }

  private fun starting() {
    if (state.optString("state") != "starting") set(JSONObject().put("state", "starting"))
  }

  private fun send(message: JSONObject) = link?.send(message)
  private fun copy() = JSONObject(state.toString())

  private fun config(store: Store) = JSONObject().put("type", "config").put("rules", JSONObject()
    .put("words", store.words)
    .put("allow", JSONArray(store.allow))
    .put("passphrase", store.chat.opt("passphrase") ?: JSONObject.NULL)
    .put("react", store.chat.optBoolean("react", true)))

  private fun receive(context: Context, message: JSONObject) {
    when (message.optString("type")) {
      "state" -> {
        val next = message.apply { remove("type") }
        // A code stays on screen until the link is made, also while WhatsApp keeps renewing the QR.
        if (next.optString("state") == "unlinked") for (key in listOf("code", "codeError", "codePending")) next.put(key, state.opt(key))
        // Node repeats its state on every change. The activity list needs this once.
        if (next.optString("error") == "logged-out" && state.optString("error") != "logged-out") Store(context).log("link", "whatsapp", "", Outcome(false, "logged-out"))
        set(next)
      }
      "code" -> set(copy().put("code", message.opt("code")).put("codeError", message.opt("error")).put("codePending", false))
      "refused" -> Store(context).log(message.optString("action"), "whatsapp", from(message), Outcome(false, message.optString("reason")))
        .also { listeners.forEach { it() } }
      "command" -> command(context, message)
    }
  }

  private fun from(message: JSONObject) = if (message.isNull("from")) "" else message.optString("from")

  private fun command(context: Context, message: JSONObject) {
    val done = { outcome: Outcome ->
      send(JSONObject().put("type", "result").put("id", message.optString("id")).put("ok", outcome.ok)
        .put("text", answer(context, message.optString("action"), outcome) ?: JSONObject.NULL))
      Unit
    }
    when (val action = message.optString("action")) {
      "wake" -> Pc.wake(context, "whatsapp", from(message), done)
      "shutdown", "restart", "status" -> Pc.run(context, action, "whatsapp", from(message), done)
    }
  }

  /** The reaction already says yes or no. Words are only for a status question, and for what went wrong. */
  private fun answer(context: Context, action: String, outcome: Outcome): String? {
    val name = Store(context).pc.optString("name")
    return when {
      action == "status" && outcome.code == "on" && outcome.ms >= 0 -> {
        val since = Date(System.currentTimeMillis() - outcome.ms)
        val time = DateFormat.getTimeFormat(context).format(since)
        val day = if (outcome.ms > 20 * 3600_000L) DateFormat.getMediumDateFormat(context).format(since) + ", " else ""
        context.getString(R.string.uwol_chat_on_since, name, day + time)
      }
      action == "status" && outcome.code == "on" -> context.getString(R.string.uwol_chat_on, name)
      action == "status" && outcome.ok -> context.getString(R.string.uwol_chat_off, name)
      outcome.ok -> null
      outcome.code == "no-answer" -> context.getString(R.string.uwol_chat_no_answer, name)
      outcome.code == "no-lan" -> context.getString(R.string.uwol_chat_no_lan)
      outcome.code == "unreachable" -> context.getString(R.string.uwol_chat_unreachable, name)
      outcome.code == "cancelled" -> context.getString(R.string.uwol_chat_cancelled)
      else -> context.getString(R.string.uwol_chat_failed, outcome.code)
    }
  }

  private class Link(private val context: Context) : Thread("whatsapp-link") {
    private val address = LocalSocketAddress(NodeRuntime.socket(context).path, LocalSocketAddress.Namespace.FILESYSTEM)
    @Volatile private var open = true
    @Volatile private var socket: LocalSocket? = null
    private var out: OutputStream? = null

    override fun run() {
      while (open) {
        try {
          LocalSocket().use { client ->
            client.connect(address)
            socket = client
            synchronized(this) { out = client.outputStream }
            send(config(Store(context)))
            client.inputStream.bufferedReader().forEachLine { line ->
              try {
                receive(context, JSONObject(line))
              } catch (_: JSONException) {
              }
            }
          }
        } catch (_: IOException) {
          // Node is still starting, or was restarted
        }
        synchronized(this) { out = null }
        if (open) {
          starting()
          sleep(RETRY_MS)
        }
      }
    }

    fun send(message: JSONObject) = synchronized(this) {
      try {
        out?.write((message.toString() + "\n").toByteArray())
      } catch (_: IOException) {
        // The reader notices as well and connects again
      }
    }

    fun close() {
      open = false
      try {
        socket?.close()
      } catch (_: IOException) {
      }
    }
  }

  private const val RETRY_MS = 500L
}
