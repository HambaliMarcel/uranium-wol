package expo.modules.uraniumnative

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class UraniumNativeModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "React context tidak tersedia" }

  override fun definition() = ModuleDefinition {
    Name("UraniumNative")

    Function("getSettings") {
      val p = WolPrefs(context)
      mapOf(
        "mac" to p.mac,
        "targets" to p.targets,
        "trigger" to p.trigger,
        "sender" to p.sender
      )
    }

    Function("saveSettings") { mac: String, targets: String, trigger: String, sender: String ->
      val p = WolPrefs(context)
      p.mac = mac.trim()
      p.targets = targets.trim()
      p.trigger = trigger.trim()
      p.sender = sender.trim()
    }

    // Runs off the JS thread. Resolves with the number of datagrams sent, rejects on failure.
    AsyncFunction("sendMagicPacket") {
      val p = WolPrefs(context)
      try {
        val count = WolSender.send(p.mac, p.targetList())
        p.addLog("Tombol", "Magic packet terkirim ($count paket)", true)
        count
      } catch (e: Exception) {
        p.addLog("Tombol", "Gagal kirim: ${e.message}", false)
        throw e
      }
    }

    Function("isListenerEnabled") {
      val flat = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners")
      flat?.split(':')?.any { it.startsWith(context.packageName + "/") } ?: false
    }

    Function("openListenerSettings") {
      val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
    }

    Function("openAppInfo") {
      val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS)
        .setData(Uri.parse("package:" + context.packageName))
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
    }

    // Starts the foreground service that hosts the embedded Node/Baileys process (idempotent).
    Function("startNode") {
      WolPrefs(context).nodeEnabled = true
      NodeService.start(context)
    }

    Function("getNodeInfo") {
      val p = WolPrefs(context)
      mapOf(
        "port" to NodeRuntime.PORT,
        "token" to p.nodeToken,
        "enabled" to p.nodeEnabled,
        "startError" to NodeRuntime.lastError
      )
    }

    Function("isIgnoringBatteryOptimizations") {
      val pm = context.getSystemService(Context.POWER_SERVICE) as android.os.PowerManager
      pm.isIgnoringBatteryOptimizations(context.packageName)
    }

    Function("requestIgnoreBatteryOptimizations") {
      val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS)
        .setData(Uri.parse("package:" + context.packageName))
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
    }

    Function("getLog") {
      WolPrefs(context).getLog()
    }

    Function("clearLog") {
      WolPrefs(context).clearLog()
    }
  }
}
