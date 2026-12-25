package expo.modules.uraniumnative

/* Runs on a plain JVM, without Gradle or an Android SDK: npm run test:native */

private fun hex(bytes: ByteArray?) = bytes?.let(Wire::toHex)

private fun ip(text: String) = text.split('.').map { it.toInt().toByte() }.toByteArray()

private fun same(expected: Any?, actual: Any?, what: String) =
  check(expected == actual) { "$what: expected $expected, got $actual" }

fun main() {
  for (text in listOf("00:00:5e:00:53:af", "00-00-5E-00-53-AF", "0000.5e00.53af", " 00005e0053af ")) {
    same("00005e0053af", hex(Wire.parseMac(text)), "parseMac($text)")
  }
  for (text in listOf("", "00:00:5e:00:53", "00:00:5e:00:53:ag", "00:00:5e:00:53:af:00")) {
    same(null, hex(Wire.parseMac(text)), "parseMac($text)")
  }

  val packet = Wire.magicPacket(Wire.parseMac("010203040506")!!)
  same(102, packet.size, "packet size")
  same("ffffffffffff" + "010203040506".repeat(16), hex(packet), "packet")

  for ((address, prefix, expected) in listOf(
    Triple("192.168.1.15", 24, "192.168.1.255"),
    Triple("10.0.5.1", 20, "10.0.15.255"),
    Triple("172.16.0.9", 30, "172.16.0.11"),
    Triple("10.1.2.3", 8, "10.255.255.255"),
  )) same(hex(ip(expected)), hex(Wire.broadcast(ip(address), prefix)), "broadcast($address/$prefix)")

  for ((text, expected) in listOf(
    "192.168.1.5" to "192.168.1.5:8750",
    " http://192.168.1.5:9000/ " to "192.168.1.5:9000",
    "desktop.tail1234.ts.net" to "desktop.tail1234.ts.net:8750",
    "[fd7a:115c::1]:80" to "[fd7a:115c::1]:80",
    "[fd7a:115c::1]" to "[fd7a:115c::1]:8750",
    "" to null, "1.2.3.4:99999" to null, "https://a.b" to null, "a b" to null, "1.2.3.4:80/path" to null,
  )) same(expected, Wire.parseHost(text)?.toString(), "parseHost($text)")

  // The same vector is in agent/test_agent.py
  same(
    "6e4d159a1881d73c75c669905ac2fdf7ac7f96d559d774f256fe849d58e22bfc",
    Wire.sign(ByteArray(32) { it.toByte() }, "shutdown", 1700000000, "00112233445566778899aabbccddeeff"),
    "signature",
  )

  val response = Wire.parseResponse("HTTP/1.0 429 Too Many\r\nContent-Type: application/json\r\n\r\n{\"ok\":false}")!!
  same("429 {\"ok\":false}", "${response.status} ${response.body}", "parseResponse")
  for (raw in listOf("", "SSH-2.0-OpenSSH_9.6\r\n", "HTTP/1.1 200 OK\r\nno end")) same(null, Wire.parseResponse(raw), "parseResponse($raw)")

  println("native: all checks passed")
}
