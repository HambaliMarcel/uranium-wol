'use strict';
/*
 * Mock of the PC control listener spec (POST /cmd, GET /time), for testing the phone app.
 * It never shuts anything down; it only records the commands it accepted.
 *
 *   node scripts/mock-pc-listener.js <port> <secretHex64> [cooldownSeconds=60] [clockOffsetSeconds=0]
 *
 * Spec:
 *   POST /cmd {"cmd":"status|restart-nic|restart|shutdown|abort","ts":int,"nonce":"32hex","sig":"hex"}
 *   sig = HMAC-SHA256(secret bytes, cmd + "|" + ts + "|" + nonce). ts within +-60 s of the server clock,
 *   nonce single use, 60 s cooldown per command (status exempt).
 *   200 ok | 400 malformed | 401 bad sig | 403 bad ts or replay (with server_ts) | 429 cooldown (retry_after_s)
 *   GET /time -> {"ts": unix seconds}
 */
const http = require('http');
const crypto = require('crypto');

const port = Number(process.argv[2] || 8750);
const secretHex = process.argv[3] || '';
const cooldown = Number(process.argv[4] || 60);
const offset = Number(process.argv[5] || 0);
if (!/^[0-9a-fA-F]{64}$/.test(secretHex)) {
  console.error('usage: mock-pc-listener.js <port> <secretHex64> [cooldownSeconds] [clockOffsetSeconds]');
  process.exit(2);
}
const secret = Buffer.from(secretHex, 'hex');
const COMMANDS = ['status', 'restart-nic', 'restart', 'shutdown', 'abort'];
const nonces = new Map();
const lastRun = new Map();
const started = Date.now();
const now = () => Math.floor(Date.now() / 1000) + offset;

function send(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

http
  .createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/time') return send(res, 200, { ts: now() });
    if (req.method !== 'POST' || req.url !== '/cmd') return send(res, 404, { ok: false, message: 'not found' });
    let raw = '';
    req.on('data', (c) => {
      raw += c;
      if (raw.length > 4096) req.destroy();
    });
    req.on('end', () => {
      let b;
      try {
        b = JSON.parse(raw);
      } catch (e) {
        return send(res, 400, { ok: false, message: 'bad json' });
      }
      if (!b || !COMMANDS.includes(b.cmd) || !Number.isInteger(b.ts) || !/^[0-9a-f]{32}$/.test(String(b.nonce)) || !/^[0-9a-f]{64}$/.test(String(b.sig))) {
        return send(res, 400, { ok: false, message: 'malformed request' });
      }
      const expected = crypto.createHmac('sha256', secret).update(b.cmd + '|' + b.ts + '|' + b.nonce).digest();
      const given = Buffer.from(b.sig, 'hex');
      if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
        return send(res, 401, { ok: false, message: 'bad signature' });
      }
      const t = now();
      if (Math.abs(t - b.ts) > 60) return send(res, 403, { ok: false, message: 'timestamp out of range', server_ts: t });
      for (const [n, exp] of nonces) if (exp < t) nonces.delete(n);
      if (nonces.has(b.nonce)) return send(res, 403, { ok: false, message: 'replayed nonce', server_ts: t });
      nonces.set(b.nonce, t + 120);
      if (b.cmd !== 'status') {
        const last = lastRun.get(b.cmd) || 0;
        if (t - last < cooldown) return send(res, 429, { ok: false, message: 'cooldown', retry_after_s: cooldown - (t - last) });
        lastRun.set(b.cmd, t);
      }
      console.log(new Date().toISOString(), 'ACCEPTED', b.cmd);
      if (b.cmd === 'status') {
        return send(res, 200, { ok: true, cmd: 'status', message: 'PC hidup (mock)', uptime_s: Math.floor((Date.now() - started) / 1000), ip: '192.168.1.250' });
      }
      const msg = b.cmd === 'restart-nic' ? 'adapter restarted (mock)' : b.cmd === 'abort' ? 'aborted (mock)' : 'scheduled in 30s (mock)';
      return send(res, 200, { ok: true, cmd: b.cmd, message: msg });
    });
  })
  .listen(port, '127.0.0.1', () => console.log('mock PC listener on 127.0.0.1:' + port));
