package expo.modules.uraniumnative

import android.annotation.SuppressLint
import android.app.NotificationManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.Callable
import java.util.concurrent.Executors

/** What the screens can see and do. Everything crosses as JSON text, typed on the other side in index.ts. */
class UraniumNativeModule : Module() {
  private val context: Context get() = requireNotNull(appContext.reactContext) { "the app is closing" }
  private val changed: () -> Unit = {
    appContext.reactContext?.let { sendEvent("onChange", mapOf("state" to snapshot(it))) }
  }

  override fun definition() = ModuleDefinition {
    Name("UraniumNative")
    Events("onChange")

    OnCreate {
      Pc.subscribe(changed)
      Chat.subscribe(changed)
      ListenerService.sync(context)
    }
    OnDestroy {
      Pc.unsubscribe(changed)
      Chat.unsubscribe(changed)
    }
    OnActivityEntersForeground {
      Pc.watch(context, true)
      changed() // permissions may have changed in the system settings
    }
    OnActivityEntersBackground { Pc.watch(context, false) }

    Function("getState") { snapshot(context) }
    Function("getEvents") { Store(context).events.toString() }
    Function("clearEvents") { Store(context).clearEvents(); changed() }

    Function("wake") { Pc.wake(context, "button") }
    Function("run") { command: String -> Pc.run(context, command, "button") }

    Function("savePc") { change: String ->
      Store(context).savePc(JSONObject(change))
      Pc.watch(context, true)
      changed()
    }
    // Not on the JS thread: hashing a new passphrase takes a moment
    AsyncFunction("saveChat") { change: String ->
      Store(context).saveChat(JSONObject(change))
      ListenerService.sync(context)
      Chat.configure(context)
      changed()
    }
    AsyncFunction("testHosts") { hosts: String -> testHosts(JSONArray(hosts)).toString() }

    Function("setLinking") { on: Boolean -> Chat.linking(on) }
    Function("pair") { phone: String -> Chat.pair(phone) }
    Function("unlink") { Chat.unlink() }

    Function("open") { target: String -> open(target) }
  }

  private fun snapshot(context: Context): String {
    val store = Store(context)
    val pc = store.pc
    val chat = store.chat
    val events = store.events
    return JSONObject()
      .put("pc", Pc.state.toJson())
      .put("chat", Chat.state)
      .put("settings", JSONObject()
        .put("name", pc.optString("name"))
        .put("mac", pc.optString("mac"))
        .put("hosts", pc.optJSONArray("hosts") ?: JSONArray())
        .put("hasSecret", store.secret != null)
        .put("enabled", chat.optBoolean("enabled"))
        .put("words", store.words)
        .put("allow", JSONArray(store.allow))
        .put("hasPassphrase", chat.optJSONObject("passphrase") != null)
        .put("react", chat.optBoolean("react", true)))
      .put("access", JSONObject()
        .put("notifications", context.getSystemService(NotificationManager::class.java).areNotificationsEnabled())
        .put("battery", context.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(context.packageName))
        .put("notificationAccess", hasNotificationAccess(context)))
      .put("lastEvent", events.optJSONObject(0) ?: JSONObject.NULL)
      .put("eventCount", events.length())
      .toString()
  }

  private fun hasNotificationAccess(context: Context) =
    Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners").orEmpty()
      .split(':').any { ComponentName.unflattenFromString(it)?.packageName == context.packageName }

  /** Tries every address, so the owner can see which routes work and which do not. */
  private fun testHosts(hosts: JSONArray): JSONArray {
    val pool = Executors.newFixedThreadPool(maxOf(hosts.length(), 1))
    try {
      val tasks = (0 until hosts.length()).map { i ->
        Callable {
          val text = hosts.getString(i)
          val result = JSONObject().put("host", text)
          val host = Wire.parseHost(text) ?: return@Callable result.put("ok", false).put("error", "not an address")
          try {
            result.put("ok", true).put("ms", Agent(context, listOf(host), null).ask(host).ms)
          } catch (e: IOException) {
            result.put("ok", false).put("error", Agent.describe(e))
          }
        }
      }
      return JSONArray(pool.invokeAll(tasks).map { it.get() })
    } finally {
      pool.shutdown()
    }
  }

  @SuppressLint("BatteryLife") // the listener has to answer while the phone sleeps, that is its whole job
  private fun open(target: String) {
    val app = Uri.fromParts("package", context.packageName, null)
    val intent = when (target) {
      "wifi" -> Intent(if (Build.VERSION.SDK_INT >= 29) Settings.Panel.ACTION_WIFI else Settings.ACTION_WIFI_SETTINGS)
      "battery" -> Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, app)
      "notification-access" -> Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
      "whatsapp" -> context.packageManager.getLaunchIntentForPackage("com.whatsapp")
        ?: context.packageManager.getLaunchIntentForPackage("com.whatsapp.w4b")
      else -> null
    } ?: Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app)
    context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
  }
}
