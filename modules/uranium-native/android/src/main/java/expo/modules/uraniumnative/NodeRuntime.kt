package expo.modules.uraniumnative

import android.content.Context
import android.system.Os
import android.util.Log
import java.io.File
import java.util.zip.ZipInputStream

/**
 * Embedded Node.js (nodejs-mobile, Node 18) that runs the Baileys WhatsApp listener (node-src/main.js).
 * Node can only be started once per process; if it ever exits we kill the process so the sticky
 * foreground service restarts everything from scratch.
 */
object NodeRuntime {
  const val PORT = 18734
  private const val TAG = "UraniumNode"

  private var started = false

  @Volatile
  var lastError: String? = null

  external fun startNodeWithArguments(args: Array<String>): Int

  fun ensureStarted(context: Context) {
    synchronized(this) {
      if (started) return
      started = true
    }
    val appContext = context.applicationContext
    Thread(null, {
      try {
        run(appContext)
      } catch (t: Throwable) {
        lastError = t.message ?: t.toString()
        Log.e(TAG, "Node failed to start", t)
        synchronized(this) { started = false }
      }
    }, "node-main", 4L * 1024 * 1024).start()
  }

  private fun run(context: Context) {
    val projectDir = File(context.filesDir, "nodejs-project")
    val versionFile = File(context.filesDir, "nodejs-project.version")
    val assetVersion = context.assets.open("nodejs-project.version").bufferedReader().use { it.readText().trim() }

    val installed = if (versionFile.exists()) versionFile.readText().trim() else ""
    if (!projectDir.exists() || installed != assetVersion) {
      Log.i(TAG, "Extracting nodejs-project ($assetVersion)")
      projectDir.deleteRecursively()
      unzipAsset(context, "nodejs-project.zip", projectDir)
      versionFile.writeText(assetVersion)
    }

    val dataDir = File(context.filesDir, "node-data").apply { mkdirs() }
    Os.setenv("HOME", context.filesDir.absolutePath, true)
    Os.setenv("TMPDIR", context.cacheDir.absolutePath, true)

    System.loadLibrary("node")
    System.loadLibrary("uranium-node-bridge")

    val token = WolPrefs(context).nodeToken
    val args = arrayOf("node", File(projectDir, "main.js").absolutePath, dataDir.absolutePath, PORT.toString(), token)
    Log.i(TAG, "Starting Node")
    val code = startNodeWithArguments(args)
    Log.e(TAG, "Node exited with code $code, restarting process")
    android.os.Process.killProcess(android.os.Process.myPid())
  }

  private fun unzipAsset(context: Context, assetName: String, destDir: File) {
    destDir.mkdirs()
    val destRoot = destDir.canonicalPath + File.separator
    ZipInputStream(context.assets.open(assetName).buffered()).use { zip ->
      var entry = zip.nextEntry
      while (entry != null) {
        val out = File(destDir, entry.name)
        if (!out.canonicalPath.startsWith(destRoot)) throw SecurityException("Bad zip entry: ${entry.name}")
        if (entry.isDirectory) {
          out.mkdirs()
        } else {
          out.parentFile?.mkdirs()
          out.outputStream().use { zip.copyTo(it) }
        }
        zip.closeEntry()
        entry = zip.nextEntry
      }
    }
  }
}
