// Windows: SSH-klient (ssh2) og SSH-agent via navngivet pipe. Bruges ikke på Mac.
const net = require('net'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { execFile, execFileSync } = require('child_process');
const PIPE = '\\\\.\\pipe\\openssh-ssh-agent';
const KNOWN = path.join(os.homedir(), '.ssh', 'known_hosts');
const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const sshExe = () => [path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'OpenSSH', 'ssh.exe'), path.join(process.env.SystemRoot || 'C:\\Windows', 'Sysnative', 'OpenSSH', 'ssh.exe')].find(f => fs.existsSync(f)) || '';

// Beder agenten om dens offentlige nøgler. null = ingen agent svarer.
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

// Alias, HostName, User og Port fra ~/.ssh/config (via Windows' egen ssh, hvis den findes)
function resolve(s) {
  const r = { host: s.host, port: +s.port || 22, user: s.dest.includes('@') ? s.dest.split('@')[0] : '' }, exe = sshExe();
  if (!exe) return Promise.resolve(r);
  return new Promise(done => execFile(exe, [...(s.port ? ['-p', s.port] : []), '-G', '--', s.dest], { timeout: 10000, windowsHide: true }, (e, out) => {
    if (e) return done(r);
    const g = k => (new RegExp(`^${k} (.+?)\\r?$`, 'm').exec(out) || [])[1];
    if (['proxyjump', 'proxycommand'].some(k => g(k) && g(k) !== 'none')) r.proxy = true;
    done({ ...r, host: g('hostname') || r.host, port: +g('port') || r.port, user: r.user || g('user') || '' });
  }));
}

function knownKeys(name) {
  const out = [];
  for (const l of read(KNOWN).split('\n')) {
    const [names, type, key] = l.trim().split(/\s+/);
    if (!key || names.startsWith('#') || names.startsWith('@')) continue;
    const hit = names.startsWith('|1|') ? (() => { const [, , salt, h] = names.split('|'); return crypto.createHmac('sha1', Buffer.from(salt, 'base64')).update(name).digest('base64') === h; })()
      : (() => { const p = names.toLowerCase().split(','), m = x => new RegExp('^' + x.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$').test(name); return p.some(x => x[0] !== '!' && m(x)) && !p.some(x => x[0] === '!' && m(x.slice(1))); })();
    if (hit) out.push({ type, key });
  }
  return out;
}

// Nøgler, der er markeret @revoked i known_hosts, må aldrig godkendes
const revoked = b64 => read(KNOWN).split('\n').some(l => { const p = l.trim().split(/\s+/); return p[0] === '@revoked' && p[3] === b64; });

function agentFor(pipe, key) {
  const { OpenSSHAgent, BaseAgent, utils } = require('ssh2');
  const inner = new OpenSSHAgent(pipe), want = utils.parseKey(key);
  return new (class extends BaseAgent {
    getIdentities(cb) { cb(null, [want]); }
    sign(...a) { return inner.sign(...a); }
  })();
}

// Forbinder, kører én kommando og svarer { code, out, err } som ssh på Mac
async function run(job, s, { command, input, key, agent }) {
  const { Client } = require('ssh2'), t = await resolve(s);
  if (t.proxy) return { code: -1, out: '', err: 'ProxyJump understøttes ikke i Windows-udgaven.' };
  if (!t.user) return { code: -1, out: '', err: 'Permission denied: brugernavn mangler' };
  if (job.cancelled) return { code: -1, out: '', err: '' };
  const name = (t.port === 22 ? t.host : `[${t.host}]:${t.port}`).toLowerCase(), known = knownKeys(name);
  return new Promise(done => {
    const c = new Client(); let out = '', err = '', reason = '', pw = 0, kb = 0, last = '', over = false, started = false, usedAgent = false;
    const end = (code, e) => { if (over) return; over = true; clearTimeout(timer); job.closer = null; c.destroy(); done({ code, out, err: (reason || e || err).trim() }); };
    let timer = setTimeout(() => end(-1, 'Connection timed out'), 15000);
    job.closer = () => end(-1, '');
    const quiet = () => { clearTimeout(timer); timer = setTimeout(() => end(-1, 'Connection timed out'), 180000); };
    c.on('ready', () => c.exec(command, (e, st) => {
      if (e) return end(-1, e.message);
      st.on('data', d => out += d); st.stderr.on('data', d => err += d);
      let code = -1; st.on('exit', q => code = q); st.on('close', () => end(code));
      st.on('error', () => {}); st.end(input || '');
    }));
    c.on('error', e => end(-1, { ECONNREFUSED: 'Connection refused', ENOTFOUND: 'Could not resolve hostname', EAI_AGAIN: 'Could not resolve hostname', ETIMEDOUT: 'Connection timed out', EHOSTUNREACH: 'No route to host', ENETUNREACH: 'No route to host' }[e.code]
      || (e.level === 'client-authentication' ? 'Permission denied' : e.message)));
    c.on('close', () => end(-1, 'Too many authentication failures eller forbindelsen blev lukket af serveren'));
    const ask = async (text, cb) => {
      quiet(); const a = await job.onPrompt({ kind: 'password', text, retry: text === last }); last = text; quiet();
      if (over) return; if (a === null) return end(-1, 'Permission denied'); cb(String(a));
    };
    c.on('keyboard-interactive', async (n, i, l, prompts, finish) => {
      const res = [];
      for (const p of prompts) { const a = await new Promise(r => ask(p.prompt, r)); res.push(a); }
      finish(res);
    });
    let known1 = [...new Set(known.map(k => k.type))].flatMap(x => x === 'ssh-rsa' ? ['rsa-sha2-512', 'rsa-sha2-256', 'ssh-rsa'] : [x]);
    known1 = known1.filter(a => require('ssh2/lib/protocol/constants').SUPPORTED_SERVER_HOST_KEY.includes(a));
    const cfg = {
      host: t.host, port: t.port, username: t.user, readyTimeout: 0, keepaliveInterval: 0, tryKeyboard: true,
      hostVerifier: (blob, ok) => {
        const type = blob.toString('latin1', 4, 4 + blob.readUInt32BE(0)), b64 = blob.toString('base64'), same = known.filter(k => k.type === type);
        if (revoked(b64)) { reason = 'REVOKED HOST KEY'; return ok(false); }
        if (same.some(k => k.key === b64)) return ok(true);
        if (known.length) { reason = 'REMOTE HOST IDENTIFICATION HAS CHANGED'; return ok(false); }
        if (key) { reason = 'Host key verification failed'; return ok(false); }
        quiet();
        job.onPrompt({ kind: 'hostkey', text: `${type} SHA256:${crypto.createHash('sha256').update(blob).digest('base64').replace(/=+$/, '')}`, retry: false }).then(a => {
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
        if (left.includes('password') && pw++ < 3) { ask(`${t.user}@${t.host}'s password: `, password => next({ type: 'password', username: t.user, password })); return; }
        if (left.includes('keyboard-interactive') && kb++ < 3) { next('keyboard-interactive'); return; }
        if (!usedAgent && left.includes('publickey') && agent) { usedAgent = true; next({ type: 'agent', username: t.user, agent }); return; }
        next(false);
      },
    };
    if (known1.length) cfg.algorithms = { serverHostKey: { prepend: known1 } };
    try { c.connect(cfg); } catch (e) { end(-1, e.message); }
  });
}
module.exports = { PIPE, identities, run, sshExe };
