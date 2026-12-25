# Uranium WOL

Turn on a computer at home from anywhere, with an Android phone that stays there.

A Wake-on-LAN packet only works inside the home network. This app sends it from a phone on the Wi-Fi, when someone there
presses the button or when you send that phone `/wake` on WhatsApp. It needs no cloud service and no open port on the
router.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/screens-dark.png">
    <img src="docs/images/screens-light.png" alt="The home screen while the computer is off, starting and on, and the WhatsApp settings" width="100%">
  </picture>
</p>

- Says "On" only after the computer answered, and how long it took.
- Restarts and shuts down a Windows computer, with 30 seconds to cancel.
- Reacts in the chat when a command is done, and says what went wrong when it is not.
- The button works without internet.
- English and Indonesian, light and dark, following the phone.

## Set up

You need an Android phone (version 8 or newer, 64-bit) that stays at home, and a computer with a wired network card.

### 1. Let the computer wake up

- In the BIOS, turn on Wake-on-LAN. Some boards call it "Power on by PCI-E". Turn ErP off.
- In Windows, open the network card in Device Manager and allow magic packets to wake the computer.
- Turn off Fast Startup in the power options of Windows.

### 2. Install the agent on the computer

Optional, and Windows only. Without it the app can still wake any computer, but it cannot see whether it is on, restart
it or shut it down.

It needs Python for all users. In PowerShell, as administrator:

```powershell
winget install Python.Python.3.13 --scope machine
powershell -ExecutionPolicy Bypass -File agent\install.ps1
```

It prints a setup link. Run it again whenever you need the link or a newer version of the agent.

### 3. Install the app

There is no store version. With the [Android SDK](https://docs.expo.dev/get-started/set-up-your-environment/) and the
phone connected over USB:

```sh
npm install
npx expo run:android --variant release
```

Or build an APK with [EAS](https://docs.expo.dev/build/setup/): remove `owner` and `extra.eas` from `app.json`, then run
`npx eas-cli build -p android --profile preview`.

### 4. Connect the two

Tap **Set up** in the app, then **Paste the setup link**. Without the agent, type the MAC address of the network card.

### 5. Link WhatsApp

Optional. Open **Settings > WhatsApp** and link an account with a code or a QR code.

> [!WARNING]
> This uses an unofficial client. WhatsApp can block accounts that do, so use a number you can afford to lose.

| Message | What it does | Who can use it |
| --- | --- | --- |
| `/wake` | Turns the computer on | Everyone, or only the numbers you list |
| `/status` | Tells whether it is on and since when | The linked account and the numbers you list |
| `/restart passphrase` | Restarts it | Who may use `/wake` and knows the passphrase |
| `/shutdown passphrase` | Turns it off | Who may use `/wake` and knows the passphrase |

You can change the words. If you would rather not link an account, the app can read WhatsApp notifications instead, but
then it can only wake the computer.

## Good to know

- One computer per phone.
- Some routers do not pass traffic from wired to wireless devices. Waking still works, but the computer seems to be off.
  Add its Wi-Fi or [Tailscale](https://tailscale.com) address in the app.
- Phones like to stop apps in the background. The app asks for the two permissions that prevent it. Some brands have an
  extra switch, see [dontkillmyapp.com](https://dontkillmyapp.com).
- [SECURITY.md](SECURITY.md) lists what is protected and what is not.

## Development

```sh
npm run preview     # the screens in a browser, with a pretend phone
npm run lint
npm run typecheck
npm test            # app, WhatsApp listener and agent, needs Python
npm run test:native # packets and signatures, needs kotlinc
```

The preview takes a scene: `?scene=off`, `waking`, `on`, `failed` and [a few more](modules/uranium-native/index.web.ts).

[Architecture](docs/architecture.md), [protocol](docs/protocol.md) and [design](docs/DESIGN.md) are in `docs`.

## License

[MIT](LICENSE). What the app is built with is in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
