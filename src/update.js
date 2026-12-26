// Finds and fetches new versions from GitHub. A new version is only accepted if it is signed with the key below,
// so nobody can send out a false update, even with access to the GitHub account.
const crypto = require('crypto'), fs = require('fs'), path = require('path');
const PUBLIC = 'MCowBQYDK2VwAyEASoB7ANSUaF/wc0v7ZZ1mVGmu+ECzCwh6fFtFPdMeNas=';
const RELEASES = 'https://github.com/patricklind/KeyCourier/releases';
const NAMES = { darwin: 'KeyCourier.pkg', win32: 'KeyCourier-Setup.exe' };

const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number), i = x.findIndex((n, k) => n !== y[k]); return i >= 0 && x[i] > y[i]; };

// update.json is { data, sig }: data is the text that was signed
function read(text, pub = PUBLIC) {
  const { data, sig } = JSON.parse(text);
  if (!crypto.verify(null, Buffer.from(data), crypto.createPublicKey({ key: Buffer.from(pub, 'base64'), type: 'spki', format: 'der' }), Buffer.from(sig, 'base64'))) throw new Error('The signature is wrong');
  const info = JSON.parse(data);
  if (!/^\d+\.\d+\.\d+$/.test(info.version)) throw new Error('The version number is wrong');
  return info;
}

// Returns the new version for this computer, or null if this one is the latest
async function check(current, get, { platform = process.platform, base = RELEASES, pub } = {}) {
  const r = await get(base + '/latest/download/update.json', { cache: 'no-store', signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const info = read(await r.text(), pub), f = info.files[platform], name = NAMES[platform];
  if (!f || !name || !newer(info.version, current)) return null;
  if (!/^[0-9a-f]{64}$/.test(f.sha256) || !(f.size > 0 && f.size < 1e9)) throw new Error('The file details are wrong');
  return { version: info.version, sha256: f.sha256, size: f.size, name, url: `${base}/download/v${info.version}/${name}` };
}

// Saves the file in dir and returns its path. A file that is not exactly the signed one is deleted
async function download(u, dir, get, onProgress = () => {}) {
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, u.name), stop = new AbortController(), hash = crypto.createHash('sha256');
  let timer; const alive = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(), 30000); }; // no data for 30 seconds
  let out, size = 0, done = false;
  try {
    alive();
    const r = await get(u.url, { signal: stop.signal }); if (!r.ok) throw new Error('HTTP ' + r.status);
    out = await fs.promises.open(file, 'wx', 0o600);
    for await (const part of r.body) {
      alive(); size += part.length; if (size > u.size) throw new Error('The file is too large');
      hash.update(part); await out.writeFile(part); onProgress(size / u.size);
    }
    if (size !== u.size || hash.digest('hex') !== u.sha256) throw new Error('The file is not the one that was signed');
    done = true; return file;
  } finally { clearTimeout(timer); if (out) await out.close(); if (!done) fs.rmSync(dir, { recursive: true, force: true }); }
}
module.exports = { check, download, read, newer, NAMES, RELEASES };
