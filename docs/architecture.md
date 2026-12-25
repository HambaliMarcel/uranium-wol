# Architecture

```mermaid
flowchart LR
  subgraph phone [Phone at home]
    ui[Screens] --> pc[Pc.kt]
    node[WhatsApp listener<br>Node process] -- unix socket --> pc
    notif[Notification reader] --> pc
  end
  you([You]) -- WhatsApp --> node
  pc -- magic packet, UDP --> computer[(Computer)]
  pc -- signed HTTP --> agent[Agent on the computer]
```

`Pc.kt` is the only place that knows whether the computer is on and the only one that sends anything to it. The button,
WhatsApp and the notification reader all call it, so one command runs at a time and everyone sees the same outcome.

## Where things are

| Path | |
| --- | --- |
| `src/app` | Screens, routed by file name (Expo Router) |
| `src/lib/pc-view.ts` | Turns the state into what the home screen says and draws |
| `modules/uranium-native` | Kotlin: packets, commands, settings, services. `index.web.ts` is a stand-in for the browser preview |
| `whatsapp` | The listener. Runs on Node 18 inside the app |
| `agent` | The program on the computer and its installer. See [protocol.md](protocol.md) |
| `scripts/prepare-node.js` | Fetches the Node runtime and bundles `whatsapp/`, after `npm install` |

## Waking

1. The packet goes out on every Wi-Fi and Ethernet network of the phone, to the subnet broadcast address and
   255.255.255.255, on ports 9 and 7. Three rounds within 1.3 seconds, because UDP over Wi-Fi gets lost.
2. All addresses of the computer are asked for `/time` every 2 seconds. The packet is repeated every 30 seconds.
3. The first answer means it is on. Without one, it counts as failed after 3 minutes.

The sockets are bound to the Wi-Fi network. Otherwise Android sends them over mobile data when the home internet is down.
Addresses outside the home network, such as Tailscale, take the default route.

After a shutdown the app reports "off" once the computer has failed to answer twice in a row.

## The WhatsApp listener

[Baileys](https://github.com/WhiskeySockets/Baileys) needs Node, so the app carries
[nodejs-mobile](https://github.com/nodejs-mobile/nodejs-mobile). Node can start only once per process and a crash takes
the process with it. That is why it has a process of its own, `:whatsapp`. A foreground service keeps it alive and
Android restarts it when it dies.

This Node is built without ICU. `scripts/prepare-node.js` rewrites the regular expressions that need it, and
`whatsapp/lib/runtime.js` fills the other gaps.

The listener decides who may run what. The app does the work and reports back. They exchange JSON, one object per line,
over a unix socket in the app's private folder. There is no TCP port that another app could reach.

| To the listener | |
| --- | --- |
| `config` | `rules`: command words, allowed numbers, passphrase hash, whether to react |
| `link` | `on`: someone is on the linking screen. WhatsApp is not contacted for a new link without it |
| `pair` | `phone`: asks for a pairing code |
| `unlink` | Logs out and deletes the session |
| `result` | `id`, `ok`, `text`: how a command ended |

| From the listener | |
| --- | --- |
| `state` | `state` (`starting`, `unlinked`, `connecting`, `connected`, `error`), `phone`, `qr`, `error` |
| `code` | `code` or `error` |
| `command` | `id`, `action`, `from`: an allowed command |
| `refused` | `action`, `from`, `reason`: a command that was not allowed |

A message that arrives more than two minutes late is reported and not run, so a phone that was offline does not start the
computer hours later.

## What is stored

Settings, the last 100 events and the WhatsApp session, all in the app's private storage and excluded from backups. The
passphrase is kept as a salted PBKDF2 hash. Message text is never stored.
