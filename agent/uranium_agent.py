"""Lets the Uranium WOL app shut down, restart and check this computer.

    python uranium_agent.py serve    answer the app (install.ps1 runs this at boot)
    python uranium_agent.py link     print the setup link for the phone

Python 3.10 or newer, standard library only, Windows only. The protocol is in docs/protocol.md.
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import hmac
import ipaddress
import json
import re
import secrets
import socket
import subprocess
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PORT = 8750
DELAY_S = 30  # shutdown and restart wait this long, so they can still be cancelled
WINDOW_S = 60  # how far a request's timestamp may be off
COOLDOWN_S = 60  # between commands that change something
BAD_SIGNATURES = 10  # per minute, then the address is ignored for BLOCK_S
BLOCK_S = 600
MAX_BODY = 2048
COMMANDS = ("status", "restart-nic", "restart", "shutdown", "abort")
FREE = ("status", "abort")  # no cooldown: checking and cancelling must always work

# Private networks, loopback, and the ranges Tailscale uses
ALLOWED = [ipaddress.ip_network(n) for n in (
    "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "127.0.0.0/8", "::1/128", "100.64.0.0/10", "fd7a:115c:a1e0::/48")]


def powershell(script: str, timeout: int = 60) -> str:
    result = subprocess.run(
        ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", script],
        capture_output=True, text=True, timeout=timeout, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    return result.stdout.strip()


# The wired adapter that carries the default route, or any wired adapter that is up
ADAPTER = """
$up = Get-NetAdapter -Physical | Where-Object { $_.Status -eq 'Up' -and $_.PhysicalMediaType -eq '802.3' }
$route = Get-NetRoute -DestinationPrefix 0.0.0.0/0 -ErrorAction SilentlyContinue | Sort-Object { $_.RouteMetric + $_.InterfaceMetric }
$first = $route | ForEach-Object { $i = $_.ifIndex; $up | Where-Object ifIndex -eq $i } | Select-Object -First 1
$adapter = if ($first) { $first } else { $up | Select-Object -First 1 }
"""


class Computer:
    """What the commands do on Windows."""

    def status(self) -> dict:
        uptime = powershell("[int]((Get-Date) - (Get-CimInstance Win32_OperatingSystem).LastBootUpTime).TotalSeconds")
        return {"uptime_s": int(uptime) if uptime.isdigit() else None}

    def shutdown(self) -> dict:
        return self._schedule("/s")

    def restart(self) -> dict:
        return self._schedule("/r")

    def _schedule(self, flag: str) -> dict:
        subprocess.run(["shutdown.exe", flag, "/t", str(DELAY_S), "/d", "p:0:0"], check=True, capture_output=True, timeout=30)
        return {"message": f"scheduled in {DELAY_S}s", "delay_s": DELAY_S}

    def abort(self) -> dict:
        pending = subprocess.run(["shutdown.exe", "/a"], capture_output=True, timeout=30).returncode == 0
        return {"message": "aborted" if pending else "nothing to abort"}

    def restart_nic(self) -> dict:
        # The answer has to leave before the adapter goes down
        threading.Timer(1, powershell, [ADAPTER + "$adapter | Restart-NetAdapter -Confirm:$false"]).start()
        return {"message": "restarting the network adapter"}


class Gate:
    """Decides whether a request is genuine. Knows nothing about HTTP."""

    def __init__(self, secret: bytes, clock=time.time):
        self.secret, self.clock = secret, clock
        self.lock = threading.Lock()
        self.nonces: dict[str, float] = {}
        self.bad: dict[str, list[float]] = {}
        self.blocked: dict[str, float] = {}
        self.last_action = 0.0

    def admits(self, address: str) -> bool:
        ip = ipaddress.ip_address(address.split("%")[0])
        ip = getattr(ip, "ipv4_mapped", None) or ip
        return any(ip in net for net in ALLOWED if net.version == ip.version) and self.blocked.get(address, 0) <= self.clock()

    def check(self, address: str, body: bytes) -> tuple[int, dict]:
        """Returns (200, {"cmd": ...}) for a valid request, or the error to send back."""
        try:
            request = json.loads(body)
            cmd, ts, nonce, sig = (request[key] for key in ("cmd", "ts", "nonce", "sig"))
            valid = cmd in COMMANDS and type(ts) is int and re.fullmatch("[0-9a-f]{32}", nonce) and re.fullmatch("[0-9a-f]{64}", sig)
        except (ValueError, KeyError, TypeError):
            valid = False
        if not valid:
            return 400, {"message": "malformed request"}

        now = self.clock()
        expected = hmac.new(self.secret, f"{cmd}|{ts}|{nonce}".encode(), hashlib.sha256).hexdigest()
        with self.lock:
            if not hmac.compare_digest(expected, sig):
                self._count_bad(address, now)
                return 401, {"message": "bad signature"}
            if abs(now - ts) > WINDOW_S:
                return 403, {"message": "timestamp out of range", "server_ts": int(now)}
            self.nonces = {n: t for n, t in self.nonces.items() if now - t < 2 * WINDOW_S}
            if nonce in self.nonces:
                return 403, {"message": "nonce already used", "server_ts": int(now)}
            self.nonces[nonce] = now
            if cmd == "abort":
                self.last_action = 0.0  # nothing happened after all, so the next command need not wait
            elif cmd not in FREE:
                wait = COOLDOWN_S - (now - self.last_action)
                if wait > 0:
                    return 429, {"message": "too soon", "retry_after_s": int(wait) + 1}
                self.last_action = now
        return 200, {"cmd": cmd}

    def _count_bad(self, address: str, now: float) -> None:
        recent = [t for t in self.bad.get(address, []) if now - t < 60] + [now]
        self.bad = {a: times for a, times in self.bad.items() if now - times[-1] < 60}
        self.bad[address] = recent
        if len(recent) >= BAD_SIGNATURES:
            self.blocked = {a: until for a, until in self.blocked.items() if until > now}
            self.blocked[address] = now + BLOCK_S


def make_server(gate: Gate, computer, log, address=("0.0.0.0", PORT)) -> ThreadingHTTPServer:
    class Handler(BaseHTTPRequestHandler):
        timeout = 10  # a client that stops talking does not keep its thread
        server_version, sys_version = "uranium-agent", ""

        def log_message(self, *args):
            pass

        def reply(self, status: int, body: dict):
            data = json.dumps(body).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):
            if not gate.admits(self.client_address[0]):
                return self.reply(403, {"ok": False, "message": "forbidden"})
            if self.path != "/time":
                return self.reply(404, {"ok": False, "message": "not found"})
            self.reply(200, {"ts": int(gate.clock())})

        def do_POST(self):
            source = self.client_address[0]
            if not gate.admits(source):
                return self.reply(403, {"ok": False, "message": "forbidden"})
            if self.path != "/cmd":
                return self.reply(404, {"ok": False, "message": "not found"})
            length = self.headers.get("Content-Length", "")
            size = int(length) if length.isdigit() else 0
            status, body = gate.check(source, self.rfile.read(size)) if 0 < size <= MAX_BODY else (400, {"message": "malformed request"})
            if status == 200:
                try:
                    body |= {"message": "ok"} | getattr(computer, body["cmd"].replace("-", "_"))()
                except (OSError, subprocess.SubprocessError) as error:
                    status, body = 500, {"cmd": body["cmd"], "message": type(error).__name__}
            log(f"{source} {status} {body.get('cmd', '-')} {body['message']}")
            self.reply(status, {"ok": status == 200, **body})

    class Server(ThreadingHTTPServer):
        daemon_threads = True

        def handle_error(self, request, client_address):
            pass  # dropped connections are not worth a traceback

    return Server(address, Handler)


def setup_link(secret: bytes) -> str:
    found = json.loads(powershell(ADAPTER + """
$ips = Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.AddressState -eq 'Preferred' -and $_.IPAddress -notmatch '^(127|169\\.254)\\.' -and $_.InterfaceAlias -notmatch 'vEthernet|Local Area Connection\\*' }
@{ mac = $adapter.MacAddress; ips = @($ips | Sort-Object { $_.InterfaceAlias -eq 'Tailscale' } | ForEach-Object IPAddress) } | ConvertTo-Json"""))
    if not found["mac"]:
        raise SystemExit("No wired network adapter is up. Wake-on-LAN needs one.")
    data = {"name": socket.gethostname().title(), "mac": found["mac"].replace("-", ":"),
            "hosts": [f"{ip}:{PORT}" for ip in found["ips"]], "secret": secret.hex()}
    return "uraniumwol://setup?d=" + base64.urlsafe_b64encode(json.dumps(data, separators=(",", ":")).encode()).decode().rstrip("=")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("action", choices=("serve", "link"))
    parser.add_argument("--dir", type=Path, default=Path(__file__).resolve().parent, help="folder with agent.secret and agent.log")
    args = parser.parse_args()

    path = args.dir / "agent.secret"
    if not path.exists():
        path.write_text(secrets.token_hex(32))
    secret = bytes.fromhex(path.read_text().strip())
    if args.action == "link":
        return print(setup_link(secret))

    def log(line: str) -> None:
        file = args.dir / "agent.log"
        if file.exists() and file.stat().st_size > 1_000_000:
            file.replace(file.with_suffix(".old.log"))
        with file.open("a", encoding="utf-8") as out:
            out.write(time.strftime("%Y-%m-%dT%H:%M:%S ") + line + "\n")

    log(f"listening on port {PORT}")
    make_server(Gate(secret), Computer(), log).serve_forever()


if __name__ == "__main__":
    main()
