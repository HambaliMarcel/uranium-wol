'use strict';
/*
 * Newline-delimited JSON over a unix socket inside the app's private folder. The app is the only client.
 * There is no TCP port, so no other app on the phone can reach this.
 */
const net = require('node:net');
const fs = require('node:fs');
const { EventEmitter } = require('node:events');

const MAX_LINE = 64 * 1024;

class Bridge extends EventEmitter {
  #client = null;
  #server = null;

  constructor(path) {
    super();
    this.path = path;
  }

  listen() {
    if (process.platform !== 'win32') fs.rmSync(this.path, { force: true });
    this.#server = net.createServer((socket) => this.#accept(socket));
    return new Promise((resolve, reject) => {
      this.#server.once('error', reject);
      this.#server.listen(this.path, () => {
        if (process.platform !== 'win32') fs.chmodSync(this.path, 0o600);
        resolve();
      });
    });
  }

  #accept(socket) {
    this.#client?.destroy();
    this.#client = socket;
    let buffer = '';
    socket.setEncoding('utf8');
    socket.on('data', (chunk) => {
      buffer += chunk;
      if (buffer.length > MAX_LINE) return socket.destroy();
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) this.#receive(line);
    });
    socket.on('error', () => socket.destroy());
    socket.on('close', () => {
      if (this.#client === socket) this.#client = null;
    });
    this.emit('connected');
  }

  #receive(line) {
    if (!line) return;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }
    if (message && typeof message.type === 'string') this.emit('message', message);
  }

  /** Dropped when the app is not connected. State is sent again on every connect. */
  send(message) {
    this.#client?.write(JSON.stringify(message) + '\n');
  }

  close() {
    this.#client?.destroy();
    return new Promise((resolve) => (this.#server ? this.#server.close(resolve) : resolve()));
  }
}

module.exports = { Bridge };
