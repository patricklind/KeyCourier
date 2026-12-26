// Al logik. Læser kun OFFENTLIGE nøgler; den private forlader aldrig password-appen.
const { spawn, execFile, execFileSync } = require('child_process');
const crypto = require('crypto'), fs = require('fs'), os = require('os'), path = require('path');
const HOME = os.homedir(), WIN = process.platform === 'win32', win = WIN && require('./win');
const DATA = WIN ? path.join(process.env.APPDATA || HOME, 'SSH til server') : path.join(HOME, 'Library/Application Support/SSH-noegle');
const HIST = path.join(DATA, 'servere.txt'), SETTINGS = path.join(DATA, 'indstillinger.json');
const DEFAULTS = { user: '', theme: 'system', setup: true, vaults: [] };
const VAULT_IDS = ['1password', 'bitwarden', 'proton', 'keeper', ...(WIN ? [] : ['strongbox']), 'system'];
function cleanSettings(o) {
  o = o && typeof o === 'object' ? o : {};
  return { user: typeof o.user === 'string' && /^[A-Za-z0-9_][\w.-]*$/.test(o.user) ? o.user : '', theme: ['system', 'light', 'dark'].includes(o.theme) ? o.theme : 'system', setup: o.setup !== false,
    vaults: VAULT_IDS.filter(id => Array.isArray(o.vaults) && o.vaults.includes(id)) }; // tom liste = alle
}
function getSettings() { try { return cleanSettings(JSON.parse(fs.readFileSync(SETTINGS, 'utf8'))); } catch { return { ...DEFAULTS }; } }
function setSettings(o) {
  const s = cleanSettings({ ...getSettings(), ...o });
  fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(SETTINGS, JSON.stringify(s, null, 2) + '\n');
  return s;
}
const lines = f => read(f).split('\n').map(x => x.trim()).filter(Boolean);
const dropLine = (f, v) => { if (fs.existsSync(f)) fs.writeFileSync(f, lines(f).filter(x => v !== null && x !== v).map(x => x + '\n').join('')); };
const saved = () => ({ servers: lines(HIST), agents: lines(AGENTS) });
const forget = (kind, v) => { dropLine(kind === 'agent' ? AGENTS : HIST, v); return saved(); };
const SSHDIR = path.join(HOME, '.ssh'), CONFIG = path.join(SSHDIR, 'config');
const KEYRE = /^(ssh-[a-z0-9-]+|ecdsa-[a-z0-9-]+|sk-[a-z0-9@.-]+)\s+([A-Za-z0-9+/]+=*)(?:\s+(.*))?$/;

const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };

function parseKey(line) {
  const m = KEYRE.exec(String(line).trim());
  if (!m) return null;
  const blob = Buffer.from(m[2], 'base64');
  // Nøglens type står også inde i selve nøglen; passer de ikke, er den kopieret forkert
  if (blob.length < 20 || blob.readUInt32BE(0) !== m[1].length || blob.toString('latin1', 4, 4 + m[1].length) !== m[1]) return null;
  return { type: m[1], key: m[1] + ' ' + m[2], name: (m[3] || '').trim() || 'Nøgle uden navn',
    fp: 'SHA256:' + crypto.createHash('sha256').update(blob).digest('base64').replace(/=+$/, '') };
}

const VAULTS = [
  { id: '1password', where: 'Indstillinger → Udvikler', name: '1Password', match: /1password/i, apps: ['1Password.app'], socks: ['Library/Group Containers/2BUA8C4S2C.com.1password/t/agent.sock'],
    hint: 'Slå SSH-agenten til under Indstillinger → Udvikler.' },
  { id: 'bitwarden', where: 'Settings → Enable SSH agent', name: 'Bitwarden', match: /bitwarden/i, apps: ['Bitwarden.app'], socks: ['.bitwarden-ssh-agent.sock', 'Library/Containers/com.bitwarden.desktop/Data/.bitwarden-ssh-agent.sock'],
    hint: 'Slå SSH-agenten (Enable SSH agent) til i indstillingerne.' },
  { id: 'proton', where: 'Settings → General', name: 'Proton Pass', match: /proton/i, apps: ['Proton Pass.app'], socks: ['.ssh/proton-pass-agent.sock'],
    hint: 'Slå SSH-agenten til under Settings → General, og indsæt kommandoen, den viser, nedenfor. Kræver et betalt abonnement.' },
  { id: 'keeper', where: 'Settings → Developer', name: 'Keeper', match: /keeper/i, apps: ['Keeper Password Manager.app', 'Keeper.app'], socks: [],
    hint: 'Slå SSH-agenten til under Settings → Developer, og indsæt kommandoen, den viser, nedenfor.' },
  { id: 'strongbox', name: 'Strongbox', match: /strongbox/i, apps: ['Strongbox.app', 'Strongbox Pro.app'], socks: ['Library/Group Containers/group.strongbox.mac.mcguill/agent.sock', '.strongbox/agent.sock'],
    hint: 'Slå SSH-agenten til under App Preferences → SSH Agent. Kræver Pro.' },
  { id: 'system', where: 'Tools → Settings → SSH Agent, og vælg OpenSSH', name: 'KeePassXC', match: /keepassxc/i, apps: ['KeePassXC.app'], socks: [],
    hint: 'Slå SSH Agent til i indstillingerne, og vælg på selve nøglen, at den føjes til agenten, når databasen låses op.' },
];
const AGENTS = path.join(DATA, 'agenter.txt');
const isSock = f => { try { return fs.statSync(f).isSocket(); } catch { return false; } };
const appPath = v => { for (const d of ['/Applications', path.join(HOME, 'Applications')]) for (const a of v.apps) if (fs.existsSync(path.join(d, a))) return path.join(d, a); return ''; };

// Finder stien i "export SSH_AUTH_SOCK=…", "IdentityAgent …" eller en ren sti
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
  for (const sock of list) if (await win.identities(sock)) out.push({ sock, id: 'win', name: 'din password-app', system: sock === win.PIPE });
  return out;
}
function agents() {
  if (WIN) return winAgents();
  const found = [], seen = new Set(), only = getSettings().vaults;
  const add = (sock, v, system) => {
    if (!sock || !isSock(sock)) return;
    let real = sock; try { real = fs.realpathSync(sock); } catch {}
    if (seen.has(real)) return;
    v = v || VAULTS.find(x => x.match.test(sock)) || (system ? VAULTS.find(x => x.id === 'system') : { id: 'other', name: 'Anden agent' });
    if (only.length && v.id !== 'other' && !only.includes(v.id)) return; // fravalgte apps bliver slet ikke spurgt
    seen.add(real);
    found.push({ sock, id: v.id, name: v.id === 'system' && !appPath(v) ? 'Mac’ens egen agent' : v.name, system: !!system });
  };
  for (const v of VAULTS) for (const s of v.socks) add(path.join(HOME, s), v);
  for (const l of read(AGENTS).split('\n')) add(sockPath(l));
  for (const f of ['.zshenv', '.zprofile', '.zshrc', '.bash_profile', '.bashrc', '.profile'])
    for (const l of read(path.join(HOME, f)).split('\n')) if (/^\s*(export\s+|launchctl\s+setenv\s+["']?)?SSH_AUTH_SOCK/.test(l)) add(sockPath(l));
  for (const l of read(CONFIG).split(/\r?\n/)) if (/^\s*IdentityAgent\s/i.test(l)) add(sockPath(l));
  add(process.env.SSH_AUTH_SOCK, null, true);
  return found;
}
async function addAgent(text) {
  const p = sockPath(text);
  if (!p) return 'Det ligner ikke en sti eller kommando til en SSH-agent.';
  if (WIN ? !await win.identities(p) : !isSock(p)) return 'Der kører ingen agent på den sti. Tjek, at password-appen er åben, og at agenten er slået til.';
  fs.mkdirSync(DATA, { recursive: true });
  const l = read(AGENTS).split('\n').filter(x => x && x !== p);
  fs.writeFileSync(AGENTS, [...l, p].join('\n') + '\n');
  // Har man valgt bestemte apps, skal den nye agents app med, ellers ville den være skjult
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
  const names = own.length > 1 ? own.slice(0, -1).join(', ') + ' og ' + own.at(-1) : own[0];
  return [answers ? 'Agenten svarer, men deler ingen nøgler. Lås din password-app op, og tjek, at der ligger en SSH-nøgle i den.' : 'Der svarer ingen SSH-agent. Slå den til i din password-app.',
    only.length ? pick.map(v => `${v.name}: ${v.where}.`).join(' ') : '',
    names ? `Til ${names} skal tjenesten OpenSSH Authentication Agent være stoppet og sat til Deaktiveret i Tjenester. Genstart derefter password-appen.` : '',
    kp ? `Til KeePassXC skal ${names ? 'den derimod' : 'tjenesten OpenSSH Authentication Agent'} være sat til Automatisk og startet.` : '',
    pick.length > 1 ? 'Windows kan kun bruge én SSH-agent ad gangen.' : ''].filter(Boolean).join(' ');
}
function vaultChoices() {
  const only = getSettings().vaults;
  return VAULTS.filter(v => VAULT_IDS.includes(v.id)).map(v => ({ id: v.id, on: only.includes(v.id), name: v.id === 'system' && !WIN ? 'KeePassXC og Mac’ens egen agent' : v.name,
    found: !WIN && (!!appPath(v) || v.socks.some(f => isSock(path.join(HOME, f)))) }));
}
async function listKeys() {
  const as = await agents(), lists = await Promise.all(as.map(agentKeys)), seen = new Set(), keys = [];
  for (const k of lists.flat()) if (!seen.has(k.key)) { seen.add(k.key); keys.push(k); }
  if (WIN) return { keys, vaults: [{ id: 'win', name: 'SSH-agent i Windows', agent: as.length > 0, keys: keys.length, installed: true, open: 'Åbn Tjenester',
    hint: winHint(as.length > 0) }] };
  const only = getSettings().vaults;
  const count = id => as.reduce((n, a, i) => n + (a.id === id ? lists[i].length : 0), 0);
  const vaults = VAULTS.map(v => ({ id: v.id, name: v.name, hint: v.hint, installed: !!appPath(v), agent: as.some(a => a.id === v.id), keys: count(v.id) }))
    .filter(v => only.length ? only.includes(v.id) : v.installed || (v.id === 'system' ? v.keys : v.agent))
    .map(v => v.installed || v.agent ? v : { ...v, hint: 'Appen er ikke installeret på din Mac. Installér den først. ' + v.hint }).map(v => v.id === 'system' && !v.installed && v.keys ? { ...v, name: 'Mac’ens egen agent' } : v);
  if (as.some(a => a.id === 'other')) vaults.push({ id: 'other', name: 'Anden agent', hint: '', installed: false, agent: true, keys: count('other') });
  return { keys, vaults };
}
const vaultApp = id => { const v = VAULTS.find(x => x.id === id); return v ? appPath(v) : ''; };

function configHosts() {
  const r = []; let own = false; // appens egne blokke er ikke aliaser
  for (const l of read(CONFIG).split(/\r?\n/)) {
    if (l.startsWith('# >>> SSH-nøgle til server: ')) own = true; else if (l.startsWith('# <<< SSH-nøgle til server: ')) own = false;
    if (own) continue;
    const m = /^\s*host\s+(.+)$/i.exec(l);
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
  if (!m) return { error: 'Skriv serveren som bruger@server, fx root@192.168.1.10' };
  if (!m[1] && !configHosts().includes(m[2])) return { error: 'Skriv også brugernavnet, fx root@' + label };
  if (m[3] && (+m[3] < 1 || +m[3] > 65535)) return { error: 'Porten skal være mellem 1 og 65535.' };
  return { label, dest: (m[1] ? m[1] + '@' : '') + m[2], host: m[2], port: m[3] || '' };
}

function explain(err, s) {
  if (/REVOKED HOST KEY/.test(err)) return 'Serverens nøgle er markeret som tilbagekaldt på din computer, så appen forbinder ikke. Spørg den, der står for serveren, før du gør noget.';
  if (/IDENTIFICATION HAS CHANGED/.test(err)) return `Serveren har fået en ny identitet, siden din computer sidst så den. Er den geninstalleret, så kør "ssh-keygen -R ${s.port ? `[${s.host}]:${s.port}` : s.host}" i Terminal og prøv igen. Ellers bør du undersøge det først.`;
  if (/No route to host/.test(err)) return 'Din computer kan ikke nå serveren. Tjek adressen og netværket' + (WIN ? '.' : ', og at appen har lov til Lokalt netværk under Systemindstillinger → Anonymitet & sikkerhed.');
  if (/timed out/i.test(err)) return 'Serveren svarer ikke. Tjek adressen, og om du skal være på VPN.';
  if (/Connection refused/.test(err)) return 'Serveren tager ikke imod SSH på den port.';
  if (/Could not resolve/.test(err)) return 'Navnet på serveren findes ikke. Tjek stavningen.';
  if (/Host key verification failed/.test(err)) return 'Serveren blev ikke godkendt, så intet er ændret.';
  if (/Too many authentication failures/.test(err)) return 'Serveren afviste for mange loginforsøg. Prøv igen, og tjek adgangskoden.';
  if (/Permission denied/.test(err)) return 'Serveren afviste login. Tjek brugernavn og adgangskode, og om serveren tillader login med adgangskode.';
  if (/ProxyJump/.test(err)) return 'Serveren er sat op med ProxyJump, og det kan Windows-udgaven ikke bruge endnu.';
  return 'Noget gik galt på vej til serveren.';
}

const REMOTE = `exec sh -c 'umask 077; cd || exit 1; IFS= read -r l || exit 1; k=\${l% *}; f=.ssh/authorized_keys; mkdir -p .ssh && touch "$f" || exit 1; if grep -v "^ *#" "$f" | grep -qF -- "$k"; then r=FANDTES; else if [ -s "$f" ] && [ -n "$(tail -c 1 "$f")" ]; then echo >> "$f" || exit 1; fi; printf "%s\\n" "$l" >> "$f" || exit 1; r=TILFOEJET; fi; chmod go-w .ssh "$f"; command -v restorecon >/dev/null 2>&1 && restorecon -F .ssh "$f" >/dev/null 2>&1; echo $r; exit 0'`;

// ssh kalder dette lille script, når den vil spørge om noget. Svaret går gennem
// et rør (fifo), så adgangskoden aldrig bliver skrevet på disken.
const ASKPASS = `#!/bin/sh
d=\${0%/*}
printf '%s' "$1" >"$d/req.tmp" && mv "$d/req.tmp" "$d/req"
IFS= read -r a <"$d/ans"
case $a in x*) printf '%s\\n' "\${a#x}" ;; *) exit 1 ;; esac
`;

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
      // Åbner røret uden at vente: er ssh væk, må skrivningen aldrig hænge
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
        const kind = /yes\/no/.test(text) ? 'hostkey' : 'password';
        tries = text === last ? tries + 1 : 1; last = text;
        const a = await this.onPrompt({ kind, text, retry: kind === 'password' && tries > 1 });
        send(path.join(dir, 'ans'), (a === null ? '!' : 'x' + String(a).replace(/[\r\n]/g, '')) + '\n');
      }, 80);
      const timer = timeout && setTimeout(() => this.kill(), timeout);
      const end = code => {
        if (!open) return;
        open = false; clearInterval(poll); clearTimeout(timer); this.child = null;
        fs.rmSync(dir, { recursive: true, force: true });
        done({ code, out, err: err.trim() });
      };
      child.stdout.on('data', d => out += d);
      child.stderr.on('data', d => err += d);
      child.on('error', e => { err += e.message; end(-1); });
      child.on('close', end);
      child.stdin.on('error', () => {});
      child.stdin.end(input || '');
    });
  }
}

const pubName = key => `ssh-til-server_${crypto.createHash('sha256').update(key).digest('hex').slice(0, 12)}.pub`;
const blockName = s => s.dest + (s.port ? ':' + s.port : '');
// Er Terminal allerede sat op til at bruge nøglen til netop den bruger, server og port?
function hasConfig(s, key) {
  const l = read(CONFIG).split(/\r?\n/), a = l.indexOf('# >>> SSH-nøgle til server: ' + blockName(s)), b = l.indexOf('# <<< SSH-nøgle til server: ' + blockName(s), a);
  return a >= 0 && b > a && l.slice(a, b).includes('  IdentityFile ~/.ssh/' + pubName(key));
}

// Lægger (eller udskifter) en blok øverst i ~/.ssh/config. Den gælder kun den valgte bruger og port på serveren.
// Blokke for andre brugere og porte bliver stående, også dem fra ældre udgaver, hvor kun værtsnavnet stod i mærket.
function saveConfig(s, key, agent) {
  const pub = pubName(key);
  fs.mkdirSync(SSHDIR, { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(SSHDIR, pub), key + ' ssh-til-server\n', { mode: 0o600 });
  // latin1 bevarer hver byte, uanset hvilken tegnkodning filen har
  const raw = t => Buffer.from(t, 'utf8').toString('latin1');
  const user = s.dest.includes('@') ? s.dest.split('@')[0] : '', who = blockName(s);
  const mark = (c, n) => raw(`# ${c} SSH-nøgle til server: ${n}`);
  const start = mark('>>>', who), stop = mark('<<<', who), ported = mark('>>>', s.dest + ':'), portEnd = mark('<<<', s.dest + ':');
  const old = fs.existsSync(CONFIG) ? fs.readFileSync(CONFIG, 'latin1') : '';
  let skip = false, up = false;
  const first = [], kept = []; // first: blokke med port skal stå før blokken uden port, for ssh bruger det første svar
  for (const x of old.split('\n')) {
    const l = x.replace(/\r$/, '');
    if (l === start) skip = true; else if (!s.port && l.startsWith(ported)) up = true;
    if (!skip) (up ? first : kept).push(x);
    if (l === stop) skip = false; else if (l.startsWith(portEnd)) up = false;
  }
  if (skip || up) throw new Error('En tidligere blok i ~/.ssh/config mangler sin slutlinje.');
  const ident = WIN ? (agent.system ? '' : `  IdentityAgent ${agent.sock.replace(/\\/g, '/')}`) : agent.system ? '  IdentityAgent SSH_AUTH_SOCK' : `  IdentityAgent "${agent.sock}"`;
  // ssh kan ikke vælge blok efter port, så det klarer en lille test. Windows har kun én agent, så dér er det ikke nødvendigt
  const only = s.port && !WIN ? ` exec "test %p = ${+s.port}"` : '';
  const block = ['# >>> SSH-nøgle til server: ' + who, user || only ? `Match originalhost ${s.host}${user ? ' user ' + user : ''}${only}` : `Host ${s.host}`, `  IdentityFile ~/.ssh/${pub}`, '  IdentitiesOnly yes',
    ...(ident ? [ident] : []), 'Match all', '# <<< SSH-nøgle til server: ' + who].map(raw);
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
  fs.mkdirSync(DATA, { recursive: true });
  const l = [label, ...read(HIST).split('\n').filter(x => x && x !== label)].slice(0, 20);
  fs.writeFileSync(HIST, l.join('\n') + '\n');
}

// onStep(trin, tilstand, tekst): tilstand = run | ok | warn | fail
async function copyKey(job, { key, server, setup, agent: want }, onStep) {
  const s = parseServer(server), k = parseKey(key);
  if (s.error) return { ok: false, message: s.error };
  if (!k) return { ok: false, message: 'Det ligner ikke en offentlig SSH-nøgle.' };
  const port = s.port ? ['-p', s.port] : [];
  onStep('copy', 'run', `Lægger nøglen på ${s.label}`);
  const r = WIN ? await win.run(job, s, { command: REMOTE, input: k.key + ' ssh-til-server\n', agent: (await agents())[0]?.sock }) : await job.ssh([...port, '-o', 'ConnectTimeout=15', '-o', 'ControlMaster=no', '-o', 'ControlPath=none', '-o', 'StrictHostKeyChecking=ask', '-o', 'PreferredAuthentications=keyboard-interactive,password,publickey', '--', s.dest, REMOTE], k.key + ' ssh-til-server\n');
  if (job.cancelled) return { cancelled: true };
  const added = /TILFOEJET/.test(r.out);
  if (!added && !/FANDTES/.test(r.out)) {
    onStep('copy', 'fail', 'Nøglen blev ikke kopieret');
    return { ok: false, message: r.code > 0 && r.code !== 255 ? 'Appen loggede ind, men kunne ikke gemme nøglen i ~/.ssh på serveren. Tjek, at brugeren må skrive dér.' : explain(r.err, s), detail: r.err || `ssh sluttede med kode ${r.code}` };
  }
  onStep('copy', 'ok', added ? 'Nøglen ligger på serveren' : 'Nøglen lå der allerede');
  try { remember(s.label); } catch {}

  // Find den agent, der har nøglen (også når den er indsat i hånden)
  const as = await agents(); let agent = as.find(a => a.sock === want);
  if (!agent) { const l = await Promise.all(as.map(agentKeys)); agent = as[l.findIndex(x => x.some(y => y.key === k.key))]; }
  if (job.cancelled) return { cancelled: true, copied: true };
  if (!agent) {
    onStep('test', 'warn', 'Login er ikke testet');
    return { ok: false, copied: true, message: 'Nøglen ligger på serveren. Appen kan ikke teste login, fordi ingen SSH-agent på din computer har den nøgle.' };
  }
  onStep('test', 'run', `Tester login. Godkend i ${agent.name}, hvis den spørger`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sshtil-')), pub = path.join(dir, 'key.pub');
  fs.writeFileSync(pub, k.key + '\n', { mode: 0o600 });
  const t = WIN ? await win.run(job, s, { command: 'exit 0', key: k.key, agent: agent.sock }) : await job.ssh([...port, '-v', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', '-o', 'ControlMaster=no', '-o', 'ControlPath=none', '-o', 'PreferredAuthentications=publickey', '-o', 'IdentitiesOnly=yes', '-o', `IdentityAgent="${agent.sock}"`, '-i', pub, '--', s.dest, 'exit 0'], '', 90000);
  fs.rmSync(dir, { recursive: true, force: true });
  if (job.cancelled) return { cancelled: true, copied: true };
  // -v viser, hvilken nøgle serveren tog. Det skal være den valgte og ikke en anden fra ~/.ssh/config
  if (!WIN && t.code === 0 && !t.err.split('\n').some(l => /Server accepts key/.test(l) && l.includes(k.fp))) t.code = -2;
  t.err = t.err.split('\n').filter(l => !/^(debug\d:|OpenSSH_)/.test(l)).join('\n').trim();
  if (t.code !== 0) {
    onStep('test', 'warn', 'Login med nøglen virkede ikke');
    return { ok: false, copied: true, message: `Nøglen ligger på serveren, men testen lykkedes ikke. Tjek, at ${agent.name} er låst op, og at du godkendte. Ellers tillader serveren måske ikke login med nøgle.`, detail: t.err };
  }
  onStep('test', 'ok', 'Login med nøglen virker');
  const cmd = 'ssh ' + (s.port ? `-p ${s.port} ` : '') + s.dest;
  if (!setup) return agent.system || hasConfig(s, k.key) ? { ok: true, command: cmd } : { ok: true, message: 'Nøglen virker, men Terminal er ikke sat op til at bruge den. Sæt flueben ved Brug nøglen automatisk i Terminal, hvis du vil have det.' };
  onStep('config', 'run', 'Sætter Terminal op');
  try { saveConfig(s, k.key, agent); } catch (e) {
    onStep('config', 'warn', 'Terminal blev ikke sat op');
    return { ok: false, copied: true, message: 'Nøglen virker, men ~/.ssh/config kunne ikke ændres.', detail: String(e.stderr || e.message) };
  }
  onStep('config', 'ok', 'Terminal bruger nu nøglen');
  return { ok: true, command: cmd };
}
module.exports = { vaultChoices, getSettings, setSettings, saved, forget, VAULTS, agents, addAgent, sockPath, vaultApp, listKeys, listServers, parseServer, parseKey, copyKey, saveConfig, explain, Job };
