package expo.modules.uraniumnative

import android.app.Notification
import android.os.Bundle
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/**
 * Watches WhatsApp notifications. When one contains the trigger text (default
 * "/nyalain-pc-uranium") it sends the Wake-on-LAN magic packet directly from native code,
 * so it works even when the app UI is closed.
 */
class WaListenerService : NotificationListenerService() {

  override fun onNotificationPosted(sbn: StatusBarNotification?) {
    if (sbn == null) return
    if (sbn.packageName !in WA_PACKAGES) return
    val n = sbn.notification ?: return
    if (n.flags and Notification.FLAG_GROUP_SUMMARY != 0) return

    val prefs = WolPrefs(applicationContext)
    val trigger = prefs.trigger.trim()
    if (trigger.isEmpty()) return

    val extras = n.extras ?: return
    val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString() ?: ""

    val sender = prefs.sender.trim()
    if (sender.isNotEmpty() && !title.contains(sender, ignoreCase = true)) return

    if (collectTexts(extras).none { it.contains(trigger, ignoreCase = true) }) return

    val now = System.currentTimeMillis()
    synchronized(lock) {
      if (now - lastTrigger < COOLDOWN_MS) return
      lastTrigger = now
    }

    val appContext = applicationContext
    Thread {
      val p = WolPrefs(appContext)
      try {
        val count = WolSender.send(p.mac, p.targetList())
        p.addLog("WhatsApp", "Magic packet terkirim ($count paket) dari chat \"$title\"", true)
      } catch (e: Exception) {
        p.addLog("WhatsApp", "Gagal kirim: ${e.message}", false)
      }
    }.start()
  }

  @Suppress("DEPRECATION")
  private fun collectTexts(extras: Bundle): List<String> {
    val out = ArrayList<String>()
    extras.getCharSequence(Notification.EXTRA_TEXT)?.let { out.add(it.toString()) }
    extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.let { out.add(it.toString()) }
    extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)?.forEach { out.add(it.toString()) }
    try {
      extras.getParcelableArray("android.messages")?.forEach { p ->
        (p as? Bundle)?.getCharSequence("text")?.let { out.add(it.toString()) }
      }
    } catch (e: Exception) {
      // ignore malformed message bundles
    }
    return out
  }

  companion object {
    private val WA_PACKAGES = setOf("com.whatsapp", "com.whatsapp.w4b")
    private const val COOLDOWN_MS = 15_000L
    private val lock = Any()
    private var lastTrigger = 0L
  }
}
