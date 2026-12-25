import assert from 'node:assert/strict';
import { test } from 'node:test';

import { describe } from '@/lib/log';

const row = (entry) => describe({ id: 0, action: 'shutdown', source: 'button', from: '', ok: true, code: 'off', detail: '', ms: 32_000, ...entry });

test('a finished command says how long it took', () => {
  assert.equal(row().result, 'Off after 32 seconds');
  assert.equal(row().tone, 'neutral');
});

test('cancelling is not an error', () => {
  const { icon, tone, result } = row({ code: 'cancelled' });
  assert.deepEqual({ icon, tone, result }, { icon: 'close', tone: 'neutral', result: 'Turn off was cancelled' });
});

test('a refused command gets the lock, a failed one the error', () => {
  assert.equal(row({ ok: false, code: 'denied-passphrase' }).icon, 'lock');
  assert.equal(row({ ok: false, code: 'unreachable' }).icon, 'error');
});
