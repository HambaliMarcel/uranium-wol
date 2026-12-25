package expo.modules.uraniumnative

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.content.pm.ServiceInfo
import android.os.Binder
import android.os.Build
import android.os.IBinder
import android.os.Process

/** Keeps the WhatsApp listener running while the app is closed. Only started when the owner turned it on. */
class ListenerService : Service() {
  // Android starts the Node process again when it dies, because this service stays bound to it.
  private val node = object : ServiceConnection {
    override fun onServiceConnected(name: ComponentName?, binder: IBinder?) {}
    override fun onServiceDisconnected(name: ComponentName?) {}
  }
  private var bound = false

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    try {
      if (Build.VERSION.SDK_INT < 34) startForeground(NOTIFICATION_ID, notification())
      else startForeground(NOTIFICATION_ID, notification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
    } catch (_: IllegalStateException) {
      // Since Android 12 a restart in the background can be refused while the app is still subject to battery limits.
      // Opening the app starts the listener again.
      return stopSelf()
    }
    bound = bindService(Intent(this, NodeService::class.java), node, Context.BIND_AUTO_CREATE or Context.BIND_IMPORTANT)
    Chat.attach(this)
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int = START_STICKY

  override fun onDestroy() {
    Chat.detach()
    if (bound) unbindService(node)
    super.onDestroy()
  }

  private fun notification(): Notification {
    val channel = NotificationChannel(CHANNEL_ID, getString(R.string.uwol_channel), NotificationManager.IMPORTANCE_LOW)
    getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    val builder = Notification.Builder(this, CHANNEL_ID)
    packageManager.getLaunchIntentForPackage(packageName)?.let {
      val flags = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
      builder.setContentIntent(PendingIntent.getActivity(this, 0, it, flags))
    }
    return builder
      .setSmallIcon(R.drawable.uwol_ic_notification)
      .setContentTitle(getString(R.string.uwol_listening))
      .setContentText(getString(R.string.uwol_listening_detail))
      .setOngoing(true)
      .build()
  }

  companion object {
    private const val CHANNEL_ID = "uranium_wol_node"
    private const val NOTIFICATION_ID = 4711

    /** Starts or stops the listener to match the settings. */
    fun sync(context: Context) {
      val intent = Intent(context, ListenerService::class.java)
      if (Store(context).chat.optBoolean("enabled")) context.startForegroundService(intent) else context.stopService(intent)
    }
  }
}

/** Hosts Node in a process of its own: Node starts only once per process, and a crash in it must not close the app. */
class NodeService : Service() {
  override fun onBind(intent: Intent?): IBinder = Binder()

  override fun onCreate() {
    super.onCreate()
    NodeRuntime.start(this)
  }

  override fun onDestroy() {
    super.onDestroy()
    Process.killProcess(Process.myPid()) // the only way to stop Node
  }
}
