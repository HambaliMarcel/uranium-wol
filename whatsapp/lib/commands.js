'use strict';
/*
 * Turns a WhatsApp message into a command, and decides whether its sender may run it.
 * Pure functions plus one small in-memory lockout. Message text is never stored or logged.
 */
const crypto = require('node:crypto');

const ACTIONS = ['wake', 'shutdown', 'restart', 'status'];
const NEEDS_PASSPHRASE = new Set(['shutdown', 'restart']);

/** The phone number behind a WhatsApp address, or null when WhatsApp only shares an anonymous id (`@lid`). */
function phoneOf(jid) {
  const match = /^(\d+)(?::\d+)?@(?:s\.whatsapp\.net|c\.us)$/.exec(String(jid || ''));
  return match ? match[1] : null;
}

/**
 * Who sent the message. The display name is left out on purpose: senders choose it themselves,
 * so it proves nothing.
 */
function senderOf(key) {
  const chat = String(key.remoteJid || '');
  const group = chat.endsWith('@g.us');
  if (key.fromMe) return { self: true, group, phone: null, id: 'self' };
  const addresses = group ? [key.participantAlt, key.participant] : [key.remoteJidAlt, key.remoteJid];
  const phone = addresses.map(phoneOf).find(Boolean) || null;
  return { self: false, group, phone, id: phone || String(addresses.find(Boolean) || chat) };
}

/** The message has to start with the command word. Everything after it is the passphrase. */
function parse(text, words) {
  const [head, ...rest] = String(text || '').trim().split(/\s+/);
  if (!head) return null;
  const action = ACTIONS.find((name) => words[name] && words[name].toLowerCase() === head.toLowerCase());
  return action ? { action, passphrase: rest.join(' ') } : null;
}

function verifyPassphrase(passphrase, stored) {
  const expected = Buffer.from(stored.hash, 'hex');
  const actual = crypto.pbkdf2Sync(passphrase, Buffer.from(stored.salt, 'hex'), stored.rounds, expected.length, 'sha256');
  return crypto.timingSafeEqual(actual, expected);
}

/** Five wrong passphrases lock a sender out for 15 minutes, and every further miss doubles it, up to a day. */
class Lockout {
  constructor({ tries = 5, baseMs = 15 * 60_000, maxMs = 24 * 3600_000 } = {}) {
    Object.assign(this, { tries, baseMs, maxMs, entries: new Map() });
  }

  isLocked(id, now) {
    return (this.entries.get(id)?.until ?? 0) > now;
  }

  fail(id, now) {
    const fails = (this.entries.get(id)?.fails ?? 0) + 1;
    const over = fails - this.tries;
    this.entries.set(id, { fails, until: over < 0 ? 0 : now + Math.min(this.baseMs * 2 ** over, this.maxMs) });
    if (this.entries.size > 200) this.entries.delete(this.entries.keys().next().value);
  }

  clear(id) {
    this.entries.delete(id);
  }
}

/**
 * Rules:
 * - wake: anyone in a direct chat, or only the allowed numbers once a list is set
 * - status: only the linked account itself and allowed numbers, because it sends information back
 * - shutdown and restart: the passphrase, always, on top of the list
 * - groups: only allowed numbers
 */
function authorize(command, sender, rules, lockout, now = Date.now()) {
  const allow = rules.allow || [];
  const listed = sender.self || (sender.phone !== null && allow.includes(sender.phone));
  const refuse = (reason) => ({ ok: false, reason });

  if (!listed && (allow.length > 0 || sender.group || command.action === 'status')) return refuse('denied-sender');
  if (!NEEDS_PASSPHRASE.has(command.action)) return { ok: true };

  if (!rules.passphrase) return refuse('passphrase-missing');
  if (lockout.isLocked(sender.id, now)) return refuse('locked');
  if (!verifyPassphrase(command.passphrase, rules.passphrase)) {
    lockout.fail(sender.id, now);
    return refuse('denied-passphrase');
  }
  lockout.clear(sender.id);
  return { ok: true };
}

module.exports = { ACTIONS, Lockout, authorize, parse, phoneOf, senderOf, verifyPassphrase };
