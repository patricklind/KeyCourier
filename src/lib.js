// All logic. Only reads PUBLIC keys; the private key never leaves the password manager.
const { spawn, execFile, execFileSync } = require('child_process');
const crypto = require('crypto'), fs = require('fs'), os = require('os'), path = require('path');
const HOME = os.homedir(), WIN = process.platform === 'win32', win = WIN && require('./win');
const BASE = WIN ? process.env.APPDATA || HOME : path.join(HOME, 'Library/Application Support'), DATA = path.join(BASE, 'KeyCourier');
const HIST = path.join(DATA, 'servers.txt'), SETTINGS = path.join(DATA, 'settings.json');
// The app used to be called "SSH til server". Copy saved servers, agents and settings from there; the old files are left alone
for (const [f, g] of [['servere.txt', 'servers.txt'], ['agenter.txt', 'agents.txt'], ['indstillinger.json', 'settings.json']]) {
  const from = path.join(BASE, WIN ? 'SSH til server' : 'SSH-noegle', f), to = path.join(DATA, g);
  try { if (fs.existsSync(from) && !fs.existsSync(to)) { fs.mkdirSync(DATA, { recursive: true }); fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL); } } catch {}
}
const DEFAULTS = { user: '', theme: 'system', setup: true, updates: true, vaults: [] };
const VAULT_IDS = ['1password', 'bitwarden', 'proton', 'keeper', ...(WIN ? [] : ['strongbox']), 'system'];
function cleanSettings(o) {
  o = o && typeof o === 'object' ? o : {};
  return { user: typeof o.user === 'string' && /^[A-Za-z0-9_][\w.-]*$/.test(o.user) ? o.user : '', theme: ['system', 'light', 'dark'].includes(o.theme) ? o.theme : 'system', setup: o.setup !== false, updates: o.updates !== false,
    vaults: VAULT_IDS.filter(id => Array.isArray(o.vaults) && o.vaults.includes(id)) }; // empty list = all
}
function getSettings() { try { return cleanSettings(JSON.parse(fs.readFileSync(SETTINGS, 'utf8'))); } catch { return { ...DEFAULTS }; } }
function setSettings(o) {
  let old = {}; const t = mustRead(SETTINGS); try { old = JSON.parse(t); } catch {}
  const s = cleanSettings({ ...cleanSettings(old), ...o });
  save(SETTINGS, JSON.stringify(s, null, 2) + '\n');
  return s;
}
const lines = f => read(f).split('\n').map(x => x.trim()).filter(Boolean);
// Before a file is rewritten: only a missing file counts as empty. Any other read error must stop the change, or the saved list would be lost
const mustRead = f => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return ''; throw e; } };
// Write beside the file and swap, so a full disk or a crash leaves the old one in place
const save = (f, text) => {
  fs.mkdirSync(DATA, { recursive: true });
  let to = f, mode = 0o600; // follow a link and keep the permissions
  try { to = fs.realpathSync(f); mode = fs.statSync(to).mode & 0o777; } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const n = to + '.new';
  try { fs.rmSync(n, { force: true }); fs.writeFileSync(n, text, { mode }); fs.renameSync(n, to); } catch (e) { fs.rmSync(n, { force: true }); throw e; }
};
const dropLine = (f, v) => { if (fs.existsSync(f)) save(f, mustRead(f).split('\n').map(x => x.trim()).filter(x => x && v !== null && x !== v).map(x => x + '\n').join('')); };
const saved = () => ({ servers: lines(HIST), agents: lines(AGENTS) });
const forget = (kind, v) => { dropLine(kind === 'agent' ? AGENTS : HIST, v); return saved(); };
const SSHDIR = path.join(HOME, '.ssh'), CONFIG = path.join(SSHDIR, 'config');
const KEYRE = /^(ssh-[a-z0-9-]+|ecdsa-[a-z0-9-]+|sk-[a-z0-9@.-]+)\s+([A-Za-z0-9+/]+=*)(?:\s+(.*))?$/;

const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };

function parseKey(line) {
  const m = KEYRE.exec(String(line).trim());
  if (!m) return null;
  const blob = Buffer.from(m[2], 'base64');
  // The key type is also stored inside the key itself; if they differ, it was copied wrong
  if (blob.length < 20 || blob.readUInt32BE(0) !== m[1].length || blob.toString('latin1', 4, 4 + m[1].length) !== m[1]) return null;
  return { type: m[1], key: m[1] + ' ' + m[2], name: (m[3] || '').trim() || 'Unnamed key',
    fp: 'SHA256:' + crypto.createHash('sha256').update(blob).digest('base64').replace(/=+$/, '') };
}

const VAULTS = [
  { id: '1password', where: 'Settings → Developer', name: '1Password', match: /1password/i, apps: ['1Password.app'], socks: ['Library/Group Containers/2BUA8C4S2C.com.1password/t/agent.sock'],
    hint: 'Turn on the SSH agent under Settings → Developer.' },
  { id: 'bitwarden', where: 'Settings → Enable SSH agent', name: 'Bitwarden', match: /bitwarden/i, apps: ['Bitwarden.app'], socks: ['.bitwarden-ssh-agent.sock', 'Library/Containers/com.bitwarden.desktop/Data/.bitwarden-ssh-agent.sock'],
    hint: 'Turn on Enable SSH agent in the settings.' },
  { id: 'proton', where: 'Settings → General', name: 'Proton Pass', match: /proton/i, apps: ['Proton Pass.app'], socks: ['.ssh/proton-pass-agent.sock'],
    hint: 'Turn on the SSH agent under Settings → General, and paste the command it shows below. Requires a paid plan.' },
  { id: 'keeper', where: 'Settings → Developer', name: 'Keeper', match: /keeper/i, apps: ['Keeper Password Manager.app', 'Keeper.app'], socks: [],
    hint: 'Turn on the SSH agent under Settings → Developer, and paste the command it shows below.' },
  { id: 'strongbox', name: 'Strongbox', match: /strongbox/i, apps: ['Strongbox.app', 'Strongbox Pro.app'], socks: ['Library/Group Containers/group.strongbox.mac.mcguill/agent.sock', '.strongbox/agent.sock'],
    hint: 'Turn on the SSH agent under App Preferences → SSH Agent. Requires Pro.' },
  { id: 'system', where: 'Tools → Settings → SSH Agent, and choose OpenSSH', name: 'KeePassXC', match: /keepassxc/i, apps: ['KeePassXC.app'], socks: [],
    hint: 'Turn on SSH Agent in the settings, and set the key itself to be added to the agent when the database is unlocked.' },
];
const AGENTS = path.join(DATA, 'agents.txt');
const isSock = f => { try { return fs.statSync(f).isSocket(); } catch { return false; } };
const appPath = v => { for (const d of ['/Applications', path.join(HOME, 'Applications')]) for (const a of v.apps) if (fs.existsSync(path.join(d, a))) return path.join(d, a); return ''; };

// Finds the path in "export SSH_AUTH_SOCK=…", "IdentityAgent …" or a plain path
function sockPath(text) {
  if (WIN) { const m = /[\\/]{2}[.?][\\/]pipe[\\/]([\w.\-\\/]+)/i.exec(String(text || '')); return m ? '\\\\.\\pipe\\' + m[1].replace(/\//g, '\\') : ''; }
  let t = String(text || '').trim();
  const m = /SSH_AUTH_SOCK(?:ET)?["']?\s*[= ]\s*(.+)$/m.exec(t) || /^\s*IdentityAgent\s*[= ]\s*(.+)$/im.exec(t);
  if (m) t = m[1].trim();
  const q = /^"([^"]*)"|^'([^']*)'/.exec(t);
  t = q ? q[1] ?? q[2] : /^(?:\\.|[^\s;\\]| (?=Containers\/))*/.exec(t)[0].replace(/\\(.)/g, '$1');
  t = t.replace(/^~(?=\/)|^\$HOME(?=\/)|^\$\{HOME\}(?=\/)/, () => HOME);
  return path.isAbsolute(t) && !/["%$\r\n]/.test(t) ? t : '';
}

async function winAgents() {
  const list = [...new Set([sockPath(process.env.SSH_AUTH_SOCK), win.PIPE, ...read(AGENTS).split('\n').map(sockPath)].filter(Boolean))], out = [];
  for (const sock of list) if (await win.identities(sock)) out.push({ sock, id: 'win', name: 'your password manager', system: sock === win.PIPE });
  return out;
}
function agents() {
  if (WIN) return winAgents();
  const found = [], seen = new Set(), only = getSettings().vaults;
  const add = (sock, v, system) => {
    if (!sock || !isSock(sock)) return;
    let real = sock; try { real = fs.realpathSync(sock); } catch {}
    if (seen.has(real)) return;
    v = v || VAULTS.find(x => x.match.test(sock)) || (system ? VAULTS.find(x => x.id === 'system') : { id: 'other', name: 'Other agent' });
    if (only.length && v.id !== 'other' && !only.includes(v.id)) return; // apps the user did not choose are never asked
    seen.add(real);
    found.push({ sock, id: v.id, name: v.id === 'system' && !appPath(v) ? 'The Mac’s own agent' : v.name, system: !!system });
  };
  for (const v of VAULTS) for (const s of v.socks) add(path.join(HOME, s), v);
  for (const l of lines(AGENTS)) add(path.isAbsolute(l) ? l : sockPath(l)); // saved paths may hold spaces
  for (const f of ['.zshenv', '.zprofile', '.zshrc', '.bash_profile', '.bashrc', '.profile'])
    for (const l of read(path.join(HOME, f)).split('\n')) if (/^\s*(export\s+|launchctl\s+setenv\s+["']?)?SSH_AUTH_SOCK/.test(l)) add(sockPath(l));
  for (const l of read(CONFIG).split(/\r?\n/)) if (/^\s*IdentityAgent\s/i.test(l)) add(sockPath(l));
  add(process.env.SSH_AUTH_SOCK, null, true);
  return found;
}
async function addAgent(text) {
  const p = sockPath(text);
  if (!p) return 'That does not look like a path or command for an SSH agent.';
  if (WIN ? !await win.identities(p) : !isSock(p)) return 'No agent is running at that path. Check that the password manager is open and its agent is turned on.';
  fs.mkdirSync(DATA, { recursive: true });
  try { save(AGENTS, [...mustRead(AGENTS).split('\n').filter(x => x && x !== p), p].join('\n') + '\n'); }
  catch { return 'The agent could not be saved. Check that the disk is not full, and try again.'; }
  // If only some apps are chosen, add the new agent's app, or it would stay hidden
  const only = getSettings().vaults, v = VAULTS.find(x => x.match.test(p));
  if (only.length && v && !only.includes(v.id)) setSettings({ vaults: [...only, v.id] });
  return '';
}
function agentKeys(a) {
  if (WIN) return win.identities(a.sock).then(l => (l || []).map(parseKey).filter(Boolean).map(k => ({ ...k, agent: a.sock, vault: '' })));
  return new Promise(done => execFile('ssh-add', ['-L'], { env: { ...process.env, SSH_AUTH_SOCK: a.sock }, timeout: 10000 }, (err, out) =>
    done(String(out).split('\n').map(parseKey).filter(Boolean).map(k => ({ ...k, agent: a.sock, vault: a.name })))));
}
function winHint(answers) {
  const only = getSettings().vaults, pick = VAULTS.filter(v => VAULT_IDS.includes(v.id) && (!only.length || only.includes(v.id)));
  const kp = pick.some(v => v.id === 'system'), own = pick.filter(v => v.id !== 'system').map(v => v.name);
  const names = own.length > 1 ? own.slice(0, -1).join(', ') + ' and ' + own.at(-1) : own[0];
  return [answers ? 'The agent answers but shares no keys. Unlock your password manager and check that it holds an SSH key.' : 'No SSH agent answers. Turn it on in your password manager.',
    only.length ? pick.map(v => `${v.name}: ${v.where}.`).join(' ') : '',
    names ? `For ${names}, the OpenSSH Authentication Agent service must be stopped and set to Disabled in Services. Then restart the password manager.` : '',
    kp ? `For KeePassXC, ${names ? 'the same service' : 'the OpenSSH Authentication Agent service'} must instead be started and set to Automatic.`.replace(names ? /^$/ : ' instead', '') : '',
    pick.length > 1 ? 'Windows can only use one SSH agent at a time.' : ''].filter(Boolean).join(' ');
}
function vaultChoices() {
  const only = getSettings().vaults;
  return VAULTS.filter(v => VAULT_IDS.includes(v.id)).map(v => ({ id: v.id, on: only.includes(v.id), name: v.id === 'system' && !WIN ? 'KeePassXC and the Mac’s own agent' : v.name,
    found: !WIN && (!!appPath(v) || v.socks.some(f => isSock(path.join(HOME, f)))) }));
}
async function listKeys() {
  const as = await agents(), lists = await Promise.all(as.map(agentKeys)), seen = new Set(), keys = [];
  for (const k of lists.flat()) if (!seen.has(k.key)) { seen.add(k.key); keys.push(k); }
  if (WIN) return { keys, vaults: [{ id: 'win', name: 'SSH agent in Windows', agent: as.length > 0, keys: keys.length, installed: true, open: 'Open Services',
    hint: winHint(as.length > 0) }] };
  const only = getSettings().vaults;
  const count = id => as.reduce((n, a, i) => n + (a.id === id ? lists[i].length : 0), 0);
  const vaults = VAULTS.map(v => ({ id: v.id, name: v.name, hint: v.hint, installed: !!appPath(v), agent: as.some(a => a.id === v.id), keys: count(v.id) }))
    .filter(v => only.length ? only.includes(v.id) : v.installed || (v.id === 'system' ? v.keys : v.agent))
    .map(v => v.installed || v.agent ? v : { ...v, hint: 'This app is not installed on your Mac. Install it first. ' + v.hint }).map(v => v.id === 'system' && !v.installed && v.keys ? { ...v, name: 'The Mac’s own agent' } : v);
  if (as.some(a => a.id === 'other')) vaults.push({ id: 'other', name: 'Other agent', hint: '', installed: false, agent: true, keys: count('other') });
  return { keys, vaults };
}
const vaultApp = id => { const v = VAULTS.find(x => x.id === id); return v ? appPath(v) : ''; };

const MARKS = ['KeyCourier', 'SSH-nøgle til server']; // the last one was used before the app was renamed
function configHosts() {
  const r = []; let own = false; // the app's own blocks are not aliases
  for (const l of read(CONFIG).split(/\r?\n/)) {
    if (MARKS.some(m => l.startsWith(`# >>> ${m}: `))) own = true; else if (MARKS.some(m => l.startsWith(`# <<< ${m}: `))) own = false;
    if (own) continue;
    const m = /^\s*host(?:\s*=\s*|\s+)([^#]+)/i.exec(l);
    if (m) r.push(...m[1].trim().split(/\s+/).filter(h => /^[A-Za-z0-9][\w.-]*$/.test(h)));
  }
  return r;
}
function listServers() {
  const hist = read(HIST).split('\n').map(s => s.trim()).filter(Boolean);
  const covered = new Set(hist.map(s => s.replace(/^.*@/, '').replace(/:\d+$/, '')));
  return [...new Set([...hist, ...configHosts().filter(h => !covered.has(h))])].slice(0, 20);
}

function parseServer(text) {
  let label = String(text || '').trim().replace(/^ssh\s+/i, '').trim();
  const std = getSettings().user;
  if (std && label && !label.includes('@') && !configHosts().includes(label.replace(/:\d+$/, ''))) label = std + '@' + label;
  const m = /^(?:([A-Za-z0-9_][\w.-]*)@)?([A-Za-z0-9][\w.-]*)(?::(\d{1,5}))?$/.exec(label);
  if (!m) return { error: 'Enter your username, @ and the server’s address, for example root@192.168.1.10' };
  if (!m[1] && !configHosts().includes(m[2])) return { error: 'Enter the username too, for example root@' + label };
  if (m[3] && (+m[3] < 1 || +m[3] > 65535)) return { error: 'The port must be between 1 and 65535.' };
  return { label, dest: (m[1] ? m[1] + '@' : '') + m[2], host: m[2], port: m[3] || '' };
}

function explain(err, s) {
  if (/REVOKED HOST KEY/.test(err)) return 'The server’s key is marked as revoked on your computer, so the app will not connect. Ask whoever runs the server before you do anything.';
  if (/IDENTIFICATION HAS CHANGED/.test(err)) return `The server has a new identity since your computer last saw it. If it was reinstalled, run ssh-keygen -R '${(/Host key for ([\w.:[\]-]+) has changed/.exec(err) || [])[1] || (s.port ? `[${s.host}]:${s.port}` : s.host)}' in Terminal and try again. Otherwise, find out why first.`;
  if (/requested strict checking/.test(err)) return 'Your SSH settings only allow servers your computer already knows, and it does not know this one. Nothing was changed.';
  if (/host certificates/.test(err)) return 'Your computer checks this server with a certificate, and the Windows version does not support that yet.';
  if (/No route to host|Network is unreachable/.test(err)) return 'Your computer cannot reach the server. Check the address and the network' + (WIN ? '.' : ', and that the app is allowed under System Settings → Privacy & Security → Local Network.');
  if (/timed out/i.test(err)) return 'The server does not answer. Check the address and whether you need to be on a VPN.';
  if (/Connection refused/.test(err)) return 'The server is there but refused the connection. Check the address, or ask whoever runs it whether SSH is turned on.';
  if (/Could not resolve/.test(err)) return 'That server name could not be found. Check the spelling and your network.';
  if (/Host key verification failed/.test(err)) return 'The server was not approved, so nothing was changed.';
  if (/Too many authentication failures/.test(err)) return 'The server refused after too many login attempts. Check the password and try again.';
  if (/Permission denied/.test(err)) return 'The server refused the login. Check the username and password, and whether the server allows password login.';
  if (/ProxyJump/.test(err)) return 'The server is set up with ProxyJump, which the Windows version does not support yet.';
  if (!err || /Connection (closed|reset|lost)|ECONNRESET/i.test(err)) return 'The server closed the connection. It may have waited too long for the password. Try again.';
  return 'Something went wrong on the way to the server.';
}

const REMOTE = `exec sh -c 'umask 077; cd || exit 1; IFS= read -r l || exit 1; k=\${l% *}; f=.ssh/authorized_keys; mkdir -p .ssh && touch "$f" || exit 1; if grep -v "^ *#" "$f" | grep -qF -- "$k"; then r=KEY_EXISTS; else if [ -s "$f" ] && [ -n "$(tail -c 1 "$f")" ]; then echo >> "$f" || exit 1; fi; printf "%s\\n" "$l" >> "$f" || exit 1; r=KEY_ADDED; fi; chmod go-w .ssh "$f"; command -v restorecon >/dev/null 2>&1 && restorecon -F .ssh "$f" >/dev/null 2>&1; echo $r; exit 0'`;

// ssh runs this small script when it wants to ask something. The answer goes through
// a pipe (fifo), so the password is never written to disk.
const ASKPASS = `#!/bin/sh
d=\${0%/*}
printf '%s' "$1" >"$d/req.tmp" && mv "$d/req.tmp" "$d/req"
IFS= read -r a <"$d/ans"
case $a in x*) printf '%s\\n' "\${a#x}" ;; *) exit 1 ;; esac
`;

// Who is asking? ssh puts "(user@host) " in front of text the server wrote itself, so it cannot pose as ssh or the app
const promptKind = t => /^The authenticity of host /.test(t) ? 'hostkey' : /^Enter passphrase for /.test(t) ? 'passphrase' : /^\S+@\S+'s password:/.test(t) ? 'password' : 'server';

class Job {
  constructor(onPrompt) { this.onPrompt = onPrompt; this.cancelled = false; this.child = null; }
  cancel() { this.cancelled = true; this.kill(); }
  kill() { if (this.closer) this.closer(); if (this.child) try { process.kill(-this.child.pid, 'SIGTERM'); } catch {} }

  ssh(args, input, timeout) {
    if (this.cancelled) return Promise.resolve({ code: -1, out: '', err: '' });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sshtil-'));
    fs.writeFileSync(path.join(dir, 'askpass'), ASKPASS, { mode: 0o700 });
    execFileSync('mkfifo', ['-m', '600', path.join(dir, 'ans')]);
    return new Promise(done => {
      let out = '', err = '', open = true, tries = 0, last = '';
      const child = this.child = spawn('ssh', args, { detached: true, stdio: ['pipe', 'pipe', 'pipe'],
        env: { ...process.env, SSH_ASKPASS: path.join(dir, 'askpass'), SSH_ASKPASS_REQUIRE: 'force', DISPLAY: process.env.DISPLAY || ':0', LC_ALL: 'C' } });
      // Opens the pipe without waiting: if ssh is gone, the write must never hang
      const send = (f, text, n = 0) => {
        if (!open || this.cancelled) return;
        fs.open(f, fs.constants.O_WRONLY | fs.constants.O_NONBLOCK, (e, fd) => {
          if (e) { if (e.code === 'ENXIO' && n < 100) setTimeout(() => send(f, text, n + 1), 30); return; }
          fs.write(fd, text, () => fs.close(fd, () => {}));
        });
      };
      const poll = setInterval(async () => {
        const f = path.join(dir, 'req');
        if (!fs.existsSync(f)) return;
        const text = read(f); fs.unlinkSync(f);
        const kind = promptKind(text);
        tries = text === last ? tries + 1 : 1; last = text;
        const a = await this.onPrompt({ kind, text, retry: kind !== 'hostkey' && tries > 1 });
        send(path.join(dir, 'ans'), (a === null ? '!' : 'x' + String(a).replace(/[\r\n]/g, '')) + '\n');
      }, 80);
      const timer = timeout && setTimeout(() => this.kill(), timeout);
      const end = code => {
        if (!open) return;
        open = false; clearInterval(poll); clearTimeout(timer); this.child = null;
        fs.rmSync(dir, { recursive: true, force: true });
        done({ code, out, err: err.trim() });
      };
      // A server that never stops talking must not fill the memory
      child.stdout.on('data', d => { if (out.length < 1e6) out += d; else this.kill(); });
      child.stderr.on('data', d => { if (err.length < 1e6) err += d; else this.kill(); });
      child.on('error', e => { err += e.message; end(-1); });
      child.on('close', end);
      child.stdin.on('error', () => {});
      child.stdin.end(input || '');
    });
  }
}

const pubName = (key, pre = 'keycourier') => `${pre}_${crypto.createHash('sha256').update(key).digest('hex').slice(0, 12)}.pub`;
const blockName = s => s.dest + (s.port ? ':' + s.port : '');
// Is Terminal already set up to use the key for exactly this user, server and port?
function hasConfig(s, key) {
  const l = read(CONFIG).split(/\r?\n/), at = (c, from) => l.findIndex((x, i) => i >= from && MARKS.some(m => x === `# ${c} ${m}: ${blockName(s)}`)), a = at('>>>', 0), b = at('<<<', a);
  return a >= 0 && b > a && ['keycourier', 'ssh-til-server'].some(p => l.slice(a, b).includes('  IdentityFile ~/.ssh/' + pubName(key, p))); // the last one is the old name
}

// Adds (or replaces) a block at the top of ~/.ssh/config. It only applies to the chosen user and port on the server.
// Blocks for other users and ports stay, including those from older versions whose marker only held the host name.
function saveConfig(s, key, agent) {
  const pub = pubName(key);
  fs.mkdirSync(SSHDIR, { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(SSHDIR, pub), key + ' keycourier\n', { mode: 0o600 });
  // latin1 keeps every byte, whatever encoding the file uses
  const raw = t => Buffer.from(t, 'utf8').toString('latin1');
  const user = s.dest.includes('@') ? s.dest.split('@')[0] : '', who = blockName(s);
  const mark = (c, n) => MARKS.map(m => raw(`# ${c} ${m}: ${n}`));
  const start = mark('>>>', who), stop = mark('<<<', who);
  // The port ssh uses when no -p is given
  let std = ''; if (!WIN) try { std = (/^port (\d+)$/m.exec(execFileSync('ssh', ['-G', '-F', CONFIG, '--', s.dest], { stdio: ['ignore', 'pipe', 'ignore'], timeout: 10000 })) || [])[1]; } catch {}
  // A block for the same server that is narrower than the new one: it names a user or a port, and the new one does not
  const narrower = l => {
    const m = MARKS.map(x => raw(`# >>> ${x}: `)).find(x => l.startsWith(x)), n = m && /^(?:(.+)@)?([^@:]+)(?::(\d+))?$/.exec(l.slice(m.length));
    return !!n && n[2] === s.host && (user ? !WIN && n[1] === user && !s.port && !!n[3] && !['22', std].includes(n[3]) : !!n[1] || (!WIN && !s.port && !!n[3]));
  };
  const old = fs.existsSync(CONFIG) ? fs.readFileSync(CONFIG, 'latin1') : '';
  let skip = false, up = false, port = '';
  const first = [], kept = []; // first: narrower blocks must come before the new one, since ssh uses the first match
  for (const x of old.split('\n')) {
    const l = x.replace(/\r$/, '');
    const inside = skip || up;
    if (start.includes(l)) skip = true; else if (narrower(l)) up = true;
    // The block ended with Match all. Leave one behind, or the lines below would belong to the user's Host above
    if (!inside && (skip || up) && kept.some(y => /^\s*(host|match)\b/i.test(y)) && !/^Match all\r?$/.test(kept.at(-1))) kept.push('Match all');
    if (!skip) (up ? first : kept).push(x); else if (!s.port && /^  Port \d+$/.test(l)) port = l; // older versions kept the port here
    if (stop.includes(l)) skip = false; else if (MARKS.some(m => l.startsWith(raw(`# <<< ${m}: `)))) up = false;
  }
  if (skip || up) throw new Error('An earlier block in ~/.ssh/config is missing its end line.');
  const ident = WIN ? (agent.system ? '  IdentityAgent ' + win.PIPE.replace(/\\/g, '/') : `  IdentityAgent ${agent.sock.replace(/\\/g, '/')}`) : agent.system ? '  IdentityAgent SSH_AUTH_SOCK' : `  IdentityAgent "${agent.sock}"`;
  // ssh cannot pick a block by port, so a small test does it. If ~/.ssh/config already sets that port for the server,
  // %p is still 22 this early when no -p is given. On Windows the newest block simply comes first
  let only = '';
  if (s.port && !WIN) {
    only = ` exec "test %p = ${+s.port}${std === String(+s.port) && std !== '22' ? ' -o %p = 22' : ''}"`;
  }
  const block = ['# >>> KeyCourier: ' + who, user || only ? `Match originalhost ${s.host}${user ? ' user ' + user : ''}${only}` : `Host ${s.host}`, ...(port ? [port] : []), `  IdentityFile ~/.ssh/${pub}`, '  IdentitiesOnly yes',
    ...(ident ? [ident] : []), 'Match all', '# <<< KeyCourier: ' + who].map(raw);
  let text = [...first, ...block, ...kept].join('\n'); if (!text.endsWith('\n')) text += '\n';
  if (text === old) return;
  const tmp = path.join(SSHDIR, `.config-test-${process.pid}`);
  try {
    fs.writeFileSync(tmp, text, { encoding: 'latin1', mode: 0o600 });
    const exe = WIN ? win.sshExe() : 'ssh';
    if (exe) execFileSync(exe, [...(s.port ? ['-p', s.port] : []), '-G', '-F', tmp, '--', s.dest], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  } finally { fs.rmSync(tmp, { force: true }); }
  if (old) fs.copyFileSync(CONFIG, `${CONFIG}.backup-${new Date().toISOString().replace(/[:.]/g, '-')}`);
  fs.writeFileSync(CONFIG, text, { encoding: 'latin1', mode: 0o600 });
}

function remember(label) {
  save(HIST, [label, ...mustRead(HIST).split('\n').filter(x => x && x !== label)].slice(0, 20).join('\n') + '\n');
}

// Does the user's own ssh config refuse unknown servers? Then the app must not soften it to a question
const strict = (s, port) => new Promise(done => execFile('ssh', [...port, '-G', '--', s.dest], { timeout: 10000 }, (e, out) => done(/^stricthostkeychecking (true|yes)$/m.test(String(out)))));

// onStep(step, state, text): state = run | ok | warn | fail
async function copyKey(job, { key, server, setup, agent: want }, onStep) {
  const s = parseServer(server), k = parseKey(key);
  const plain = ['-o', 'ControlMaster=no', '-o', 'ControlPath=none', '-o', 'RemoteCommand=none', '-o', 'RequestTTY=no',
    '-o', 'ForwardAgent=no', '-o', 'ClearAllForwardings=yes']; // the user's own settings must not get in the way, or let the server use the agent
  if (s.error) return { ok: false, message: s.error };
  if (!k) return { ok: false, message: 'That does not look like a public SSH key.' };
  const port = s.port ? ['-p', s.port] : [];
  onStep('copy', 'run', `Putting the key on ${s.label}`);
  const r = WIN ? await win.run(job, s, { command: REMOTE, input: k.key + ' keycourier\n', agent: (await agents())[0]?.sock }) : await job.ssh([...port, '-o', 'ConnectTimeout=15', ...plain, '-o', 'LogLevel=ERROR', ...(await strict(s, port) ? [] : ['-o', 'StrictHostKeyChecking=ask']), '-o', 'PreferredAuthentications=keyboard-interactive,password,publickey', '--', s.dest, REMOTE], k.key + ' keycourier\n');
  if (job.cancelled) return { cancelled: true };
  const added = /KEY_ADDED/.test(r.out);
  if (!added && !/KEY_EXISTS/.test(r.out)) {
    onStep('copy', 'fail', 'The key was not copied');
    return { ok: false, message: r.code > 0 && r.code !== 255 ? 'The app logged in but could not save the key in ~/.ssh on the server. Check that the user can write there.' : explain(r.err, s), detail: r.err || `ssh exited with code ${r.code}` };
  }
  onStep('copy', 'ok', added ? 'The key is on the server' : 'The key was already there');
  try { remember(s.label); } catch {}

  if (WIN && !win.canTest(k.key)) {
    onStep('test', 'warn', 'Login was not tested');
    return { ok: false, copied: true, message: 'The key is on the server, but the Windows version cannot test this type of key.' };
  }
  // Find the agent that holds the key (also when it was pasted by hand)
  const as = await agents(); let agent = as.find(a => a.sock === want);
  if (!agent) { const l = await Promise.all(as.map(agentKeys)); agent = as[l.findIndex(x => x.some(y => y.key === k.key))]; }
  if (job.cancelled) return { cancelled: true, copied: true };
  if (!agent) {
    onStep('test', 'warn', 'Login was not tested');
    return { ok: false, copied: true, message: 'The key is on the server. The app cannot test the login because no SSH agent on your computer has that key.' };
  }
  onStep('test', 'run', `Testing the login. Approve it in ${agent.name} if asked`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sshtil-')), pub = path.join(dir, 'key.pub');
  fs.writeFileSync(pub, k.key + '\n', { mode: 0o600 });
  const t = WIN ? await win.run(job, s, { command: 'exit 0', key: k.key, agent: agent.sock }) : await job.ssh([...port, '-v', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', ...plain, '-o', 'FingerprintHash=sha256', '-o', 'PreferredAuthentications=publickey', '-o', 'IdentitiesOnly=yes', '-o', `IdentityAgent="${agent.sock}"`, '-i', pub, '--', s.dest, 'exit 0'], '', 90000);
  fs.rmSync(dir, { recursive: true, force: true });
  if (job.cancelled) return { cancelled: true, copied: true };
  // -v shows which key the server accepted. It must be the chosen one, not another from ~/.ssh/config
  if (!WIN && t.code === 0 && !t.err.split('\n').some(l => /Server accepts key/.test(l) && l.includes(k.fp))) t.code = -2;
  t.err = t.err.split('\n').filter(l => !/^(debug\d:|OpenSSH_)/.test(l)).join('\n').trim();
  if (t.code !== 0) {
    onStep('test', 'warn', 'Login with the key did not work');
    return { ok: false, copied: true, message: `The key is on the server, but the test failed. Check that ${agent.name} is unlocked and that you approved. Otherwise, the server may not allow login with keys.`, detail: t.err };
  }
  onStep('test', 'ok', 'Login with the key works');
  const cmd = 'ssh ' + (s.port ? `-p ${s.port} ` : '') + s.dest;
  if (!setup) return agent.system || hasConfig(s, k.key) ? { ok: true, command: cmd } : { ok: true, message: 'The key works, but Terminal is not set up to use it. To do that, select “Set up Terminal to use the key” and add the key again.' };
  onStep('config', 'run', 'Setting up Terminal');
  try { saveConfig(s, k.key, agent); } catch (e) {
    onStep('config', 'warn', 'Terminal was not set up');
    return { ok: false, copied: true, message: 'The key works, but ~/.ssh/config could not be changed.', detail: String(e.stderr || e.message) };
  }
  onStep('config', 'ok', 'Terminal now uses the key');
  return { ok: true, command: cmd };
}
module.exports = { vaultChoices, getSettings, setSettings, saved, forget, VAULTS, agents, addAgent, sockPath, vaultApp, listKeys, listServers, parseServer, parseKey, copyKey, saveConfig, explain, promptKind, Job };
