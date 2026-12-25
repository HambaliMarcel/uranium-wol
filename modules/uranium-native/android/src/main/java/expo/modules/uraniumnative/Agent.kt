package expo.modules.uraniumnative

import android.content.Context
import android.os.SystemClock
import org.json.JSONException
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.SocketTimeoutException
import java.security.SecureRandom
import java.util.concurrent.ExecutionException
import java.util.concurrent.ExecutorCompletionService
import java.util.concurrent.Executors
import kotlin.math.abs

/**
 * Talks to the small program on the computer (see agent/). It speaks HTTP over plain sockets, so the app does not
 * have to allow cleartext traffic for everything else. Every call blocks.
 */
internal class Agent(private val context: Context, private val hosts: List<Wire.Host>, private val secret: ByteArray?) {
  class Silent(val tried: Map<Wire.Host, String>) : IOException("no answer") {
    val summary get() = tried.entries.joinToString("\n") { "${it.key}  ${it.value}" }
  }
  class NoSecret : IOException("no secret")
  class WrongClock(val offsetS: Long) : IOException("clocks differ by $offsetS s")

  class Answer(val host: Wire.Host, val time: Long, val ms: Long)
  class Result(val host: Wire.Host, val status: Int, val body: JSONObject)

  fun ask(host: Wire.Host): Answer {
    val started = SystemClock.elapsedRealtime()
    val reply = request(host, "GET", "/time", null, ASK_TIMEOUT_MS)
    try {
      return Answer(host, JSONObject(reply.body).getLong("ts"), SystemClock.elapsedRealtime() - started)
    } catch (_: JSONException) {
      throw IOException("something else is listening on this port")
    }
  }

  /** Asks every address at once and returns the first that answers. */
  fun find(): Answer {
    val pool = Executors.newFixedThreadPool(hosts.size)
    try {
      val service = ExecutorCompletionService<Answer>(pool)
      val asked = hosts.associateBy { host -> service.submit { ask(host) } }
      val tried = mutableMapOf<Wire.Host, String>()
      repeat(hosts.size) {
        val next = service.take()
        try {
          return next.get()
        } catch (e: ExecutionException) {
          tried[asked.getValue(next)] = describe(e.cause)
        }
      }
      throw Silent(tried)
    } finally {
      pool.shutdownNow()
    }
  }

  fun run(command: String): Result {
    val key = secret ?: throw NoSecret()
    val answer = find()
    // Anyone on the network can answer /time. Signing whatever date they send would hand them a command that
    // works later, so a clock that is far off is refused.
    val offset = answer.time - System.currentTimeMillis() / 1000
    if (abs(offset) > MAX_OFFSET_S) throw WrongClock(offset)
    val nonce = Wire.toHex(ByteArray(16).also { SecureRandom().nextBytes(it) })
    val body = JSONObject()
      .put("cmd", command)
      .put("ts", answer.time)
      .put("nonce", nonce)
      .put("sig", Wire.sign(key, command, answer.time, nonce))
    val reply = request(answer.host, "POST", "/cmd", body.toString(), RUN_TIMEOUT_MS)
    val json = try {
      JSONObject(reply.body)
    } catch (_: JSONException) {
      JSONObject()
    }
    return Result(answer.host, reply.status, json)
  }

  private fun request(host: Wire.Host, method: String, path: String, body: String?, timeoutMs: Int): Wire.Response =
    Lan.connect(context, host, CONNECT_TIMEOUT_MS).use { socket ->
      socket.soTimeout = timeoutMs
      val payload = body.orEmpty().toByteArray()
      val head = "$method $path HTTP/1.1\r\nHost: $host\r\nConnection: close\r\n" +
        "Content-Type: application/json\r\nContent-Length: ${payload.size}\r\n\r\n"
      socket.getOutputStream().run {
        write(head.toByteArray())
        write(payload)
        flush()
      }
      Wire.parseResponse(readAll(socket.getInputStream(), timeoutMs)) ?: throw IOException("not an HTTP answer")
    }

  private fun readAll(input: InputStream, timeoutMs: Int): String {
    val deadline = SystemClock.elapsedRealtime() + timeoutMs
    val out = ByteArrayOutputStream()
    val chunk = ByteArray(4096)
    while (true) {
      val n = input.read(chunk)
      if (n < 0) return out.toString("UTF-8")
      out.write(chunk, 0, n)
      if (out.size() > MAX_REPLY_BYTES) throw IOException("answer too large")
      if (SystemClock.elapsedRealtime() > deadline) throw SocketTimeoutException("answer too slow")
    }
  }

  companion object {
    private const val CONNECT_TIMEOUT_MS = 2500
    private const val ASK_TIMEOUT_MS = 3000
    private const val RUN_TIMEOUT_MS = 12_000
    private const val MAX_REPLY_BYTES = 64 * 1024
    private const val MAX_OFFSET_S = 600

    fun describe(error: Throwable?): String = when (error) {
      null -> "unknown error"
      is SocketTimeoutException -> "no answer in time"
      else -> error.message ?: error.javaClass.simpleName
    }
  }
}
