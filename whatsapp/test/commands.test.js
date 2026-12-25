'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { Lockout, authorize, parse, senderOf } = require('../lib/commands');

const words = { wake: '/wake', shutdown: '/shutdown', restart: '/restart', status: '/status' };
const OWNER = '628123456789';
const STRANGER = '19995550100';
const direct = (phone, extra) => senderOf({ remoteJid: `${phone}@s.whatsapp.net`, fromMe: false, ...extra });

function stored(passphrase) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.pbkdf2Sync(passphrase, salt, 1000, 32, 'sha256');
  return { salt: salt.toString('hex'), hash: hash.toString('hex'), rounds: 1000 };
}
const decide = (text, sender, rules = {}, lockout = new Lockout(), now) =>
  authorize(parse(text, words), sender, rules, lockout, now);

test('a command has to start the message', () => {
  assert.deepEqual(parse('/wake', words), { action: 'wake', passphrase: '' });
  assert.deepEqual(parse('  /WAKE  ', words), { action: 'wake', passphrase: '' });
  assert.deepEqual(parse('/shutdown blue  kettle', words), { action: 'shutdown', passphrase: 'blue kettle' });
  for (const text of ['please send /wake', '/wakeup', 'wake', '', null]) assert.equal(parse(text, words), null);
});

test('an empty command word is switched off', () => {
  assert.equal(parse('', { wake: '' }), null);
  assert.equal(parse('hello', { wake: '' }), null);
});

test('the sender is read from the address, also when the chat uses an anonymous id', () => {
  assert.equal(direct(OWNER).phone, OWNER);
  assert.equal(senderOf({ remoteJid: '99@lid', remoteJidAlt: `${OWNER}:3@s.whatsapp.net` }).phone, OWNER);
  assert.equal(senderOf({ remoteJid: '99@lid' }).phone, null);
  const inGroup = senderOf({ remoteJid: '1-2@g.us', participant: '99@lid', participantAlt: `${OWNER}@s.whatsapp.net` });
  assert.deepEqual([inGroup.group, inGroup.phone], [true, OWNER]);
});

test('wake is open to direct chats until numbers are listed', () => {
  assert.equal(decide('/wake', direct(STRANGER)).ok, true);
  assert.equal(decide('/wake', direct(STRANGER), { allow: [OWNER] }).reason, 'denied-sender');
  assert.equal(decide('/wake', direct(OWNER), { allow: [OWNER] }).ok, true);
  assert.equal(decide('/wake', senderOf({ remoteJid: '1@g.us', participant: `${STRANGER}@s.whatsapp.net` })).reason, 'denied-sender');
});

test('a number matches as a whole, never in part', () => {
  assert.equal(decide('/wake', direct(`1${OWNER}012`), { allow: [OWNER] }).reason, 'denied-sender');
  assert.equal(decide('/wake', direct(OWNER.slice(0, 6)), { allow: [OWNER] }).reason, 'denied-sender');
});

test('the display name a sender picked is never looked at', () => {
  const sender = direct(STRANGER, { pushName: OWNER });
  assert.equal(JSON.stringify(sender).includes(OWNER), false);
  assert.equal(decide('/wake', sender, { allow: [OWNER] }).reason, 'denied-sender');
});

test('status only answers the account itself and listed numbers', () => {
  assert.equal(decide('/status', direct(STRANGER)).reason, 'denied-sender');
  assert.equal(decide('/status', senderOf({ remoteJid: `${OWNER}@s.whatsapp.net`, fromMe: true })).ok, true);
  assert.equal(decide('/status', direct(OWNER), { allow: [OWNER] }).ok, true);
});

test('shutdown and restart always need the passphrase, also from the account itself', () => {
  const rules = { passphrase: stored('blue kettle') };
  const self = senderOf({ remoteJid: `${OWNER}@s.whatsapp.net`, fromMe: true });
  assert.equal(decide('/shutdown blue kettle', self).reason, 'passphrase-missing');
  assert.equal(decide('/shutdown', self, rules).reason, 'denied-passphrase');
  assert.equal(decide('/shutdown Blue kettle', self, rules).reason, 'denied-passphrase');
  assert.equal(decide('/shutdown blue kettle', self, rules).ok, true);
  assert.equal(decide('/restart blue kettle', direct(STRANGER), rules).ok, true);
  assert.equal(decide('/restart blue kettle', direct(STRANGER), { ...rules, allow: [OWNER] }).reason, 'denied-sender');
});

test('guessing the passphrase locks out that sender and nobody else', () => {
  const rules = { passphrase: stored('blue kettle') };
  const lockout = new Lockout({ tries: 3, baseMs: 1000 });
  for (let i = 0; i < 3; i++) assert.equal(decide('/shutdown x', direct(STRANGER), rules, lockout, 0).reason, 'denied-passphrase');
  assert.equal(decide('/shutdown blue kettle', direct(STRANGER), rules, lockout, 999).reason, 'locked');
  assert.equal(decide('/shutdown blue kettle', direct(OWNER), rules, lockout, 999).ok, true);
  assert.equal(decide('/shutdown x', direct(STRANGER), rules, lockout, 1001).reason, 'denied-passphrase');
  assert.equal(decide('/shutdown blue kettle', direct(STRANGER), rules, lockout, 2500).reason, 'locked');
  assert.equal(decide('/shutdown blue kettle', direct(STRANGER), rules, lockout, 3100).ok, true);
});
