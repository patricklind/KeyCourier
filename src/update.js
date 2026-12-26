// Finds and fetches new versions from GitHub. A new version is only accepted if it is signed with the key below,
// so access to the GitHub account alone is not enough to send out a false update.
const { execFile, execFileSync, spawn } = require('child_process');
const crypto = require('crypto'), fs = require('fs'), path = require('path');
const PUBLIC = 'MCowBQYDK2VwAyEASoB7ANSUaF/wc0v7ZZ1mVGmu+ECzCwh6fFtFPdMeNas=';
const RELEASES = 'https://github.com/patricklind/KeyCourier/releases';
// On a Mac the app replaces itself with the .tar.gz for its processor. "darwin" must stay: versions 3.8.0 and 3.9.0 open that .pkg
const NAMES = { darwin: 'KeyCourier.pkg', win32: 'KeyCourier-Setup.exe', 'darwin-arm64': 'KeyCourier-Mac-arm64.tar.gz', 'darwin-x64': 'KeyCourier-Mac-x64.tar.gz' };
const HERE = process.platform === 'darwin' ? 'darwin-' + process.arch : process.platform;

const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number), i = x.findIndex((n, k) => n !== y[k]); return i >= 0 && x[i] > y[i]; };

// update.json is { data, sig }: data is the text that was signed
function read(text, pub = PUBLIC) {
  const { data, sig } = JSON.parse(text);
  if (typeof data !== 'string' || typeof sig !== 'string') throw new Error('The signature is wrong');
  if (!crypto.verify(null, Buffer.from(data), crypto.createPublicKey({ key: Buffer.from(pub, 'base64'), type: 'spki', format: 'der' }), Buffer.from(sig, 'base64'))) throw new Error('The signature is wrong');
  const info = JSON.parse(data);
  if (!/^\d+\.\d+\.\d+$/.test(info.version)) throw new Error('The version number is wrong');
  return info;
}

// Returns the new version for this computer, or null if this one is the latest
async function check(current, get, { platform = HERE, base = RELEASES, pub } = {}) {
  const r = await get(base + '/latest/download/update.json', { cache: 'no-store', signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const parts = []; let n = 0; for await (const p of r.body) { parts.push(p); if ((n += p.length) > 1e5) throw new Error('update.json is too large'); }
  const info = read(Buffer.concat(parts).toString(), pub), f = info.files[platform], name = NAMES[platform];
  if (!f || !name || !newer(info.version, current)) return null;
  if (!/^[0-9a-f]{64}$/.test(f.sha256) || !(f.size > 0 && f.size < 1e9)) throw new Error('The file details are wrong');
  return { version: info.version, sha256: f.sha256, size: f.size, name, url: `${base}/download/v${info.version}/${name}` };
}

// Is this exactly the signed file?
async function same(u, file) {
  try { const h = crypto.createHash('sha256'); for await (const p of fs.createReadStream(file)) h.update(p); return h.digest('hex') === u.sha256; } catch { return false; }
}

// The file from an earlier start of the app, if it is still there
async function have(u, root) {
  let l = []; try { l = fs.readdirSync(root); } catch {}
  for (const n of l) if (/^v\w{6}$/.test(n) && await same(u, path.join(root, n, u.name))) return path.join(root, n, u.name);
}

// Deletes downloads older than a day. A newer one may still be open in the installer
function clean(root) {
  let l = []; try { l = fs.readdirSync(root); } catch {}
  for (const n of l) if (/^v\w{6}$/.test(n) || Object.values(NAMES).includes(n)) try { const f = path.join(root, n); if (Date.now() - fs.lstatSync(f).mtimeMs > 864e5) fs.rmSync(f, { recursive: true, force: true }); } catch {}
}

// Saves the file in a new folder in root and returns its path. A file that is not exactly the signed one is deleted
async function download(u, root, get, onProgress = () => {}, cancel = new AbortController().signal) {
  fs.mkdirSync(root, { recursive: true, mode: 0o700 }); const dir = fs.mkdtempSync(path.join(root, 'v'));
  const file = path.join(dir, u.name), stop = new AbortController(), hash = crypto.createHash('sha256');
  let timer; const alive = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(), 30000); }; // no data for 30 seconds
  let out, size = 0, done = false;
  try {
    alive();
    const r = await get(u.url, { signal: AbortSignal.any([stop.signal, cancel, AbortSignal.timeout(36e5)]) }); if (!r.ok) throw new Error('HTTP ' + r.status);
    out = await fs.promises.open(file, 'wx', 0o600);
    for await (const part of r.body) {
      alive(); size += part.length; if (size > u.size) throw new Error('The file is too large');
      hash.update(part); await out.writeFile(part); onProgress(size / u.size);
    }
    if (size !== u.size || hash.digest('hex') !== u.sha256) throw new Error('The file is not the one that was signed');
    done = true; return file;
  } finally { clearTimeout(timer); if (out) await out.close(); if (!done) fs.rmSync(dir, { recursive: true, force: true }); }
}

// Mac: the new app is unpacked in a hidden folder beside the old one, and the two trade places in one step.
// So there is always a whole app in place, also if the power goes. Electron treats app.asar as a folder, so /bin/rm deletes
const run = (cmd, args, signal) => new Promise((ok, no) => execFile(cmd, args, { signal, timeout: 12e4 }, (e, out) => {
  if (e && /No space left/.test(e.message)) e.code = 'ENOSPC';
  if (e) no(e); else ok(out.trim());
}));
const remove = dir => run('/bin/rm', ['-rf', dir]).catch(() => {});
const about = (app, key) => ['-extract', key, 'raw', '-o', '-', app + '/Contents/Info.plist'];
const info = (app, key) => run('/usr/bin/plutil', about(app, key));
const VERSION = 'CFBundleShortVersionString', ID = 'CFBundleIdentifier', SEAL = ['--verify', '--deep', '--strict'];
// RENAME_SWAP (2) is not in Node, but the Mac's own script tool can call it
const SWAP = `ObjC.bindFunction('renamex_np', ['int', ['char *', 'char *', 'unsigned int']]);
function run(a) { if ($.renamex_np(a[0], a[1], 2) !== 0) throw new Error('The apps could not trade places'); }`;

// The app that can be replaced, or '' on a disk image, in the read-only place macOS runs some downloads from, or without the right to change the folder
function place(exe) {
  const app = path.resolve(exe, '../../..');
  try { fs.accessSync(path.dirname(app), fs.constants.W_OK); } catch { return ''; }
  return app.endsWith('.app') && !app.includes('/AppTranslocation/') ? app : '';
}

// Is this a whole copy of the same app in the right version, and can it start on this Mac? The signed hash was checked before it was unpacked
async function sound(dir, app, version, signal) {
  if (await info(dir, ID) !== await info(app, ID) || await info(dir, VERSION) !== version) throw new Error('This is another app or version');
  await run('/usr/bin/codesign', [...SEAL, dir], signal);
  await run(path.join(dir, 'Contents/MacOS', await info(dir, 'CFBundleExecutable')), ['--selftest'], signal);
}

async function unpack(u, file, app, signal) {
  const dir = fs.mkdtempSync(path.join(path.dirname(app), '.KeyCourier-'));
  try {
    await run('/usr/bin/tar', ['-xzf', file, '--strip-components', '1', '-C', dir], signal); fs.chmodSync(dir, 0o755);
    await sound(dir, app, u.version, signal);
    await run('/bin/sync', []); return dir;
  } catch (e) { await remove(dir); throw e; }
}

// After a start: deletes the old version, and returns an unpacked update that was not put in place
async function leftover(app, current) {
  let kept = null;
  for (const n of fs.readdirSync(path.dirname(app))) if (/^\.KeyCourier-\w{6}$/.test(n)) {
    const dir = path.join(path.dirname(app), n);
    try {
      const version = await info(dir, VERSION);
      if (!kept && newer(version, current) && fs.lstatSync(dir).uid === process.getuid()) { await sound(dir, app, version); kept = { version, dir }; continue; }
    } catch {}
    await remove(dir);
  }
  return kept;
}

// Runs while the app closes, so it does not wait for anything else
function swap(dir, app, current) {
  if (execFileSync('/usr/bin/plutil', about(app, VERSION)).toString().trim() !== current) throw new Error('Another copy has already updated the app');
  execFileSync('/usr/bin/codesign', [...SEAL, dir], { stdio: 'ignore', timeout: 30000 });
  execFileSync('/usr/bin/osascript', ['-l', 'JavaScript', '-e', SWAP, dir, app], { stdio: 'ignore', timeout: 10000 });
}

const start = (cmd, args) => new Promise((ok, no) => { const c = spawn(cmd, args, { detached: true, stdio: 'ignore' }); c.once('spawn', ok); c.once('error', no); c.unref(); });
// Opens the app again when this one has closed
const reopen = app => start('/bin/sh', ['-c', 'while kill -0 "$0" 2>/dev/null; do sleep 0.1; done; exec /usr/bin/open "$1"', String(process.pid), app]);
// Windows: the installer runs without a window, waits until the app has closed, and opens it again with /run
const setup = (file, again) => start(file, again ? ['/S', '/run'] : ['/S']);
// The .msi for work PCs adds this file. There the organization installs new versions, and the app must not do it
const managed = () => fs.existsSync(path.join(process.resourcesPath || '', 'managed'));
module.exports = { managed, check, download, have, same, clean, read, newer, place, unpack, leftover, swap, remove, reopen, setup, NAMES, RELEASES };
