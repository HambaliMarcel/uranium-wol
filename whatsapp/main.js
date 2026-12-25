'use strict';
/*
 * The WhatsApp side of the app. Runs on Node 18 inside the APK, in its own Android process.
 *
 *   node main.js <data folder> <socket path>
 *
 * It decides who may run what, and hands allowed commands to the app. The app does the work and reports back.
 * See docs/architecture.md for the messages.
 */
require('./lib/runtime');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { Bridge } = require('./lib/bridge');
const { Session } = require('./lib/session');
const { Lockout, authorize, parse, senderOf } = require('./lib/commands');

const REACTION = { working: '\u23f3', done: '\u2705', failed: '\u274c' };

function run({ bridge, session, lockout = new Lockout() }) {
  let rules = null;
  const waiting = new Map(); // command id -> key of the message to answer

  session.on('state', (state) => bridge.send({ type: 'state', ...state }));
  bridge.on('connected', () => bridge.send({ type: 'state', ...session.state }));

  session.on('message', ({ key, text, late }) => {
    const command = rules && parse(text, rules.words);
    if (!command) return;
    const sender = senderOf(key);
    const from = sender.self ? 'self' : sender.phone;
    let verdict = authorize(command, sender, rules, lockout);
    if (verdict.ok && late) verdict = { ok: false, reason: 'late' };
    if (!verdict.ok) {
      // Strangers get silence. Everyone else learns that nothing happened.
      if (rules.react && verdict.reason !== 'denied-sender') session.react(key, REACTION.failed);
      return bridge.send({ type: 'refused', action: command.action, from, reason: verdict.reason });
    }
    const id = randomUUID();
    waiting.set(id, key);
    if (waiting.size > 50) waiting.delete(waiting.keys().next().value);
    if (rules.react) session.react(key, REACTION.working);
    bridge.send({ type: 'command', id, action: command.action, from });
  });

  const handlers = {
    config: (message) => (rules = message.rules),
    link: (message) => session.setLinking(Boolean(message.on)),
    unlink: () => session.unlink(),
    pair: async (message) => {
      try {
        bridge.send({ type: 'code', code: await session.pair(message.phone) });
      } catch (error) {
        bridge.send({ type: 'code', code: null, error: String(error?.message || error) });
      }
    },
    result: ({ id, ok, text }) => {
      const key = waiting.get(id);
      if (!key || !waiting.delete(id) || !rules?.react) return;
      session.react(key, ok ? REACTION.done : REACTION.failed);
      if (text) session.reply(key, text);
    },
  };
  bridge.on('message', (message) => handlers[message.type]?.(message));
}

module.exports = { REACTION, run };

if (require.main === module) {
  const [dataDir, socketPath] = process.argv.slice(2);
  const bridge = new Bridge(socketPath);
  const session = new Session({ dir: path.join(dataDir, 'auth') });
  run({ bridge, session });
  // A bug in one message must not take the listener down. The app restarts this process if it does exit.
  process.on('uncaughtException', (error) => console.error(error));
  process.on('unhandledRejection', (error) => console.error(error));
  bridge.listen().then(() => session.start());
}
