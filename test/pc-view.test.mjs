import assert from 'node:assert/strict';
import { test } from 'node:test';

import { viewOf } from '@/lib/pc-view';

const NOW = Date.UTC(2026, 0, 5, 8);

/** What the first screen shows for a computer in this state. */
function show(pc, { settings, lastEvent = null, won = false } = {}) {
  const state = {
    pc: { phase: 'off', since: NOW, until: 0, expectedMs: 50_000, bootedAt: 0, host: '', onLan: true, problem: '', ...pc },
    settings: { mac: '00:00:5E:00:53:AF', hasSecret: true, ...settings },
    lastEvent,
  };
  return viewOf(state, NOW, won);
}
const parts = ({ word, screen, cable, control }) => [word, screen, cable, control];

test('a phone without a computer asks for one', () => {
  assert.deepEqual(parts(show({}, { settings: { mac: '' } })), ['Hello', 'add', 'still', 'set-up']);
});

test('off offers to turn it on, on offers to turn it off', () => {
  assert.deepEqual(parts(show({ phase: 'off' })), ['Off', 'dark', 'still', 'wake']);
  assert.deepEqual(parts(show({ phase: 'on' })), ['On', 'clock', 'still', 'power']);
});

test('without the secret there is nothing to do about a computer that is on', () => {
  assert.equal(show({ phase: 'on' }, { settings: { hasSecret: false } }).control, 'none');
});

test('a phone outside the network does not claim the computer is off', () => {
  for (const phase of ['off', 'unknown']) assert.deepEqual(parts(show({ phase, onLan: false })), ['Out of reach', 'dark', 'cut', 'wifi']);
  assert.equal(show({ phase: 'on', onLan: false }).word, 'On', 'it answered over another route');
});

test('starting shows the step it is at and says so when it takes long', () => {
  const at = (elapsed) => show({ phase: 'waking', since: NOW - elapsed });
  assert.equal(at(1000).step, 'Sending the signal');
  assert.equal(at(10_000).step, 'Waiting for an answer');
  assert.match(at(10_000).detail, /usually takes 50 seconds/);
  assert.match(at(90_000).detail, /longer than usual/);
  assert.equal(at(10_000).cable, 'sending');
});

test('a shutdown can be cancelled until the countdown ends', () => {
  assert.equal(show({ phase: 'stopping', until: NOW + 5000 }).control, 'cancel');
  assert.equal(show({ phase: 'stopping', until: NOW - 1 }).control, 'none');
});

test('a restart counts down, then boots', () => {
  assert.equal(show({ phase: 'restarting', until: NOW + 5000 }).screen, 'count');
  const booting = show({ phase: 'restarting', until: NOW - 20_000 });
  assert.equal(booting.screen, 'boot');
  assert.equal(booting.bootedFrom, NOW - 20_000);
});

test('success is only shown after the computer answered', () => {
  assert.equal(show({ phase: 'waking' }).screen, 'boot');
  assert.equal(show({ phase: 'on' }, { won: true }).screen, 'booted');
});

test('a problem replaces the detail', () => {
  const failed = show({ phase: 'off', problem: 'no-answer' });
  assert.equal(failed.screen, 'alert');
  assert.match(failed.detail, /No answer after 3 minutes/);
  assert.match(show({ phase: 'off', problem: 'made-up' }).detail, /activity has the details/);
});

test('without an address it says the signal went out, not that the computer is on', () => {
  const lastEvent = { code: 'sent', id: NOW - 10_000 };
  assert.deepEqual(parts(show({ phase: 'unknown' }, { lastEvent })), ['Sent', 'sent', 'still', 'wake']);
  assert.equal(show({ phase: 'unknown' }, { lastEvent: { code: 'sent', id: NOW - 600_000 } }).word, 'Ready');
});
