'use strict';
/* Tests the part of the native code that needs no Android: packets, addresses and signatures. Needs kotlinc and java. */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const source = path.join(__dirname, '../modules/uranium-native/android/src');
const jar = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'uwol-native-')), 'test.jar');
const run = (command, args) => {
  const { status, error } = spawnSync(command, args, { stdio: 'inherit', shell: process.platform === 'win32' });
  if (error?.code === 'ENOENT') console.error(`${command} is not installed`);
  if (status !== 0) process.exit(1);
};

run('kotlinc', [
  path.join(source, 'main/java/expo/modules/uraniumnative/Wire.kt'),
  path.join(source, 'test/WireTest.kt'),
  '-nowarn', '-include-runtime', '-d', jar,
]);
run('java', ['-jar', jar]);
