package expo.modules.uraniumnative

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import java.io.IOException
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket

/** Reaches the home network over Wi-Fi, also while Android prefers mobile data because the home internet is down. */
internal object Lan {
  class NotOnLan : IOException("not on Wi-Fi or Ethernet")

  private val PORTS = intArrayOf(9, 7)

  /** UDP over Wi-Fi gets lost, and a few extra packets cost nothing. */
  private val ROUNDS_MS = longArrayOf(0, 250, 1000)

  @Suppress("DEPRECATION") // the replacement only reports changes, this needs the current list
  fun networks(context: Context): List<Network> {
    val manager = context.getSystemService(ConnectivityManager::class.java)
    return manager.allNetworks.filter { network ->
      val has = manager.getNetworkCapabilities(network) ?: return@filter false
      // A VPN also reports the transport below it, and broadcasts do not go through a VPN.
      !has.hasTransport(NetworkCapabilities.TRANSPORT_VPN) &&
        (has.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || has.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET))
    }
  }

  /** Blocks for a little over a second. Success means the packets left the phone, not that anything woke up. */
  fun wake(context: Context, mac: ByteArray) {
    val networks = networks(context)
    if (networks.isEmpty()) throw NotOnLan()
    val packet = Wire.magicPacket(mac)
    var sent = false
    var failure: IOException? = null
    for (pause in ROUNDS_MS) {
      Thread.sleep(pause)
      for (network in networks) {
        try {
          send(network, targets(context, network), packet)
          sent = true
        } catch (e: IOException) {
          failure = e
        }
      }
    }
    if (!sent) throw failure ?: NotOnLan()
  }

  private fun targets(context: Context, network: Network): List<InetAddress> {
    val links = context.getSystemService(ConnectivityManager::class.java).getLinkProperties(network)?.linkAddresses.orEmpty()
    val subnets = links.filter { it.address is Inet4Address }
      .map { InetAddress.getByAddress(Wire.broadcast(it.address.address, it.prefixLength)) }
    return (subnets + InetAddress.getByName("255.255.255.255")).distinct()
  }

  private fun send(network: Network, targets: List<InetAddress>, packet: ByteArray) {
    DatagramSocket().use { socket ->
      socket.broadcast = true
      bind { network.bindSocket(socket) }
      for (target in targets) for (port in PORTS) socket.send(DatagramPacket(packet, packet.size, target, port))
    }
  }

  /** Addresses at home go over Wi-Fi. Everything else takes the default route, which includes VPNs such as Tailscale. */
  fun connect(context: Context, host: Wire.Host, timeoutMs: Int): Socket {
    val address = InetAddress.getByName(host.name)
    val socket = Socket()
    try {
      if (address.isSiteLocalAddress || address.isLinkLocalAddress) {
        networks(context).firstOrNull()?.let { bind { it.bindSocket(socket) } }
      }
      socket.connect(InetSocketAddress(address, host.port), timeoutMs)
      return socket
    } catch (e: IOException) {
      socket.close()
      throw e
    }
  }

  /** A VPN set to "block connections without VPN" refuses this. The unbound socket is then the only way left. */
  private fun bind(action: () -> Unit) {
    try {
      action()
    } catch (_: IOException) {
    }
  }
}
