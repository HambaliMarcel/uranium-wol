'use strict';
/* Keeps one linked WhatsApp session alive. Emits `state` when the link changes and `message` for every new text. */
const fs = require('node:fs');
const { EventEmitter, once } = require('node:events');

const RETRY_MIN_MS = 2_000;
const RETRY_MAX_MS = 60_000;
const VERSION_TIMEOUT_MS = 5_000;
const READY_TIMEOUT_MS = 20_000;
// The pairing code is typed inside WhatsApp, so the linking screen is in the background at that moment.
const LINK_GRACE_MS = 5 * 60_000;
// A command that waited longer than this was sent to a phone that was offline. Running it late would surprise people.
const MAX_AGE_S = 120;

const silent = { level: 'silent', child: () => silent };
for (const level of ['trace', 'debug', 'info', 'warn', 'error', 'fatal']) silent[level] = () => {};

/** Nothing the socket does from now on counts. */
const mute = (socket) => ['connection.update', 'messages.upsert', 'creds.update'].forEach((event) => socket?.ev.removeAllListeners(event));

/** `me` is already known when a code is asked for. `account` only comes once the owner's phone agreed. */
const isLinked = (creds) => Boolean(creds.me?.id && creds.account);
const phoneOf = (creds) => creds.me.id.split(/[:@]/)[0];

const toSeconds = (timestamp) =>
  timestamp && typeof timestamp === 'object' ? Number(timestamp.low ?? timestamp) : Number(timestamp || 0);

function textOf(baileys, message) {
  const content = baileys.normalizeMessageContent(message);
  return content?.conversation || content?.extendedTextMessage?.text || '';
}

class Session extends EventEmitter {
  #baileys = null;
  #socket = null;
  #retry = null;
  #retryMs = RETRY_MIN_MS;
  #run = 0;
  #linking = false;
  #linkTimer = null;
  #seen = new Set();

  constructor({ dir, load = () => import('@whiskeysockets/baileys') }) {
    super();
    this.dir = dir;
    this.load = load;
    this.state = { state: 'starting', phone: null, qr: null, error: null };
  }

  #set(patch) {
    this.state = { ...this.state, ...patch };
    this.emit('state', this.state);
  }

  async start() {
    clearTimeout(this.#retry);
    this.#retry = null;
    this.#drop();
    const run = ++this.#run; // a newer start() wins over one that is still waiting
    try {
      this.#baileys ??= await this.load();
      const { state: auth, saveCreds } = await this.#baileys.useMultiFileAuthState(this.dir);
      if (run !== this.#run) return;
      const linked = isLinked(auth.creds);
      if (!linked && !this.#linking) {
        return this.#set({ state: 'unlinked', phone: null, qr: null, error: null });
      }
      this.#set({ state: linked ? 'connecting' : 'unlinked', phone: linked ? phoneOf(auth.creds) : null, qr: null });
      const version = await this.#version();
      if (run === this.#run) this.#open(auth, saveCreds, version);
    } catch (error) {
      if (run !== this.#run) return;
      this.#set({ state: 'error', qr: null, error: String(error?.message || error) });
      this.#later();
    }
  }

  /** WhatsApp turns away old client versions. Ask for the current one, but never wait long for the answer. */
  async #version() {
    const timeout = new Promise((resolve) => setTimeout(resolve, VERSION_TIMEOUT_MS, null).unref());
    const latest = this.#baileys.fetchLatestBaileysVersion().catch(() => null);
    return (await Promise.race([latest, timeout]))?.version;
  }

  #open(auth, saveCreds, version) {
    const { makeWASocket, Browsers } = this.#baileys;
    const socket = makeWASocket({
      auth,
      ...(version && { version }),
      logger: silent,
      browser: Browsers.ubuntu('Chrome'),
      markOnlineOnConnect: false,
      syncFullHistory: false,
      shouldSyncHistoryMessage: () => false,
      generateHighQualityLinkPreview: false,
    });
    this.#socket = socket;
    socket.ev.on('creds.update', saveCreds);
    socket.ev.on('messages.upsert', (event) => this.#onMessages(event));
    socket.ev.on('connection.update', (update) => {
      if (socket === this.#socket) this.#onConnection(update, auth.creds);
    });
  }

  #onConnection({ connection, qr, lastDisconnect }, creds) {
    if (qr && !isLinked(creds)) {
      this.#retryMs = RETRY_MIN_MS;
      // Why the last link ended stays on screen until there is a new one
      this.#set({ state: 'unlinked', qr, error: this.state.error === 'logged-out' ? 'logged-out' : null });
      this.emit('ready');
    }
    if (connection === 'open') {
      this.#retryMs = RETRY_MIN_MS;
      this.setLinking(false, 0);
      this.#set({ state: 'connected', qr: null, error: null, phone: phoneOf(creds) });
    }
    if (connection === 'close') this.#onClose(lastDisconnect?.error);
  }

  #onClose(error) {
    const { DisconnectReason } = this.#baileys;
    const code = error?.output?.statusCode;
    this.#drop();
    if (code === DisconnectReason.loggedOut) {
      this.#wipe();
      this.#set({ state: 'unlinked', phone: null, qr: null, error: 'logged-out' });
      if (this.#linking) this.#later();
      return;
    }
    if (code === DisconnectReason.connectionReplaced || code === DisconnectReason.forbidden) {
      // Another client took over, or WhatsApp refused the account. Trying again on its own makes both worse.
      return this.#set({ state: 'error', qr: null, error: code === DisconnectReason.forbidden ? 'refused' : 'replaced' });
    }
    if (code === DisconnectReason.restartRequired) return this.start();
    // A QR code ends with the connection it came from
    this.#set({ state: this.state.state === 'connected' ? 'connecting' : this.state.state, qr: null });
    this.#later();
  }

  #later() {
    clearTimeout(this.#retry);
    this.#retry = setTimeout(() => this.start(), this.#retryMs);
    this.#retryMs = Math.min(this.#retryMs * 2, RETRY_MAX_MS);
  }

  #drop() {
    const socket = this.#socket;
    this.#socket = null;
    mute(socket);
    try {
      socket?.end(undefined);
    } catch {
      // already closed
    }
  }

  #wipe() {
    fs.rmSync(this.dir, { recursive: true, force: true });
  }

  #onMessages({ messages, type }) {
    if (type !== 'notify') return; // history, not new
    for (const message of messages) {
      const id = message.key?.id;
      if (!id || !message.message || this.#seen.has(id)) continue;
      this.#seen.add(id);
      if (this.#seen.size > 500) this.#seen.delete(this.#seen.values().next().value);
      const text = textOf(this.#baileys, message.message);
      if (!text) continue;
      const sent = toSeconds(message.messageTimestamp);
      this.emit('message', { key: message.key, text, late: sent > 0 && Date.now() / 1000 - sent > MAX_AGE_S });
    }
  }

  /** WhatsApp is only contacted for a new link while someone is on the linking screen. */
  setLinking(on, graceMs = LINK_GRACE_MS) {
    clearTimeout(this.#linkTimer);
    if (on) {
      if (this.#linking) return;
      this.#linking = true;
      if (this.state.state !== 'connected') this.start();
      return;
    }
    const stop = () => {
      if (!this.#linking) return;
      this.#linking = false;
      if (this.state.state === 'unlinked') this.start();
    };
    if (graceMs === 0) this.#linking = false;
    else this.#linkTimer = setTimeout(stop, graceMs);
  }

  async pair(phone) {
    if (this.state.state === 'connected') throw new Error('already-linked');
    this.setLinking(true);
    if (!this.state.qr) {
      const ready = once(this, 'ready', { signal: AbortSignal.timeout(READY_TIMEOUT_MS) });
      if (this.#retry) this.start(); // someone is waiting, so skip the pause before the next attempt
      await ready;
    }
    const code = await this.#socket.requestPairingCode(phone);
    return `${code.slice(0, 4)}-${code.slice(4)}`;
  }

  async unlink() {
    this.#run++; // a start() that is still waiting must not bring the account back
    clearTimeout(this.#retry);
    this.setLinking(false, 0); // the linking screen turns it on again, and that has to count
    mute(this.#socket); // WhatsApp answers a logout like a lost link, but this one is on purpose
    if (this.state.state === 'connected') await this.#socket.logout().catch(() => {});
    this.#drop();
    this.#wipe();
    this.#set({ state: 'unlinked', phone: null, qr: null, error: null });
  }

  /** Feedback is a courtesy. A failed reaction must never look like a failed command. */
  async react(key, emoji) {
    await this.#socket?.sendMessage(key.remoteJid, { react: { text: emoji, key } }).catch(() => {});
  }

  async reply(key, text) {
    await this.#socket?.sendMessage(key.remoteJid, { text }).catch(() => {});
  }

  stop() {
    this.#run++;
    clearTimeout(this.#retry);
    clearTimeout(this.#linkTimer);
    this.#drop();
  }
}

module.exports = { Session };
