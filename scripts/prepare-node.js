'use strict';
/*
 * Runs on `npm install` (postinstall). Prepares what the Android build needs for the embedded Node runtime:
 *  1. libnode.so (arm64) + headers, taken from the nodejs-mobile-react-native npm tarball (not linked as an RN module).
 *  2. nodejs-project.zip: node-src/ + its production node_modules (Baileys), bundled as an Android asset.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');
const crypto = require('crypto');
const { execSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const androidDir = path.join(root, 'modules', 'uranium-native', 'android');
const libnodeDir = path.join(androidDir, 'libnode');
const assetsDir = path.join(androidDir, 'src', 'main', 'assets');
const nodeSrc = path.join(root, 'node-src');
const NODEJS_MOBILE_VERSION = '18.20.4';
const ABIS = (process.env.UWOL_ABIS || 'arm64-v8a').split(',').map((a) => a.trim()).filter(Boolean);

function download(url, dest, redirects = 5) {
  return new Promise((resolve, reject) => {
    https
      .get(url, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
          res.resume();
          return resolve(download(res.headers.location, dest, redirects - 1));
        }
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error('HTTP ' + res.statusCode + ' for ' + url));
        }
        const out = fs.createWriteStream(dest);
        res.pipe(out);
        out.on('finish', () => out.close(resolve));
        out.on('error', reject);
      })
      .on('error', reject);
  });
}

async function prepareLibnode() {
  const marker = ABIS.map((a) => path.join(libnodeDir, 'bin', a, 'libnode.so'));
  if (marker.every((f) => fs.existsSync(f)) && fs.existsSync(path.join(libnodeDir, 'include', 'node', 'node.h'))) {
    console.log('[prepare-node] libnode already present');
    return;
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'libnode-'));
  const tgz = path.join(tmp, 'nm.tgz');
  const url = `https://registry.npmjs.org/nodejs-mobile-react-native/-/nodejs-mobile-react-native-${NODEJS_MOBILE_VERSION}.tgz`;
  console.log('[prepare-node] downloading', url);
  await download(url, tgz);
  execSync(`tar -xzf "${tgz}" -C "${tmp}"`, { stdio: 'inherit' });
  const pkg = path.join(tmp, 'package', 'android', 'libnode');
  fs.rmSync(libnodeDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(libnodeDir, 'bin'), { recursive: true });
  fs.cpSync(path.join(pkg, 'include'), path.join(libnodeDir, 'include'), { recursive: true });
  for (const abi of ABIS) {
    fs.cpSync(path.join(pkg, 'bin', abi), path.join(libnodeDir, 'bin', abi), { recursive: true });
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('[prepare-node] libnode ready');
}

function hashInputs() {
  const h = crypto.createHash('sha1');
  for (const f of ['main.js', 'package.json']) h.update(fs.readFileSync(path.join(nodeSrc, f)));
  return h.digest('hex');
}

function buildNodeProject() {
  const zipFile = path.join(assetsDir, 'nodejs-project.zip');
  const versionFile = path.join(assetsDir, 'nodejs-project.version');
  const inputHash = hashInputs();
  const stampFile = path.join(assetsDir, '.inputs-hash');
  if (fs.existsSync(zipFile) && fs.existsSync(versionFile) && fs.existsSync(stampFile) && fs.readFileSync(stampFile, 'utf8') === inputHash) {
    console.log('[prepare-node] nodejs-project.zip up to date');
    return;
  }
  const AdmZip = require('adm-zip');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nodeproj-'));
  fs.copyFileSync(path.join(nodeSrc, 'main.js'), path.join(tmp, 'main.js'));
  fs.copyFileSync(path.join(nodeSrc, 'package.json'), path.join(tmp, 'package.json'));
  console.log('[prepare-node] npm install (production) for the Node project...');
  execSync('npm install --omit=dev --no-audit --no-fund --ignore-scripts --no-package-lock', {
    cwd: tmp,
    stdio: 'inherit',
    env: Object.assign({}, process.env, { npm_config_global: '', npm_config_location: 'project' }),
  });
  // Trim files that are never needed at runtime (docs, source maps, type declarations).
  const junk = /\.(md|markdown|map|d\.ts|d\.mts|d\.cts)$/i;
  (function prune(dir) {
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name);
      const st = fs.lstatSync(p);
      if (st.isDirectory()) prune(p);
      else if (junk.test(name)) fs.rmSync(p, { force: true });
    }
  })(path.join(tmp, 'node_modules'));

  fs.mkdirSync(assetsDir, { recursive: true });
  const zip = new AdmZip();
  zip.addLocalFolder(tmp);
  zip.writeZip(zipFile);
  const version = crypto.createHash('sha1').update(fs.readFileSync(zipFile)).digest('hex');
  fs.writeFileSync(versionFile, version);
  fs.writeFileSync(stampFile, inputHash);
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('[prepare-node] wrote', zipFile, (fs.statSync(zipFile).size / 1048576).toFixed(1) + ' MB');
}

(async () => {
  try {
    await prepareLibnode();
    buildNodeProject();
  } catch (e) {
    console.error('[prepare-node] FAILED:', e && e.stack ? e.stack : e);
    process.exit(1);
  }
})();
