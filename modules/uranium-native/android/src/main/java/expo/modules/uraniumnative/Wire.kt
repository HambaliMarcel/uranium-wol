package expo.modules.uraniumnative

import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/** The bytes this app puts on the network. No Android classes here, so it runs in plain JVM tests. */
internal object Wire {
  const val DEFAULT_PORT = 8750

  fun toHex(bytes: ByteArray): String = bytes.joinToString("") { "%02x".format(it) }

  fun fromHex(hex: String): ByteArray? =
    if (hex.length % 2 != 0 || hex.any { it.digitToIntOrNull(16) == null }) null
    else ByteArray(hex.length / 2) { hex.substring(it * 2, it * 2 + 2).toInt(16).toByte() }

  /** Accepts colons, dashes, dots and spaces between the digits, or nothing. */
  fun parseMac(text: String): ByteArray? = fromHex(text.filterNot { it in ":-. " })?.takeIf { it.size == 6 }

  fun magicPacket(mac: ByteArray): ByteArray = ByteArray(6) { 0xFF.toByte() } + ByteArray(16 * 6) { mac[it % 6] }

  /** 192.168.1.15 with prefix 24 becomes 192.168.1.255. */
  fun broadcast(address: ByteArray, prefix: Int): ByteArray = ByteArray(4) { i ->
    val hostBits = ((i + 1) * 8 - prefix).coerceIn(0, 8)
    (address[i].toInt() or ((1 shl hostBits) - 1)).toByte()
  }

  data class Host(val name: String, val port: Int) {
    override fun toString() = if (':' in name) "[$name]:$port" else "$name:$port"
  }

  private val HOST = Regex("""(?:http://)?(\[[0-9a-fA-F:]+]|[A-Za-z0-9._-]+)(?::(\d{1,5}))?/?""")

  /** `192.168.1.5`, `desktop.local:9000`, `[fd7a::1]`, with or without `http://`. */
  fun parseHost(text: String): Host? {
    val (name, port) = HOST.matchEntire(text.trim())?.destructured ?: return null
    val number = if (port.isEmpty()) DEFAULT_PORT else port.toInt()
    return if (number in 1..65535) Host(name.trim('[', ']'), number) else null
  }

  /** What the agent on the computer checks. See docs/protocol.md. */
  fun sign(secret: ByteArray, command: String, timestamp: Long, nonce: String): String {
    val hmac = Mac.getInstance("HmacSHA256").apply { init(SecretKeySpec(secret, "HmacSHA256")) }
    return toHex(hmac.doFinal("$command|$timestamp|$nonce".toByteArray()))
  }

  class Response(val status: Int, val body: String)

  fun parseResponse(raw: String): Response? {
    val status = Regex("""^HTTP/1\.[01] (\d{3})""").find(raw)?.groupValues?.get(1)?.toInt() ?: return null
    val body = raw.indexOf("\r\n\r\n").takeIf { it >= 0 } ?: return null
    return Response(status, raw.substring(body + 4))
  }
}
