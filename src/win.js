// Windows: SSH client (ssh2) and SSH agent over a named pipe. Not used on Mac.
const net = require('net'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { execFile, execFileSync } = require('child_process');
const PIPE = '\\\\.\\pipe\\openssh-ssh-agent';
const KNOWN = path.join(os.homedir(), '.ssh', 'known_hosts');
const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const sshExe = () => [path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'OpenSSH', 'ssh.exe'), path.join(process.env.SystemRoot || 'C:\\Windows', 'Sysnative', 'OpenSSH', 'ssh.exe')].find(f => fs.existsSync(f)) || '';

// Asks the agent for its public keys. null = no agent answers.
function identities(pipe, timeout = 10000) {
  return new Promise(done => {
    let buf = Buffer.alloc(0), over = false;
    const c = net.connect(pipe), end = r => { if (!over) { over = true; clearTimeout(t); c.destroy(); done(r); } };
    const t = setTimeout(() => end([]), timeout);
    c.on('error', () => end(null)); c.on('close', () => end([]));
    c.on('connect', () => c.write(Buffer.from([0, 0, 0, 1, 11])));
    c.on('data', d => {
      buf = Buffer.concat([buf, d]);
      if (buf.length < 4 || buf.length < 4 + buf.readUInt32BE(0)) return;
      if (buf[4] !== 12) return end([]);
      try {
        const out = []; let p = 9;
        const str = () => { const n = buf.readUInt32BE(p); if (p + 4 + n > buf.length) throw Error(); const v = buf.subarray(p + 4, p + 4 + n); p += 4 + n; return v; };
        for (let i = 0, n = buf.readUInt32BE(5); i < n; i++) {
          const blob = str(), name = str().toString('utf8').replace(/[\r\n\t]+/g, ' ');
          out.push(`${blob.toString('latin1', 4, 4 + blob.readUInt32BE(0))} ${blob.toString('base64')} ${name}`);
        }
        end(out);
      } catch { end([]); }
    });
  });
}

// Files with known servers: the user's own, plus those named by ssh -G and the one shared by the whole PC
const expand = f => f.replace(/^~(?=[\\/])/, os.homedir()).replace(/^__PROGRAMDATA__/i, process.env.ProgramData || 'C:\\ProgramData');
const GLOBAL = '__PROGRAMDATA__/ssh/ssh_known_hosts';

// Alias, HostName, User, Port and host key rules from ~/.ssh/config (through Windows' own ssh, if present)
function resolve(s) {
  const r = { host: s.host, port: +s.port || 22, user: s.dest.includes('@') ? s.dest.split('@')[0] : '', files: [KNOWN, expand(GLOBAL)] }, exe = sshExe();
  if (!exe) return Promise.resolve(r);
  return new Promise(done => execFile(exe, [...(s.port ? ['-p', s.port] : []), '-G', '--', s.dest], { timeout: 10000, windowsHide: true }, (e, out) => {
    if (e) return done(r);
    const g = k => (new RegExp(`^${k} (.+?)\\r?$`, 'm').exec(out) || [])[1];
    if (['proxyjump', 'proxycommand'].some(k => g(k) && g(k) !== 'none')) r.proxy = true;
    r.strict = /^(true|yes)$/.test(g('stricthostkeychecking') || ''); r.alias = g('hostkeyalias') || '';
    r.files = [...new Set([KNOWN, ...[g('userknownhostsfile'), g('globalknownhostsfile') || GLOBAL].flatMap(x => (x || '').split(/\s+(?=~|__|[A-Za-z]:|\/)/)).filter(Boolean).map(expand)])];
    done({ ...r, host: g('hostname') || r.host, port: +g('port') || r.port, user: r.user || g('user') || '' });
  }));
}

function knownKeys(name, files, mark = '') {
  const out = [];
  for (const l of files.flatMap(f => read(f).split('\n'))) {
    const w = l.trim().split(/\s+/); if (mark && w.shift() !== mark) continue;
    const [names, type, key] = w;
    if (!key || names.startsWith('#') || names.startsWith('@')) continue;
    const hit = names.startsWith('|1|') ? (() => { const [, , salt, h] = names.split('|'); return crypto.createHmac('sha1', Buffer.from(salt, 'base64')).update(name).digest('base64') === h; })()
      : (() => { const p = names.toLowerCase().split(','), m = x => new RegExp('^' + x.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$').test(name); return p.some(x => x[0] !== '!' && m(x)) && !p.some(x => x[0] === '!' && m(x.slice(1))); })();
    if (hit) out.push({ type, key });
  }
  return out;
}

// Keys marked @revoked in known_hosts must never be approved
const revoked = (b64, files) => files.flatMap(f => read(f).split('\n')).some(l => { const p = l.trim().split(/\s+/); return p[0] === '@revoked' && p[3] === b64; });

// ssh2 cannot read keys from hardware security keys (sk-)
const canTest = key => !(require('ssh2').utils.parseKey(key) instanceof Error);

function agentFor(pipe, key) {
  const { OpenSSHAgent, BaseAgent, utils } = require('ssh2');
  const inner = new OpenSSHAgent(pipe), want = utils.parseKey(key);
  return new (class extends BaseAgent {
    getIdentities(cb) { cb(null, [want]); }
    sign(...a) { return inner.sign(...a); }
  })();
}

// Connects, runs one command and returns { code, out, err } like ssh on Mac
async function run(job, s, { command, input, key, agent }) {
  const { Client } = require('ssh2'), t = await resolve(s);
  if (t.proxy) return { code: -1, out: '', err: 'ProxyJump is not supported in the Windows version.' };
  if (!t.user) return { code: -1, out: '', err: 'Permission denied: no username' };
  if (job.cancelled) return { code: -1, out: '', err: '' };
  const name = (t.alias || (t.port === 22 ? t.host : `[${t.host}]:${t.port}`)).toLowerCase(), known = knownKeys(name, t.files), who = `${t.user}@${t.host}`;
  return new Promise(done => {
    const c = new Client(); let out = '', err = '', reason = '', pw = 0, kb = 0, last = '', over = false, started = false, usedAgent = false;
    const end = (code, e) => { if (over) return; over = true; clearTimeout(timer); job.closer = null; c.destroy(); done({ code, out, err: (reason || e || err).trim() }); };
    let timer = setTimeout(() => end(-1, 'Connection timed out'), 15000);
    job.closer = () => end(-1, '');
    const quiet = () => { clearTimeout(timer); timer = setTimeout(() => end(-1, 'Connection timed out'), 180000); };
    c.on('ready', () => c.exec(command, (e, st) => {
      if (e) return end(-1, e.message);
      const cap = () => { if (out.length + err.length > 1e6) end(-1, 'The server sent too much text'); };
      st.on('data', d => { out += d; cap(); }); st.stderr.on('data', d => { err += d; cap(); });
      let code = -1; st.on('exit', q => code = q); st.on('close', () => end(code));
      st.on('error', () => {}); st.end(input || '');
    }));
    c.on('error', e => end(-1, { ECONNREFUSED: 'Connection refused', ENOTFOUND: 'Could not resolve hostname', EAI_AGAIN: 'Could not resolve hostname', ETIMEDOUT: 'Connection timed out', EHOSTUNREACH: 'No route to host', ENETUNREACH: 'No route to host' }[e.code]
      || (e.level === 'client-authentication' ? 'Permission denied' : e.message)));
    c.on('close', () => end(-1, 'Connection closed by the server'));
    const ask = async (kind, text, cb) => {
      clearTimeout(timer); const a = await job.onPrompt({ kind, text, retry: text === last }); // no time limit while the user types
      last = text; quiet();
      if (over) return; if (a === null) return end(-1, 'Permission denied'); cb(String(a));
    };
    c.on('keyboard-interactive', async (n, i, l, prompts, finish) => {
      const res = [];
      for (const p of prompts) { const a = await new Promise(r => ask('server', `(${who}) ${p.prompt}`, r)); res.push(a); }
      finish(res);
    });
    let known1 = [...new Set(known.map(k => k.type))].flatMap(x => x === 'ssh-rsa' ? ['rsa-sha2-512', 'rsa-sha2-256', 'ssh-rsa'] : [x]);
    const K = require('ssh2/lib/protocol/constants');
    known1 = known1.filter(a => K.SUPPORTED_SERVER_HOST_KEY.includes(a));
    const cfg = {
      host: t.host, port: t.port, username: t.user, readyTimeout: 0, keepaliveInterval: 0, tryKeyboard: true,
      hostVerifier: (blob, ok) => {
        const type = blob.toString('latin1', 4, 4 + blob.readUInt32BE(0)), b64 = blob.toString('base64'), same = known.filter(k => k.type === type);
        if (revoked(b64, t.files)) { reason = 'REVOKED HOST KEY'; return ok(false); }
        if (same.some(k => k.key === b64)) return ok(true);
        if (known.length) { reason = `REMOTE HOST IDENTIFICATION HAS CHANGED\nHost key for ${name} has changed`; return ok(false); }
        if (knownKeys(name, t.files, '@cert-authority').length) { reason = 'The Windows version does not support host certificates'; return ok(false); }
        if (t.strict) { reason = 'Unknown host key and you have requested strict checking.'; return ok(false); }
        if (key) { reason = 'Host key verification failed'; return ok(false); }
        clearTimeout(timer);
        job.onPrompt({ kind: 'hostkey', text: `The authenticity of host '${name}' can't be established.\n${type} key fingerprint is SHA256:${crypto.createHash('sha256').update(blob).digest('base64').replace(/=+$/, '')}`, retry: false }).then(a => {
          if (over) return; quiet();
          if (a !== 'yes') { reason = 'Host key verification failed'; return ok(false); }
          try {
            fs.mkdirSync(path.dirname(KNOWN), { recursive: true }); const old = read(KNOWN);
            fs.appendFileSync(KNOWN, `${old && !old.endsWith('\n') ? '\n' : ''}${name} ${type} ${b64}\n`);
          } catch {}
          ok(true);
        });
      },
      authHandler: (left, partial, next) => {
        quiet();
        if (!started) { started = true; if (key) { next({ type: 'agent', username: t.user, agent: agentFor(agent, key) }); return; } next('none'); return; }
        if (key) return next(false);
        left = left || [];
        if (left.includes('password') && pw++ < 3) { ask('password', `${who}'s password: `, password => next({ type: 'password', username: t.user, password })); return; }
        if (left.includes('keyboard-interactive') && kb++ < 3) { next('keyboard-interactive'); return; }
        if (!usedAgent && left.includes('publickey') && agent) { usedAgent = true; next({ type: 'agent', username: t.user, agent }); return; }
        next(false);
      },
    };
    if (known1.length) cfg.algorithms = { serverHostKey: [...new Set([...known1, ...K.DEFAULT_SERVER_HOST_KEY])] }; // ask for a key type we already know first
    try { c.connect(cfg); } catch (e) { end(-1, e.message); }
  });
}
module.exports = { PIPE, identities, run, canTest, sshExe };
