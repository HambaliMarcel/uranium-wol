'use strict';
/* Baileys has to load in what the phone offers: Node 18 without ICU and without a global `crypto`. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const PHONE = `
  const Native = TextDecoder;
  globalThis.TextDecoder = class extends Native {
    constructor(encoding, options) {
      if (options?.fatal) throw new TypeError('"fatal" option is not supported on Node.js compiled without ICU');
      super(encoding, options);
    }
  };
  Object.defineProperty(globalThis, 'crypto', { value: undefined, writable: true, configurable: true });
  delete globalThis.Intl;
`;

test('Baileys loads on the phone runtime', () => {
  const script = `${PHONE}
    require('./lib/runtime');
    import('@whiskeysockets/baileys').then((b) => process.stdout.write(typeof b.makeWASocket));`;
  const { stdout, stderr } = spawnSync(process.execPath, ['-e', script], { cwd: path.join(__dirname, '..'), encoding: 'utf8' });
  assert.equal(stdout, 'function', stderr);
});
