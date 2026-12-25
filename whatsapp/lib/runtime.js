'use strict';
/*
 * Fills the gaps between Node 18 as nodejs-mobile builds it (no global crypto, no ICU) and what Baileys expects.
 * Has to be required before Baileys.
 */
if (!globalThis.crypto) globalThis.crypto = require('node:crypto').webcrypto;

// Without ICU, `new TextDecoder(encoding, { fatal: true })` throws. Baileys' WASM glue calls exactly that.
try {
  new TextDecoder('utf-8', { fatal: true });
} catch {
  const Native = globalThis.TextDecoder;
  globalThis.TextDecoder = class TextDecoder {
    #native;
    constructor(encoding, options = {}) {
      this.#native = new Native(encoding, { ignoreBOM: options.ignoreBOM });
    }
    get encoding() {
      return this.#native.encoding;
    }
    get fatal() {
      return false;
    }
    get ignoreBOM() {
      return this.#native.ignoreBOM;
    }
    decode(input, options) {
      return this.#native.decode(input, options);
    }
  };
  require('node:util').TextDecoder = globalThis.TextDecoder;
  require('node:module').syncBuiltinESMExports();
}
