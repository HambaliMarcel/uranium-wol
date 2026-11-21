package expo.modules.uraniumnative

import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress

object WolSender {
  private val PORTS = intArrayOf(9, 7)

  /** "B0:82:E2:08:7C:96", "b0-82-e2-08-7c-96", "b082e2087c96" -> 6 bytes, or null if invalid. */
  fun parseMac(mac: String): ByteArray? {
    val hex = mac.filter { it.isDigit() || it.lowercaseChar() in 'a'..'f' }
    if (hex.length != 12) return null
    return ByteArray(6) { i -> hex.substring(i * 2, i * 2 + 2).toInt(16).toByte() }
  }

  fun buildMagicPacket(macBytes: ByteArray): ByteArray {
    val packet = ByteArray(6 + 16 * 6)
    for (i in 0 until 6) packet[i] = 0xFF.toByte()
    for (i in 0 until 16) System.arraycopy(macBytes, 0, packet, 6 + i * 6, 6)
    return packet
  }

  /**
   * Sends the magic packet to every target on ports 9 and 7.
   * Returns how many datagrams were sent; throws if none could be sent.
   * Blocking: call from a background thread.
   */
  fun send(mac: String, targets: List<String>): Int {
    val macBytes = parseMac(mac) ?: throw IllegalArgumentException("MAC address tidak valid: $mac")
    val payload = buildMagicPacket(macBytes)
    var sent = 0
    var lastError: Exception? = null
    DatagramSocket().use { socket ->
      socket.broadcast = true
      for (target in targets) {
        val host = target.trim()
        if (host.isEmpty()) continue
        try {
          val addr = InetAddress.getByName(host)
          for (port in PORTS) {
            socket.send(DatagramPacket(payload, payload.size, addr, port))
            sent++
          }
        } catch (e: Exception) {
          lastError = e
        }
      }
    }
    if (sent == 0) throw (lastError ?: IllegalStateException("Tidak ada target broadcast"))
    return sent
  }
}
