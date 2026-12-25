# Protocol between the app and the agent

HTTP on port 8750. Two endpoints, JSON in both directions. Anything that speaks this can stand in for
[`agent/uranium_agent.py`](../agent/uranium_agent.py), for example on Linux.

## GET /time

No signature. The app uses it to see whether the computer is on, and to sign with the computer's own clock.

```json
{ "ts": 1767600000 }
```

## POST /cmd

```json
{
  "cmd": "status",
  "ts": 1767600000,
  "nonce": "00112233445566778899aabbccddeeff",
  "sig": "645b4f5fde4716df4e49eb80a87e88cca9860eb2b6c087bd42d64426067945ed"
}
```

| Field | |
| --- | --- |
| `cmd` | `status`, `restart`, `shutdown`, `abort` or `restart-nic` |
| `ts` | Seconds since 1970, as `/time` reported them |
| `nonce` | 16 random bytes in lowercase hex, new for every request |
| `sig` | HMAC-SHA256 of `cmd\|ts\|nonce` in lowercase hex. The key is the secret as 32 raw bytes, not as hex text |

The example is signed with this key, so it doubles as a test vector:
`000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f`

`shutdown` and `restart` wait 30 seconds before they act. `abort` cancels them in that time.

## Answers

Every answer has `ok` and `message`.

| Status | Meaning | Extra fields |
| --- | --- | --- |
| 200 | Accepted | `cmd`, `uptime_s` for `status`, `delay_s` for `shutdown` and `restart` |
| 400 | Not a valid request | |
| 401 | Wrong signature | |
| 403 | Address not allowed, `ts` more than 60 s off, or `nonce` used before | `server_ts` for the last two |
| 429 | Less than 60 s after the previous command. `status` and `abort` are never held back, and `abort` ends the wait | `retry_after_s` |
| 500 | The command itself failed | `cmd` |

The agent answers private addresses and Tailscale (`100.64.0.0/10`, `fd7a:115c:a1e0::/48`) only. An address that sends
ten wrong signatures within a minute is ignored for ten minutes.

## Setup link

`install.ps1` prints a link that fills in the app: `uraniumwol://setup?d=` followed by this JSON in base64url without
padding.

```json
{
  "name": "Studio",
  "mac": "00:00:5E:00:53:AF",
  "hosts": ["192.168.0.20:8750", "100.64.0.7:8750"],
  "secret": "64 hex characters"
}
```

The app tries all `hosts` at the same time and uses the first that answers.
