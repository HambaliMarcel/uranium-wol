package expo.modules.uraniumnative

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

/** Restarts the WhatsApp listener after the phone reboots or the app is updated. */
class BootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    val action = intent?.action ?: return
    if (action != Intent.ACTION_BOOT_COMPLETED && action != Intent.ACTION_MY_PACKAGE_REPLACED) return
    if (!WolPrefs(context).nodeEnabled) return
    try {
      NodeService.start(context)
    } catch (e: Exception) {
      Log.e("UraniumNode", "Could not start NodeService after boot", e)
    }
  }
}
