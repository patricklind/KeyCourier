// Finds and fetches new versions from GitHub. A new version is only accepted if it is signed with the key below,
// so access to the GitHub account alone is not enough to send out a false update.
const crypto = require('crypto'), fs = require('fs'), path = require('path');
const PUBLIC = 'MCowBQYDK2VwAyEASoB7ANSUaF/wc0v7ZZ1mVGmu+ECzCwh6fFtFPdMeNas=';
const RELEASES = 'https://github.com/patricklind/KeyCourier/releases';
const NAMES = { darwin: 'KeyCourier.pkg', win32: 'KeyCourier-Setup.exe' };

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
async function check(current, get, { platform = process.platform, base = RELEASES, pub } = {}) {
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
module.exports = { check, download, same, clean, read, newer, NAMES, RELEASES };
