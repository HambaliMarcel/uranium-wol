# Security

Please report a vulnerability through **Security > Report a vulnerability** on GitHub, not in a public issue. Only the
latest version gets fixes.

## How the computer is protected

- The agent runs a command only if it is signed with the 256-bit secret, is less than a minute old and was not seen
  before. It answers private and Tailscale addresses only.
- The agent runs as SYSTEM. The installer puts it in a folder that only administrators can open, and refuses a Python
  that other programs of the user could replace.
- In a chat, restart and turn off always need the passphrase. Five wrong ones lock the sender out for 15 minutes, and
  every further miss doubles that, up to a day.
- The sender is checked by phone number. The display name is ignored, because senders choose it themselves.

## Known limits

- The connection to the agent is not encrypted. Someone on the same network can see that a command was sent, and can fake
  the answer that the computer is on or off. They cannot forge or repeat a command.
- Whoever holds the unlocked phone can turn the computer on and off.
- The passphrase stays readable in the chat it was sent in. Do not reuse one that opens something else.
- A notification does not prove who sent it, so reading notifications can only turn the computer on. You have to allow it
  first.
- The WhatsApp listener runs on Node 18, which no longer gets fixes. nodejs-mobile has nothing newer. It only talks to
  WhatsApp's servers, and to GitHub when it connects, to look up the current protocol version.
- Linking an account uses an unofficial client, which is against WhatsApp's terms. Accounts can be blocked.

The setup link contains the secret. To replace the secret, run `install.ps1 -Uninstall`, then `install.ps1` again.
