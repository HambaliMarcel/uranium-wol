'use strict';
/* The whole listener with a fake Baileys on one side and a real socket client, standing in for the app, on the other. */
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { Bridge } = require('../lib/bridge');
const { Session } = require('../lib/session');
const { REACTION, run } = require('../main');

const OWNER = '628123456789';
const closed = (statusCode) => ({ connection: 'close', lastDisconnect: { error: { output: { statusCode } } } });
const cleanup = [];
afterEach(async () => {
  for (const undo of cleanup.splice(0).reverse()) await undo();
});

function fakeBaileys(creds) {
  const sockets = [];
  return {
    sockets,
    Browsers: { ubuntu: (name) => ['Ubuntu', name, '1'] },
    DisconnectReason: { loggedOut: 401, connectionReplaced: 440, forbidden: 403, restartRequired: 515 },
    fetchLatestBaileysVersion: async () => ({ version: [2, 3000, 1] }),
    normalizeMessageContent: (message) => message,
    useMultiFileAuthState: async () => ({ state: { creds }, saveCreds() {} }),
    makeWASocket() {
      const socket = { ev: new EventEmitter(), sent: [], ended: false };
      socket.sendMessage = async (jid, content) => socket.sent.push({ jid, ...content });
      socket.requestPairingCode = async () => 'ABCD1234';
      socket.logout = async () => void socket.ev.emit('connection.update', closed(401));
      socket.end = () => (socket.ended = true);
      sockets.push(socket);
      return socket;
    },
  };
}

const LINKED = { me: { id: `${OWNER}:7@s.whatsapp.net` }, account: {} };

async function start(creds = { ...LINKED }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uwol-'));
  const name = `uwol-${process.pid}-${Math.random().toString(16).slice(2)}`;
  const address = process.platform === 'win32' ? `\\\\.\\pipe\\${name}` : path.join(dir, 'b.sock');
  const baileys = fakeBaileys(creds);
  const bridge = new Bridge(address);
  const session = new Session({ dir: path.join(dir, 'auth'), load: async () => baileys });
  run({ bridge, session });
  await bridge.listen();
  await session.start();

  const received = [];
  const app = net.connect(address);
  let buffer = '';
  app.setEncoding('utf8').on('data', (chunk) => {
    buffer += chunk;
    const lines = buffer.split('\n');
    buffer = lines.pop();
    received.push(...lines.map((line) => JSON.parse(line)));
  });
  const until = async (match) => {
    for (let i = 0; i < 100; i++) {
      const hit = received.find(match);
      if (hit) return hit;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error(`nothing matched in ${JSON.stringify(received)}`);
  };
  const tell = (message) => app.write(JSON.stringify(message) + '\n');
  cleanup.push(() => bridge.close(), () => session.stop(), () => app.destroy());
  await until((m) => m.type === 'state');
  tell({ type: 'config', rules: { words: { wake: '/wake', status: '/status' }, allow: [], react: true } });
  return { baileys, session, tell, until, received, chat: () => baileys.sockets.at(-1) };
}

let n = 0;
const text = (body, extra = {}) => ({
  type: 'notify',
  messages: [{ key: { id: `m${n++}`, remoteJid: `${OWNER}@s.whatsapp.net`, ...extra.key }, messageTimestamp: Math.floor(Date.now() / 1000), message: { conversation: body }, ...extra.message }],
});
const settle = () => new Promise((resolve) => setTimeout(resolve, 40));

test('the app learns which account is linked before WhatsApp answers', async () => {
  assert.equal(new Session({ dir: '' }).state.state, 'starting');
  const { received } = await start();
  assert.deepEqual(received[0], { type: 'state', state: 'connecting', phone: OWNER, qr: null, error: null });
});

test('a wake message reaches the app, and the chat shows the outcome', async () => {
  const t = await start();
  t.chat().ev.emit('connection.update', { connection: 'open' });
  assert.equal((await t.until((m) => m.state === 'connected')).phone, OWNER);
  await settle();
  t.chat().ev.emit('messages.upsert', text('/wake'));
  const command = await t.until((m) => m.type === 'command');
  assert.deepEqual([command.action, command.from], ['wake', OWNER]);
  assert.equal(t.chat().sent[0].react.text, REACTION.working);
  t.tell({ type: 'result', id: command.id, ok: true, text: 'On after 48 s' });
  await settle();
  assert.equal(t.chat().sent[1].react.text, REACTION.done);
  assert.equal(t.chat().sent[2].text, 'On after 48 s');
});

test('ordinary chat, history and repeats are ignored', async () => {
  const t = await start();
  await settle();
  const once = text('/wake', { key: { id: 'same' } });
  t.chat().ev.emit('messages.upsert', text('hello'));
  t.chat().ev.emit('messages.upsert', { ...text('/wake'), type: 'append' });
  t.chat().ev.emit('messages.upsert', once);
  t.chat().ev.emit('messages.upsert', once);
  await settle();
  assert.equal(t.received.filter((m) => m.type === 'command').length, 1);
  assert.equal(JSON.stringify(t.received).includes('hello'), false);
});

test('a command that arrives late is reported, not run', async () => {
  const t = await start();
  await settle();
  t.chat().ev.emit('messages.upsert', text('/wake', { message: { messageTimestamp: Math.floor(Date.now() / 1000) - 600 } }));
  assert.equal((await t.until((m) => m.type === 'refused')).reason, 'late');
  assert.equal(t.received.some((m) => m.type === 'command'), false);
});

test('strangers get no reaction', async () => {
  const t = await start();
  await settle();
  t.chat().ev.emit('messages.upsert', text('/status', { key: { remoteJid: '19995550100@s.whatsapp.net' } }));
  assert.equal((await t.until((m) => m.type === 'refused')).reason, 'denied-sender');
  assert.equal(t.chat().sent.length, 0);
});

test('WhatsApp is left alone until someone opens the linking screen', async () => {
  const t = await start({});
  assert.equal(t.baileys.sockets.length, 0);
  t.tell({ type: 'pair', phone: OWNER });
  while (!t.baileys.sockets.length) await settle();
  t.chat().ev.emit('connection.update', { qr: 'qr-text' });
  assert.equal((await t.until((m) => m.type === 'code')).code, 'ABCD-1234');
  assert.equal((await t.until((m) => m.qr)).qr, 'qr-text');
});

test('a new code comes at once, also when the connection for the last one is gone', async () => {
  const t = await start({});
  const codes = () => t.received.filter((m) => m.type === 'code' && m.code).length;
  for (const [round, lost] of [408, 401, 408].entries()) {
    t.tell({ type: 'pair', phone: OWNER });
    while (t.baileys.sockets.length === round) await settle();
    t.chat().ev.emit('connection.update', { qr: `qr-${round}` });
    while (codes() === round) await settle();
    t.chat().ev.emit('connection.update', closed(lost));
    assert.equal(t.session.state.state, 'unlinked');
    assert.equal(t.session.state.qr, null);
  }
});

test('a link that broke off halfway is no link', async () => {
  const t = await start({ me: { id: `${OWNER}@s.whatsapp.net` }, pairingCode: 'ABCD1234', registered: true });
  assert.equal(t.session.state.state, 'unlinked');
  assert.equal(t.session.state.phone, null);
});

test('a fresh link that never opened can be dropped and made again', async () => {
  const creds = {};
  const t = await start(creds);
  t.tell({ type: 'link', on: true });
  while (!t.baileys.sockets.length) await settle();
  Object.assign(creds, LINKED);
  t.chat().ev.emit('connection.update', closed(515));
  while (t.baileys.sockets.length < 2) await settle();
  assert.equal(t.session.state.state, 'connecting');
  t.tell({ type: 'link', on: false }); // the linking screen closes itself
  t.tell({ type: 'unlink' });
  while (t.session.state.state !== 'unlinked') await settle();
  for (const key of Object.keys(creds)) delete creds[key];
  t.tell({ type: 'link', on: true });
  await settle();
  assert.equal(t.baileys.sockets.length, 3);
});

test('a logout wipes the session, a takeover does not reconnect', async () => {
  const t = await start();
  t.chat().ev.emit('connection.update', closed(440));
  assert.equal((await t.until((m) => m.state === 'error')).error, 'replaced');
  await settle();
  assert.equal(t.baileys.sockets.length, 1);
  await t.session.start();
  t.chat().ev.emit('connection.update', closed(401));
  assert.equal((await t.until((m) => m.error === 'logged-out')).state, 'unlinked');
  assert.equal(fs.existsSync(t.session.dir), false);
});

test('unlinking on purpose is not reported as a lost link', async () => {
  const t = await start();
  t.chat().ev.emit('connection.update', { connection: 'open' });
  await t.until((m) => m.state === 'connected');
  t.tell({ type: 'unlink' });
  await t.until((m) => m.state === 'unlinked');
  assert.equal(t.received.some((m) => m.error), false);
  assert.equal(t.chat().ended, true);
  assert.equal(fs.existsSync(t.session.dir), false);
});
