package expo.modules.uraniumnative

import android.content.Context
import android.os.Process
import android.system.Os
import android.util.Log
import java.io.File
import java.io.IOException
import java.util.zip.ZipInputStream

/** Unpacks whatsapp/ and runs it on nodejs-mobile (Node 18). Lives in the `:whatsapp` process. */
internal object NodeRuntime {
  private const val TAG = "UraniumNode"

  external fun startNodeWithArguments(args: Array<String>): Int

  fun dataDir(context: Context) = File(context.filesDir, "node-data")
  fun socket(context: Context) = File(dataDir(context), "app.sock")

  fun start(context: Context) {
    val app = context.applicationContext
    Thread(null, {
      try {
        val project = install(app)
        dataDir(app).mkdirs()
        Os.setenv("HOME", app.filesDir.path, true)
        Os.setenv("TMPDIR", app.cacheDir.path, true)
        System.loadLibrary("node")
        System.loadLibrary("uranium-node-bridge")
        val code = startNodeWithArguments(arrayOf("node", File(project, "main.js").path, dataDir(app).path, socket(app).path))
        Log.e(TAG, "Node exited with code $code")
      } catch (e: Throwable) {
        Log.e(TAG, "Node did not start", e)
      }
      Process.killProcess(Process.myPid())
    }, "node-main", 4L * 1024 * 1024).start()
  }

  /** The bundle is unpacked again whenever the app brings a different one. */
  private fun install(context: Context): File {
    val target = File(context.filesDir, "nodejs-project")
    val marker = File(context.filesDir, "nodejs-project.version")
    val version = context.assets.open("nodejs-project.version").bufferedReader().use { it.readText().trim() }
    if (target.isDirectory && marker.exists() && marker.readText().trim() == version) return target
    marker.delete()
    target.deleteRecursively()
    unzip(context, target)
    marker.writeText(version)
    return target
  }

  private fun unzip(context: Context, target: File) {
    val root = target.canonicalPath + File.separator
    ZipInputStream(context.assets.open("nodejs-project.zip").buffered()).use { zip ->
      generateSequence { zip.nextEntry }.forEach { entry ->
        val file = File(target, entry.name)
        if (!file.canonicalPath.startsWith(root)) throw IOException("entry outside the folder: ${entry.name}")
        if (entry.isDirectory) file.mkdirs()
        else {
          file.parentFile?.mkdirs()
          file.outputStream().use { zip.copyTo(it) }
        }
      }
    }
  }
}
