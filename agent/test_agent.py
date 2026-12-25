import hashlib
import hmac
import http.client
import json
import socket
import threading
import unittest

from uranium_agent import BAD_SIGNATURES, BLOCK_S, COOLDOWN_S, Gate, make_server

SECRET = bytes(range(32))
PHONE = "192.168.1.20"


def sign(cmd, ts, nonce, secret=SECRET):
    return hmac.new(secret, f"{cmd}|{ts}|{nonce}".encode(), hashlib.sha256).hexdigest()


def request(cmd="status", ts=1000, nonce="0" * 32, **change):
    return json.dumps({"cmd": cmd, "ts": ts, "nonce": nonce, "sig": sign(cmd, ts, nonce)} | change).encode()


class GateTest(unittest.TestCase):
    def setUp(self):
        self.now = 1000.0
        self.gate = Gate(SECRET, clock=lambda: self.now)

    def status(self, body, address=PHONE):
        return self.gate.check(address, body)[0]

    def test_signature_matches_the_app(self):
        # The same vector is in modules/uranium-native/android/src/test/WireTest.kt
        self.assertEqual(sign("shutdown", 1700000000, "00112233445566778899aabbccddeeff"),
                         "6e4d159a1881d73c75c669905ac2fdf7ac7f96d559d774f256fe849d58e22bfc")

    def test_valid_request(self):
        self.assertEqual(self.gate.check(PHONE, request()), (200, {"cmd": "status"}))

    def test_malformed(self):
        for body in (b"", b"[]", b"null", b'"x"', b"{}", b"\xff", request(cmd="format"), request(ts="1000"), request(ts=True),
                     request(nonce="short"), request(nonce=5), request(sig=None)):
            self.assertEqual(self.status(body), 400, body)

    def test_changed_command(self):
        body = json.loads(request("status"))
        body["cmd"] = "shutdown"
        self.assertEqual(self.status(json.dumps(body).encode()), 401)

    def test_old_and_future_requests(self):
        self.assertEqual(self.status(request(ts=939)), 403)
        self.assertEqual(self.status(request(ts=1061)), 403)

    def test_replay(self):
        self.assertEqual(self.status(request()), 200)
        self.assertEqual(self.status(request()), 403)

    def test_cooldown_spares_status(self):
        self.assertEqual(self.status(request("restart", nonce="1" * 32)), 200)
        self.assertEqual(self.status(request("shutdown", nonce="2" * 32)), 429)
        self.assertEqual(self.status(request("status", nonce="3" * 32)), 200)
        self.assertEqual(self.status(request("shutdown", nonce="4" * 32)), 429)
        self.now += COOLDOWN_S
        self.assertEqual(self.status(request("shutdown", ts=int(self.now), nonce="5" * 32)), 200)

    def test_abort_ends_the_cooldown(self):
        self.assertEqual(self.status(request("shutdown", nonce="1" * 32)), 200)
        self.assertEqual(self.status(request("abort", nonce="2" * 32)), 200)
        self.assertEqual(self.status(request("shutdown", nonce="3" * 32)), 200)
        self.assertEqual(self.status(request("shutdown", nonce="4" * 32)), 429)

    def test_guessing_blocks_the_address(self):
        for _ in range(BAD_SIGNATURES):
            self.assertEqual(self.status(request(sig="0" * 64)), 401)
        self.assertFalse(self.gate.admits(PHONE))
        self.assertTrue(self.gate.admits("192.168.1.21"))
        self.now += BLOCK_S
        self.assertTrue(self.gate.admits(PHONE))

    def test_only_private_networks(self):
        for address in ("192.168.1.2", "10.1.2.3", "100.100.1.1", "127.0.0.1", "::1", "::ffff:192.168.1.2", "fd7a:115c:a1e0::5"):
            self.assertTrue(self.gate.admits(address), address)
        for address in ("8.8.8.8", "100.128.0.1", "::ffff:8.8.8.8", "2001:db8::1"):
            self.assertFalse(self.gate.admits(address), address)


class ServerTest(unittest.TestCase):
    def setUp(self):
        self.log = []
        computer = type("Fake", (), {
            "status": lambda self: {"uptime_s": 5}, "shutdown": lambda self: {"message": "scheduled in 30s", "delay_s": 30},
            "restart": lambda self: (_ for _ in ()).throw(OSError("secret path"))})()
        self.gate = Gate(SECRET, clock=lambda: 1000)
        self.server = make_server(self.gate, computer, self.log.append, ("127.0.0.1", 0))
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def call(self, method, path, body=None):
        connection = http.client.HTTPConnection(*self.server.server_address, timeout=5)
        connection.request(method, path, body)
        response = connection.getresponse()
        return response.status, json.loads(response.read())

    def test_time_and_status(self):
        self.assertEqual(self.call("GET", "/time"), (200, {"ts": 1000}))
        self.assertEqual(self.call("POST", "/cmd", request()), (200, {"ok": True, "cmd": "status", "message": "ok", "uptime_s": 5}))

    def test_shutdown_says_how_long_it_waits(self):
        self.assertEqual(self.call("POST", "/cmd", request("shutdown"))[1]["delay_s"], 30)

    def test_errors_do_not_leak_details(self):
        status, body = self.call("POST", "/cmd", request("restart"))
        self.assertEqual((status, body["message"]), (500, "OSError"))

    def test_odd_requests(self):
        self.assertEqual(self.call("GET", "/")[0], 404)
        self.assertEqual(self.call("POST", "/time", b"{}")[0], 404)
        self.assertEqual(self.call("POST", "/cmd", b"x" * 5000)[0], 400)
        self.assertEqual(self.call("POST", "/cmd")[0], 400)

    def test_a_silent_client_does_not_hold_up_others(self):
        with socket.create_connection(self.server.server_address) as idle:
            idle.sendall(b"POST /cmd HTTP/1.1\r\nContent-Length: 100\r\n\r\n")
            self.assertEqual(self.call("GET", "/time")[0], 200)

    def test_the_log_never_has_signatures(self):
        self.call("POST", "/cmd", request())
        self.assertNotIn(sign("status", 1000, "0" * 32), "".join(self.log))


if __name__ == "__main__":
    unittest.main()
