'use strict';
/*
 * Uranium WOL - Node side (runs inside the Android app via nodejs-mobile, Node 18, or on desktop Node >= 18 for testing).
 *
 * argv[2] = data dir (auth, config, log), argv[3] = http port (default 18734), argv[4] = access token.
 * Listens for WhatsApp messages with Baileys (linked device) and sends a Wake-on-LAN magic packet
 * when a message contains the trigger text. Message text is never stored or logged.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const dgram = require('dgram');
const crypto = require('node:crypto');

// Node 18 has no globalThis.crypto; Baileys needs it.
if (!globalThis.crypto) globalThis.crypto = require('node:crypto').webcrypto;

// nodejs-mobile is built without ICU, so `new TextDecoder(enc, { fatal: true })` throws
// (whatsapp-rust-bridge does exactly that). Wrap TextDecoder so the `fatal` option is ignored.
(function patchTextDecoder() {
  const Native = globalThis.TextDecoder;
  if (!Native) return;
  class SafeTextDecoder {
    constructor(encoding, options) {
      try {
        this._d = new Native(encoding, options);
      } catch (e) {
        const rest = Object.assign({}, options);
        delete rest.fatal;
        this._d = new Native(encoding, rest);
      }
    }
    get encoding() {
      return this._d.encoding;
    }
    get fatal() {
      return false;
    }
    get ignoreBOM() {
      return this._d.ignoreBOM;
    }
    decode(input, options) {
      return this._d.decode(input, options);
    }
  }
  globalThis.TextDecoder = SafeTextDecoder;
  try {
    require('util').TextDecoder = SafeTextDecoder;
    require('module').syncBuiltinESMExports();
  } catch (e) {
    /* ignore */
  }
})();

const DATA_DIR = process.argv[2] || path.join(__dirname, 'data');
const PORT = Number(process.argv[3] || 18734);
const TOKEN = process.argv[4] || '';
fs.mkdirSync(DATA_DIR, { recursive: true });

const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const LOG_FILE = path.join(DATA_DIR, 'log.json');
const AUTH_DIR = path.join(DATA_DIR, 'auth');
const COOLDOWN_MS = 15000;
const MAX_AGE_SEC = 120;
const MAX_LOG = 30;

const DEFAULT_CONFIG = {
  mac: 'B0:82:E2:08:7C:96',
  targets: '255.255.255.255,192.168.1.255',
  trigger: '/nyalain-pc-uranium',
  sender: '',
  pcUrls: 'http://192.168.1.250:8750',
  pcSecret: '',
  shutdownPass: '',
  triggerShutdown: '/matiin-pc-uranium',
  triggerRestart: '/restart-pc-uranium',
};

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    return fallback;
  }
}

let config = Object.assign({}, DEFAULT_CONFIG, readJson(CONFIG_FILE, {}));
let logEntries = readJson(LOG_FILE, []);
if (!Array.isArray(logEntries)) logEntries = [];

function saveConfig(next) {
  const str = (v, d) => (v === undefined || v === null ? d : String(v).trim());
  const secretIn = str(next.pcSecret, '');
  if (secretIn && !/^[0-9a-fA-F]{64}$/.test(secretIn)) throw new Error('Secret harus 64 karakter hex');
  config = {
    mac: str(next.mac, config.mac),
    targets: str(next.targets, config.targets),
    trigger: str(next.trigger, config.trigger),
    sender: str(next.sender, config.sender),
    pcUrls: str(next.pcUrls, config.pcUrls),
    triggerShutdown: str(next.triggerShutdown, config.triggerShutdown),
    triggerRestart: str(next.triggerRestart, config.triggerRestart),
    // secrets are only replaced when a new non-empty value is sent
    pcSecret: secretIn || config.pcSecret,
    shutdownPass: str(next.shutdownPass, '') || config.shutdownPass,
  };
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(config));
}

function publicConfig() {
  const { pcSecret, shutdownPass, ...rest } = config;
  return Object.assign({}, rest, { pcSecretSet: !!pcSecret, shutdownPassSet: !!shutdownPass });
}

function addLog(source, message, ok) {
  logEntries.unshift({ t: Date.now(), source, message, ok });
  if (logEntries.length > MAX_LOG) logEntries.length = MAX_LOG;
  try {
    fs.writeFileSync(LOG_FILE, JSON.stringify(logEntries));
  } catch (e) {
    /* ignore */
  }
}

// ---------------------------------------------------------------- Wake-on-LAN

function parseMac(mac) {
  const hex = String(mac).replace(/[^0-9a-fA-F]/g, '');
  if (hex.length !== 12) return null;
  return Buffer.from(hex, 'hex');
}

function buildMagicPacket(macBytes) {
  return Buffer.concat([Buffer.alloc(6, 0xff), ...Array.from({ length: 16 }, () => macBytes)]);
}

function sendMagicPacket(cfg) {
  return new Promise((resolve, reject) => {
    const macBytes = parseMac(cfg.mac);
    if (!macBytes) return reject(new Error('MAC address tidak valid: ' + cfg.mac));
    const targets = String(cfg.targets)
      .split(/[,;\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (targets.length === 0) return reject(new Error('Tidak ada alamat broadcast'));
    const payload = buildMagicPacket(macBytes);
    const ports = [9, 7];
    const socket = dgram.createSocket('udp4');
    let pending = targets.length * ports.length;
    let sent = 0;
    let lastErr = null;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      try {
        socket.close();
      } catch (e) {
        /* ignore */
      }
      if (sent > 0) resolve(sent);
      else reject(lastErr || new Error('Gagal kirim'));
    };
    socket.on('error', (err) => {
      lastErr = err;
      finish();
    });
    socket.bind(0, () => {
      try {
        socket.setBroadcast(true);
      } catch (e) {
        lastErr = e;
      }
      for (const host of targets) {
        for (const port of ports) {
          socket.send(payload, port, host, (err) => {
            if (err) lastErr = err;
            else sent++;
            if (--pending === 0) finish();
          });
        }
      }
    });
  });
}

// ------------------------------------------------------------- PC control (HMAC)

function httpJson(method, baseUrl, pathname, body, timeoutMs) {
  return new Promise((resolve, reject) => {
    const m = /^http:\/\/([^\/:]+)(?::(\d+))?\/?$/.exec(String(baseUrl).trim());
    if (!m) return reject(new Error('URL PC tidak valid: ' + baseUrl));
    const data = body ? JSON.stringify(body) : null;
    const headers = data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {};
    const req = http.request({ method, hostname: m[1], port: m[2] ? Number(m[2]) : 80, path: pathname, headers, timeout: timeoutMs }, (res) => {
      let raw = '';
      res.on('data', (c) => {
        raw += c;
        if (raw.length > 20000) req.destroy(new Error('response too large'));
      });
      res.on('end', () => {
        let json = null;
        try {
          json = JSON.parse(raw);
        } catch (e) {
          /* not json */
        }
        resolve({ status: res.statusCode, json, raw });
      });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

const PC_COMMANDS = ['status', 'restart-nic', 'restart', 'shutdown', 'abort'];

function describePcResult(status, json) {
  const msg = json && json.message ? String(json.message) : '';
  if (status === 200) return msg || 'OK';
  if (status === 401) return 'Secret salah (nggak cocok sama PC)';
  if (status === 403) return 'Ditolak PC: jam HP/PC beda jauh atau permintaan diulang' + (json && json.server_ts ? ' (jam PC ' + json.server_ts + ')' : '');
  if (status === 429) return 'Tunggu dulu' + (json && json.retry_after_s ? ' ' + json.retry_after_s + ' detik' : '') + ' sebelum perintah berikutnya';
  return 'PC membalas ' + status + (msg ? ': ' + msg : '');
}

async function pcCommand(cmd) {
  if (!PC_COMMANDS.includes(cmd)) throw new Error('Perintah tidak dikenal: ' + cmd);
  if (!/^[0-9a-fA-F]{64}$/.test(config.pcSecret || '')) throw new Error('Secret PC belum diatur (Pengaturan)');
  const urls = String(config.pcUrls || '')
    .split(/[,;\s]+/)
    .map((u) => u.trim())
    .filter(Boolean);
  if (urls.length === 0) throw new Error('Alamat PC belum diatur (Pengaturan)');
  let lastErr = null;
  for (const base of urls) {
    try {
      // Use the PC's own clock so a drifting phone clock never breaks the +-60 s window.
      const t = await httpJson('GET', base, '/time', null, 3000);
      const ts = t.json && Number.isInteger(t.json.ts) ? t.json.ts : Math.floor(Date.now() / 1000);
      const nonce = crypto.randomBytes(16).toString('hex');
      const sig = crypto
        .createHmac('sha256', Buffer.from(config.pcSecret, 'hex'))
        .update(cmd + '|' + ts + '|' + nonce)
        .digest('hex');
      const r = await httpJson('POST', base, '/cmd', { cmd, ts, nonce, sig }, 8000);
      return {
        ok: r.status === 200 && !(r.json && r.json.ok === false),
        status: r.status,
        message: describePcResult(r.status, r.json),
        body: r.json || {},
        url: base,
      };
    } catch (e) {
      lastErr = e;
    }
  }
  throw new Error('PC tidak terjangkau: ' + (lastErr && lastErr.message));
}

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

// ------------------------------------------------------------------ WhatsApp

let B = null;
let sock = null;
let state = 'starting'; // starting | connecting | need-link | connected | error
let lastQr = null;
let pairingCode = null;
let me = null;
let lastError = null;
let reconnectTimer = null;
let reconnectDelay = 2000;
let starting = false;
let lastTrigger = 0;
let lastControl = 0;
const seen = new Set();

function msgTimestampSec(ts) {
  if (ts == null) return 0;
  if (typeof ts === 'number') return ts;
  if (typeof ts === 'object') {
    if (typeof ts.toNumber === 'function') return ts.toNumber();
    if (typeof ts.low === 'number') return ts.low;
  }
  return Number(ts) || 0;
}

function matchesSender(m) {
  const want = String(config.sender || '').trim();
  if (!want) return true;
  const digits = want.replace(/\D/g, '');
  const hay = [m.key && m.key.remoteJid, m.key && m.key.participant, m.key && m.key.remoteJidAlt, m.key && m.key.participantAlt, m.pushName]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return (digits.length >= 6 && hay.includes(digits)) || hay.includes(want.toLowerCase());
}

function messageText(m) {
  const content = B && B.normalizeMessageContent ? B.normalizeMessageContent(m.message) : m.message;
  if (!content) return '';
  return (
    content.conversation ||
    (content.extendedTextMessage && content.extendedTextMessage.text) ||
    (content.imageMessage && content.imageMessage.caption) ||
    (content.videoMessage && content.videoMessage.caption) ||
    ''
  );
}

const CONTROL_COOLDOWN_MS = process.env.UWOL_TEST === '1' ? 300 : 60000;

function parseControl(text) {
  const lower = String(text || '').toLowerCase();
  for (const pair of [['triggerShutdown', 'shutdown'], ['triggerRestart', 'restart']]) {
    const t = String(config[pair[0]] || '').trim().toLowerCase();
    if (!t) continue;
    const idx = lower.indexOf(t);
    if (idx < 0) continue;
    const rest = String(text).slice(idx + t.length).trim().split(/\s+/)[0] || '';
    return { cmd: pair[1], pass: rest };
  }
  return null;
}

function handleMessages(messages, type) {
  if (type !== 'notify') return; // ignore history / appended messages
  for (const m of messages) {
    try {
      if (!m || !m.message || !m.key || !m.key.id) continue;
      if (seen.has(m.key.id)) continue;
      seen.add(m.key.id);
      if (seen.size > 500) seen.delete(seen.values().next().value);

      const ts = msgTimestampSec(m.messageTimestamp);
      if (ts && Date.now() / 1000 - ts > MAX_AGE_SEC) continue;

      const rawText = messageText(m);

      // Shutdown / restart: needs "<trigger> <passphrase>". The text itself is never stored or logged.
      const ctl = parseControl(rawText);
      if (ctl) {
        if (!matchesSender(m)) continue;
        const nowC = Date.now();
        if (nowC - lastControl < CONTROL_COOLDOWN_MS) continue;
        lastControl = nowC;
        if (!config.shutdownPass) {
          addLog('WhatsApp', 'Perintah ' + ctl.cmd + ' ditolak: passphrase belum diatur di app', false);
        } else if (!safeEqual(ctl.pass, config.shutdownPass)) {
          addLog('WhatsApp', 'Perintah ' + ctl.cmd + ' ditolak: passphrase salah', false);
        } else {
          pcCommand(ctl.cmd).then(
            (r) => addLog('WhatsApp', ctl.cmd + ': ' + r.message, r.ok),
            (e) => addLog('WhatsApp', ctl.cmd + ' gagal: ' + (e && e.message), false)
          );
        }
        continue;
      }

      const trigger = String(config.trigger || '').trim().toLowerCase();
      if (!trigger) continue;
      const text = rawText.toLowerCase();
      if (!text.includes(trigger)) continue;
      if (!matchesSender(m)) continue;

      const now = Date.now();
      if (now - lastTrigger < COOLDOWN_MS) continue;
      lastTrigger = now;

      const who = m.key.fromMe ? 'akun ini sendiri' : m.pushName || 'chat';
      sendMagicPacket(config).then(
        (n) => addLog('WhatsApp', 'Magic packet terkirim (' + n + ' paket), dari ' + who, true),
        (e) => addLog('WhatsApp', 'Gagal kirim: ' + (e && e.message), false)
      );
    } catch (e) {
      addLog('WhatsApp', 'Error baca pesan: ' + (e && e.message), false);
    }
  }
}

function scheduleReconnect(delay) {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    startSocket();
  }, delay);
}

function teardownSocket() {
  const old = sock;
  sock = null;
  if (!old) return;
  try {
    old.ev.removeAllListeners('connection.update');
    old.ev.removeAllListeners('messages.upsert');
    old.ev.removeAllListeners('creds.update');
  } catch (e) {
    /* ignore */
  }
  try {
    old.end(undefined);
  } catch (e) {
    /* ignore */
  }
}

function wipeAuth() {
  try {
    fs.rmSync(AUTH_DIR, { recursive: true, force: true });
  } catch (e) {
    /* ignore */
  }
}

async function startSocket() {
  if (starting) return;
  starting = true;
  try {
    if (!B) B = await import('@whiskeysockets/baileys');
    const makeWASocket = (B.default && B.default.default) || B.default || B.makeWASocket;
    const pino = require('pino');
    const { state: authState, saveCreds } = await B.useMultiFileAuthState(AUTH_DIR);

    let version;
    try {
      version = (await B.fetchLatestBaileysVersion()).version;
    } catch (e) {
      /* fall back to the version bundled with Baileys */
    }

    teardownSocket();
    state = 'connecting';
    lastQr = null;

    const s = makeWASocket({
      auth: authState,
      version,
      logger: pino({ level: 'silent' }),
      browser: B.Browsers.ubuntu('Chrome'),
      syncFullHistory: false,
      shouldSyncHistoryMessage: () => false,
      markOnlineOnConnect: false,
      generateHighQualityLinkPreview: false,
    });
    sock = s;

    s.ev.on('creds.update', saveCreds);
    s.ev.on('messages.upsert', ({ messages, type }) => handleMessages(messages, type));
    s.ev.on('connection.update', (u) => {
      if (s !== sock) return;
      if (u.qr) {
        lastQr = u.qr;
        if (!authState.creds.registered) state = 'need-link';
      }
      if (u.connection === 'open') {
        state = 'connected';
        lastQr = null;
        pairingCode = null;
        lastError = null;
        reconnectDelay = 2000;
        me = (s.user && s.user.id) || null;
        addLog('WhatsApp', 'Tersambung ke WhatsApp', true);
      }
      if (u.connection === 'close') {
        const err = u.lastDisconnect && u.lastDisconnect.error;
        const code = err && err.output && err.output.statusCode;
        lastError = (err && err.message) || null;
        if (code === B.DisconnectReason.loggedOut) {
          addLog('WhatsApp', 'WhatsApp memutus perangkat ini (logged out). Hubungkan lagi.', false);
          teardownSocket();
          wipeAuth();
          me = null;
          state = 'connecting';
          scheduleReconnect(1000);
        } else if (code === B.DisconnectReason.restartRequired) {
          teardownSocket();
          scheduleReconnect(300);
        } else {
          state = 'connecting';
          teardownSocket();
          scheduleReconnect(reconnectDelay);
          reconnectDelay = Math.min(reconnectDelay * 2, 60000);
        }
      }
    });
  } catch (e) {
    state = 'error';
    lastError = (e && e.message) || String(e);
    addLog('WhatsApp', 'Error: ' + lastError, false);
    scheduleReconnect(reconnectDelay);
    reconnectDelay = Math.min(reconnectDelay * 2, 60000);
  } finally {
    starting = false;
  }
}

async function requestPairing(phoneRaw) {
  let phone = String(phoneRaw || '').replace(/\D/g, '');
  if (phone.startsWith('0')) phone = '62' + phone.slice(1);
  if (phone.length < 8) throw new Error('Nomor WhatsApp tidak valid (pakai kode negara, contoh 6281234567890)');
  if (!sock || state !== 'need-link') throw new Error('Belum siap, tunggu beberapa detik lalu coba lagi');
  const code = await sock.requestPairingCode(phone);
  pairingCode = code && code.length === 8 ? code.slice(0, 4) + '-' + code.slice(4) : code;
  return pairingCode;
}

async function logoutAndRelink() {
  const old = sock;
  try {
    if (old && state === 'connected') await old.logout();
  } catch (e) {
    /* ignore */
  }
  teardownSocket();
  wipeAuth();
  me = null;
  pairingCode = null;
  lastQr = null;
  state = 'connecting';
  scheduleReconnect(500);
}

// ---------------------------------------------------------------------- HTTP

function qrMatrix(text) {
  if (!text) return null;
  const qrcode = require('qrcode');
  const q = qrcode.create(text, { errorCorrectionLevel: 'L' });
  const size = q.modules.size;
  const data = q.modules.data;
  const rows = [];
  for (let r = 0; r < size; r++) {
    let line = '';
    for (let c = 0; c < size; c++) line += data[r * size + c] ? '1' : '0';
    rows.push(line);
  }
  return { size, rows };
}

function json(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 20000) {
        reject(new Error('body too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(new Error('invalid json'));
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    if (TOKEN && req.headers['x-token'] !== TOKEN) return json(res, 401, { error: 'unauthorized' });
    const url = (req.url || '').split('?')[0];

    if (req.method === 'GET' && url === '/status') {
      return json(res, 200, {
        state,
        qr: state === 'need-link' ? qrMatrix(lastQr) : null,
        pairingCode: state === 'need-link' ? pairingCode : null,
        me,
        error: lastError,
        config: publicConfig(),
        log: logEntries,
        node: process.version,
      });
    }
    if (req.method === 'POST' && url === '/pair') {
      const body = await readBody(req);
      return json(res, 200, { pairingCode: await requestPairing(body.phone) });
    }
    if (req.method === 'POST' && url === '/config') {
      saveConfig(await readBody(req));
      return json(res, 200, { config: publicConfig() });
    }
    if (req.method === 'POST' && url === '/wake') {
      const n = await sendMagicPacket(config);
      addLog('Tombol', 'Magic packet terkirim (' + n + ' paket)', true);
      return json(res, 200, { sent: n });
    }
    if (req.method === 'POST' && url === '/pc') {
      const body = await readBody(req);
      const cmd = String(body.cmd || '');
      let result;
      try {
        result = await pcCommand(cmd);
      } catch (e) {
        if (cmd !== 'status') addLog('Tombol', cmd + ' gagal: ' + (e && e.message), false);
        throw e;
      }
      if (cmd !== 'status') addLog('Tombol', cmd + ': ' + result.message, result.ok);
      return json(res, 200, result);
    }
    if (process.env.UWOL_TEST === '1' && req.method === 'POST' && url === '/_inject') {
      // test only: feed a fake incoming message through the real handler
      const body = await readBody(req);
      if (!B) B = await import('@whiskeysockets/baileys');
      handleMessages(
        [
          {
            key: { id: String(body.id || 'T' + Date.now() + Math.random()), remoteJid: body.jid || '6281@s.whatsapp.net', fromMe: !!body.fromMe },
            pushName: body.pushName || 'Tester',
            messageTimestamp: Math.floor(Date.now() / 1000),
            message: { conversation: String(body.text || '') },
          },
        ],
        'notify'
      );
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && url === '/logout') {
      await logoutAndRelink();
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && url === '/clear-log') {
      logEntries = [];
      try {
        fs.writeFileSync(LOG_FILE, '[]');
      } catch (e) {
        /* ignore */
      }
      return json(res, 200, { ok: true });
    }
    return json(res, 404, { error: 'not found' });
  } catch (e) {
    return json(res, 500, { error: (e && e.message) || String(e) });
  }
});

server.on('error', (e) => {
  console.error('http server error', e && e.message);
});

process.on('uncaughtException', (e) => {
  console.error('uncaughtException', e && e.stack);
  addLog('Node', 'Error tak terduga: ' + (e && e.message), false);
});
process.on('unhandledRejection', (e) => {
  console.error('unhandledRejection', e && (e.stack || e));
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('uranium-wol node listening on 127.0.0.1:' + PORT + ' (' + process.version + ')');
  startSocket();
});
