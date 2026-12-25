'use strict';
/*
 * Runs after `npm install` and fetches what the Android build needs to run whatsapp/ on the phone:
 *   1. libnode.so and its headers, from the nodejs-mobile package on npm
 *   2. nodejs-project.zip, which is whatsapp/ with its production dependencies
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync, execSync } = require('node:child_process');

const PACKAGE = 'https://registry.npmjs.org/nodejs-mobile-react-native/-/nodejs-mobile-react-native-18.20.4.tgz';
// `npm view nodejs-mobile-react-native@18.20.4 dist.integrity`. A download that differs is not used.
const INTEGRITY = 'sha512-Lba5nYNwEbw+K9WQnxcyY/9Beagw+NIVbyrCU6burCJZ1p1iKxSXTp5rctgvRxzQb4ARY0r9Uy1k7Dseb1FhVw==';

const root = path.resolve(__dirname, '..');
const source = path.join(root, 'whatsapp');
const android = path.join(root, 'modules/uranium-native/android');
const libnode = path.join(android, 'libnode');
const assets = path.join(android, 'src/main/assets');
const abis = (process.env.UWOL_ABIS || 'arm64-v8a').split(',');

const tempDir = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `uwol-${name}-`));

async function prepareLibnode() {
  if (abis.every((abi) => fs.existsSync(path.join(libnode, 'bin', abi, 'libnode.so')))) return;
  console.log('prepare-node: downloading nodejs-mobile');
  const response = await fetch(PACKAGE);
  if (!response.ok) throw new Error(`${response.status} for ${PACKAGE}`);
  const archive = Buffer.from(await response.arrayBuffer());
  const actual = `sha512-${crypto.createHash('sha512').update(archive).digest('base64')}`;
  if (actual !== INTEGRITY) throw new Error(`nodejs-mobile has an unexpected checksum: ${actual}`);

  const temp = tempDir('libnode');
  fs.writeFileSync(path.join(temp, 'package.tgz'), archive);
  execFileSync('tar', ['-xzf', 'package.tgz'], { cwd: temp });
  const unpacked = path.join(temp, 'package/android/libnode');
  fs.rmSync(libnode, { recursive: true, force: true });
  fs.cpSync(path.join(unpacked, 'include'), path.join(libnode, 'include'), { recursive: true });
  for (const abi of abis) fs.cpSync(path.join(unpacked, 'bin', abi), path.join(libnode, 'bin', abi), { recursive: true });
  fs.rmSync(temp, { recursive: true, force: true });
}

const files = () => ['main.js', 'package.json', 'package-lock.json', ...fs.readdirSync(path.join(source, 'lib')).map((name) => `lib/${name}`)];

function buildProject() {
  const version = crypto.createHash('sha256').update(fs.readFileSync(__filename));
  for (const file of files()) version.update(file).update(fs.readFileSync(path.join(source, file)));
  const expected = version.digest('hex');
  const stamp = path.join(assets, 'nodejs-project.version');
  if (fs.existsSync(stamp) && fs.readFileSync(stamp, 'utf8') === expected) return;

  console.log('prepare-node: bundling whatsapp/');
  const temp = tempDir('project');
  for (const file of files()) fs.cpSync(path.join(source, file), path.join(temp, file));
  execSync('npm ci --omit=dev --ignore-scripts --no-audit --no-fund', { cwd: temp, stdio: 'inherit' });
  trim(path.join(temp, 'node_modules'));
  const AdmZip = require('adm-zip');
  const zip = new AdmZip();
  zip.addLocalFolder(temp);
  fs.mkdirSync(assets, { recursive: true });
  zip.writeZip(path.join(assets, 'nodejs-project.zip'));
  fs.writeFileSync(stamp, expected);
  fs.rmSync(temp, { recursive: true, force: true });
}

/** Type declarations, source maps and readmes are a third of the bundle and never run. */
function trim(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) trim(file);
    else if (/\.(md|map|d\.[cm]?ts)$/i.test(entry.name)) fs.rmSync(file);
    else if (/\.[cm]?js$/.test(entry.name)) spellOut(file);
  }
}

/** Node on the phone is built without ICU. It cannot read `\p{...}` in a regular expression, only the ranges behind it. */
function spellOut(file) {
  const needsIcu = /\\p\{/i;
  const source = fs.readFileSync(file, 'utf8');
  if (!needsIcu.test(source)) return;
  const { code } = require('@babel/core').transformSync(source, {
    plugins: ['@babel/plugin-transform-unicode-property-regex'],
    babelrc: false,
    configFile: false,
    comments: false,
    compact: false,
    sourceType: 'unambiguous',
  });
  if (needsIcu.test(code)) throw new Error(`${path.relative(os.tmpdir(), file)} does not run on the phone, it needs ICU`);
  fs.writeFileSync(file, code);
}

prepareLibnode()
  .then(buildProject)
  .catch((error) => {
    console.error(`prepare-node: ${error.message}`);
    process.exit(1);
  });
