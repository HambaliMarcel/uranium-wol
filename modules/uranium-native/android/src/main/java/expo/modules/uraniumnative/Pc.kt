package expo.modules.uraniumnative

import android.content.Context
import android.os.SystemClock
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.CopyOnWriteArraySet
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

/** How a command ended, for whoever asked: the screen, the activity list or a WhatsApp chat. */
internal class Outcome(val ok: Boolean, val code: String, val detail: String = "", val ms: Long = 0)

internal enum class Phase { CHECKING, OFF, WAKING, ON, STOPPING, RESTARTING, UNKNOWN }

internal data class PcState(
  val phase: Phase = Phase.CHECKING,
  /** When this phase began. */
  val since: Long = System.currentTimeMillis(),
  /** WAKING: when to give up. STOPPING and RESTARTING: when the computer goes down, until then it can be cancelled. */
  val until: Long = 0,
  /** WAKING: how long this computer usually takes. */
  val expectedMs: Long = 0,
  val bootedAt: Long = 0,
  /** The address that answered last. */
  val host: String = "",
  val onLan: Boolean = true,
  /** Why the last command failed. Cleared by the next one, and after a while. */
  val problem: String = "",
  val problemAt: Long = since,
) {
  val busy get() = phase == Phase.WAKING || phase == Phase.STOPPING || phase == Phase.RESTARTING

  fun toJson(): JSONObject = JSONObject()
    .put("phase", phase.name.lowercase()).put("since", since).put("until", until).put("expectedMs", expectedMs)
    .put("bootedAt", bootedAt).put("host", host).put("onLan", onLan).put("problem", problem)
}

/**
 * The one place that knows whether the computer is on. The button, WhatsApp and the notification fallback all end up
 * here, so there is never more than one command running and everyone sees the same result.
 */
internal object Pc {
  private const val POLL_MS = 2_000L
  /** During a countdown, so that Cancel shows at once. */
  private const val TICK_MS = 250L
  private const val WATCH_S = 10L
  private const val WAKE_LIMIT_MS = 180_000L
  private const val WAKE_REPEAT_MS = 30_000L
  private const val DOWN_LIMIT_MS = 240_000L
  private const val DEFAULT_BOOT_MS = 60_000L
  /** How long a problem stays on the screen. "Too soon" is over once the agent takes commands again. */
  private const val PROBLEM_MS = 600_000L
  private const val TOO_SOON_MS = 60_000L
  /** No computer boots this fast, so it was already on. */
  private const val ALREADY_ON_MS = 5_000L

  private val pool = Executors.newCachedThreadPool { Thread(it, "pc").apply { isDaemon = true } }
  private val timer = Executors.newSingleThreadScheduledExecutor { Thread(it, "pc-watch").apply { isDaemon = true } }
  private val listeners = CopyOnWriteArraySet<() -> Unit>()
  private val lock = Any()
  private val waiting = mutableListOf<(Outcome) -> Unit>()
  private var watch: ScheduledFuture<*>? = null

  /** Every command gets the next number. A loop that sees a newer number stops. */
  @Volatile private var job = 0

  @Volatile var state = PcState()
    private set

  fun subscribe(listener: () -> Unit) = listeners.add(listener)
  fun unsubscribe(listener: () -> Unit) = listeners.remove(listener)

  private fun set(next: PcState) {
    state = next
    changed()
  }

  private fun changed() = listeners.forEach { it() }

  /** Keeps the state fresh while the app is on screen. */
  fun watch(context: Context, on: Boolean) = synchronized(lock) {
    watch?.cancel(false)
    watch = if (on) timer.scheduleWithFixedDelay({ check(context) }, 0, WATCH_S, TimeUnit.SECONDS) else null
  }

  private fun agent(context: Context, store: Store) =
    store.hosts.takeIf { it.isNotEmpty() }?.let { Agent(context, it, store.secret) }

  /** Blocks. Leaves a running command alone. */
  fun check(context: Context) {
    val current = state
    if (current.busy) return
    val store = Store(context)
    val agent = agent(context, store)
    val onLan = Lan.networks(context).isNotEmpty()
    val answer = try {
      agent?.find()
    } catch (_: IOException) {
      null
    }
    val phase = if (agent == null) Phase.UNKNOWN else if (answer == null) Phase.OFF else Phase.ON
    val same = current.phase == phase
    val bootedAt = when {
      phase != Phase.ON -> 0
      same && current.bootedAt > 0 -> current.bootedAt
      else -> bootTime(agent)
    }
    synchronized(lock) {
      if (state !== current) return
      val now = System.currentTimeMillis()
      val limit = if (current.problem == "too-soon") TOO_SOON_MS else PROBLEM_MS
      val recent = same && onLan == current.onLan && now - current.problemAt < limit
      set(PcState(
        phase = phase,
        since = if (same) current.since else now,
        bootedAt = bootedAt,
        host = answer?.host?.toString().orEmpty(),
        onLan = onLan,
        problem = if (recent) current.problem else "",
        problemAt = current.problemAt,
      ))
    }
  }

  private fun bootTime(agent: Agent?): Long = try {
    val uptime = agent?.run("status")?.body?.optLong("uptime_s", -1) ?: -1
    if (uptime >= 0) System.currentTimeMillis() - uptime * 1000 else 0
  } catch (_: IOException) {
    0
  }

  fun wake(context: Context, source: String, from: String = "", done: ((Outcome) -> Unit)? = null) {
    val store = Store(context)
    val run: Int
    synchronized(lock) {
      if (state.phase == Phase.WAKING) {
        // Already on it. Everyone who asked hears the same outcome.
        done?.let(waiting::add)
        return
      }
      run = begin(done)
      val now = System.currentTimeMillis()
      set(PcState(Phase.WAKING, now, now + WAKE_LIMIT_MS, store.typicalBootMs() ?: DEFAULT_BOOT_MS))
    }
    val entry = store.log("wake", source, from, Outcome(true, "working"))
    pool.execute {
      val outcome = attempt { bringUp(context, store, run) } ?: return@execute cancelled(store, entry)
      store.amend(entry, outcome)
      finish(run, outcome) { now ->
        when {
          outcome.code == "on" || outcome.code == "already-on" -> PcState(Phase.ON, now, host = outcome.detail)
          store.hosts.isEmpty() -> PcState(Phase.UNKNOWN, now, onLan = outcome.code != "no-lan", problem = if (outcome.ok) "" else outcome.code)
          else -> PcState(Phase.OFF, now, onLan = outcome.code != "no-lan", problem = outcome.code)
        }
      }
      if (outcome.ok) check(context)
    }
  }

  private fun bringUp(context: Context, store: Store, run: Int): Outcome? {
    val mac = Wire.parseMac(store.pc.optString("mac")) ?: return Outcome(false, "not-set-up")
    val started = SystemClock.elapsedRealtime()
    try {
      Lan.wake(context, mac)
    } catch (_: Lan.NotOnLan) {
      return Outcome(false, "no-lan")
    } catch (e: IOException) {
      return Outcome(false, "send-failed", Agent.describe(e))
    }
    val agent = agent(context, store) ?: return Outcome(true, "sent")
    var again = WAKE_REPEAT_MS
    while (run == job) {
      val elapsed = SystemClock.elapsedRealtime() - started
      try {
        val answer = agent.find()
        return Outcome(true, if (elapsed < ALREADY_ON_MS) "already-on" else "on", "${answer.host}", elapsed)
      } catch (e: Agent.Silent) {
        if (elapsed > WAKE_LIMIT_MS) return Outcome(false, "no-answer", e.summary, elapsed)
      }
      if (elapsed > again) {
        again += WAKE_REPEAT_MS
        attempt { Lan.wake(context, mac); null }
      }
      Thread.sleep(POLL_MS)
    }
    return null
  }

  /** `shutdown`, `restart`, `restart-nic`, `abort` or `status`. */
  fun run(context: Context, command: String, source: String, from: String = "", done: ((Outcome) -> Unit)? = null) {
    pool.execute {
      val store = Store(context)
      val outcome = attempt { ask(context, store, command) } ?: return@execute
      if (command == "status") {
        done?.invoke(outcome)
        return@execute check(context)
      }
      if (command == "abort") {
        // When it works, the entry of the command it stopped says so
        if (!outcome.ok) store.log(command, source, from, outcome)
        done?.invoke(outcome)
        if (outcome.ok) stayOn(outcome.detail) else problem(outcome)
        return@execute
      }
      val down = command == "shutdown" || command == "restart"
      if (!outcome.ok || !down) {
        store.log(command, source, from, outcome)
        done?.invoke(outcome)
        if (!outcome.ok) problem(outcome)
        return@execute
      }
      val run: Int
      synchronized(lock) {
        run = begin(done)
        val now = System.currentTimeMillis()
        val phase = if (command == "restart") Phase.RESTARTING else Phase.STOPPING
        set(PcState(phase, now, now + outcome.ms, store.typicalBootMs() ?: DEFAULT_BOOT_MS, host = outcome.detail))
      }
      val entry = store.log(command, source, from, Outcome(true, "working"))
      val end = attempt { follow(context, store, command, outcome.ms, run) } ?: return@execute cancelled(store, entry)
      store.amend(entry, end)
      finish(run, end) { now ->
        if (end.code == "off" || end.code == "no-answer") PcState(Phase.OFF, now, problem = if (end.ok) "" else end.code)
        else PcState(Phase.ON, now, host = end.detail, problem = if (end.ok) "" else end.code)
      }
    }
  }

  /** Sends the command. For shutdown and restart, `ms` is how long the computer waits before it goes down. */
  private fun ask(context: Context, store: Store, command: String): Outcome {
    val agent = agent(context, store) ?: return Outcome(false, "no-address")
    val result = try {
      if (command == "status" && store.secret == null) return Outcome(true, "on", "${agent.find().host}", -1)
      agent.run(command)
    } catch (_: Agent.NoSecret) {
      return Outcome(false, "no-secret")
    } catch (e: Agent.WrongClock) {
      return Outcome(false, "wrong-clock", "${e.offsetS} s")
    } catch (e: Agent.Silent) {
      return if (command == "status") Outcome(true, "off") else Outcome(false, "unreachable", e.summary)
    }
    val message = result.body.optString("message")
    return when (result.status) {
      200 -> if (command == "status") Outcome(true, "on", "${result.host}", result.body.optLong("uptime_s", -1) * 1000)
        else Outcome(true, "done", "${result.host}", result.body.optLong("delay_s", 30) * 1000)
      401 -> Outcome(false, "wrong-secret", "${result.host}")
      403 -> Outcome(false, "refused", message)
      429 -> Outcome(false, "too-soon", "${result.body.optInt("retry_after_s")} s")
      else -> Outcome(false, "agent-error", "${result.status} $message".trim())
    }
  }

  /** Waits for the computer to really go down, and after a restart to come back. Null when it was cancelled. */
  private fun follow(context: Context, store: Store, command: String, delayMs: Long, run: Int): Outcome? {
    val agent = agent(context, store) ?: return Outcome(true, "done")
    val started = SystemClock.elapsedRealtime()
    var misses = 0
    var wentDown = false
    while (run == job) {
      Thread.sleep(if (SystemClock.elapsedRealtime() - started < delayMs) TICK_MS else POLL_MS)
      val elapsed = SystemClock.elapsedRealtime() - started
      if (elapsed < delayMs) continue
      val answer = try {
        agent.find()
      } catch (_: Agent.Silent) {
        null
      }
      if (answer == null) misses++ else misses = 0
      if (misses >= 2) wentDown = true
      if (wentDown && command == "shutdown") return Outcome(true, "off", "", elapsed)
      if (wentDown && answer != null) return Outcome(true, "on", "${answer.host}", elapsed)
      if (elapsed > delayMs + DOWN_LIMIT_MS) {
        return if (wentDown) Outcome(false, "no-answer", "", elapsed) else Outcome(false, "still-on", "", elapsed)
      }
    }
    return null
  }

  private fun begin(done: ((Outcome) -> Unit)?): Int {
    val replaced = waiting.toList()
    waiting.clear()
    done?.let(waiting::add)
    if (replaced.isNotEmpty()) pool.execute { replaced.forEach { it(Outcome(false, "cancelled")) } }
    return ++job
  }

  private fun cancelled(store: Store, entry: Long) {
    store.amend(entry, Outcome(true, "cancelled"))
    changed()
  }

  private fun stayOn(host: String) = synchronized(lock) {
    if (state.phase != Phase.STOPPING && state.phase != Phase.RESTARTING) return@synchronized
    begin(null)
    set(PcState(Phase.ON, host = host))
  }

  private fun problem(outcome: Outcome) = synchronized(lock) {
    if (!state.busy) set(state.copy(problem = outcome.code, problemAt = System.currentTimeMillis()))
  }

  private fun finish(run: Int, outcome: Outcome, next: (Long) -> PcState) {
    val callers = synchronized(lock) {
      if (run != job) return
      set(next(System.currentTimeMillis()))
      waiting.toList().also { waiting.clear() }
    }
    callers.forEach { it(outcome) }
  }

  /** A bug or an odd network error ends one command, not the thread that WhatsApp is waiting on. */
  private fun attempt(action: () -> Outcome?): Outcome? = try {
    action()
  } catch (e: Exception) {
    Outcome(false, "failed", Agent.describe(e))
  }
}
