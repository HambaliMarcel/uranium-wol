package expo.modules.uraniumnative

import android.app.Notification
import android.os.Bundle
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/**
 * Wakes the computer when a WhatsApp notification shows the wake command. Works without linking an account, and stands
 * in while the link is down. It can only wake: a notification does not prove who wrote it.
 *
 * The class name is part of the permission Android stores, so renaming it would silently revoke access.
 */
class WaListenerService : NotificationListenerService() {
  private var handled = ""

  override fun onNotificationPosted(sbn: StatusBarNotification?) {
    val notification = sbn?.notification ?: return
    if (sbn.packageName !in WHATSAPP || notification.flags and Notification.FLAG_GROUP_SUMMARY != 0) return
    if (System.currentTimeMillis() - notification.`when` > MAX_AGE_MS || Chat.connected) return

    val store = Store(this)
    val word = store.words.optString("wake").trim()
    if (word.isEmpty() || texts(notification.extras).none { it.trim().equals(word, ignoreCase = true) }) return

    // WhatsApp posts the same notification again when something else about the chat changes
    val id = "${sbn.key} ${notification.`when`}"
    if (id == handled) return
    handled = id

    // WhatsApp shows a number for unknown senders and the name from the address book for the rest. Only a number can
    // be compared, so with a list of allowed numbers a saved contact is refused here.
    val title = notification.extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
    if (store.allow.isNotEmpty() && title.filter(Char::isDigit) !in store.allow) {
      store.log("wake", "notification", title, Outcome(false, "denied-sender"))
      return
    }
    Pc.wake(applicationContext, "notification", title)
  }

  @Suppress("DEPRECATION")
  private fun texts(extras: Bundle): List<String> {
    val messages = extras.getParcelableArray(Notification.EXTRA_MESSAGES)?.lastOrNull() as? Bundle
    return listOfNotNull(extras.getCharSequence(Notification.EXTRA_TEXT), messages?.getCharSequence("text")).map { it.toString() }
  }

  private companion object {
    val WHATSAPP = setOf("com.whatsapp", "com.whatsapp.w4b")
    const val MAX_AGE_MS = 120_000L
  }
}
