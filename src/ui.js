const $ = id => document.getElementById(id);
let keys = [], sel = -1, loadNo = 0, loading = false, from = 'form', pasting = false, running = false, fixed = false;
function pick(n, focus) {
  sel = n;
  [...$('keys').children].forEach((b, i) => { b.setAttribute('aria-checked', i === n); b.tabIndex = i === n ? 0 : -1; if (i === n && focus) b.focus(); });
}
const head = id => $(id).querySelector('h1').focus();
const status = t => { if ($('keystatus').textContent !== t) $('keystatus').textContent = t; };
async function loadKeys() {
  const my = ++loadNo; loading = true; status('Looking for keys…');
  const r = await api.keys(); if (my !== loadNo) return; // a newer load is running
  // Read the choice after waiting, so a key picked meanwhile is kept
  const old = keys[sel] && keys[sel].key, had = $('keys').contains(document.activeElement);
  loading = false; keys = r.keys;
  $('keys').replaceChildren(...keys.map((k, n) => {
    const b = document.createElement('button'), t = document.createElement('b'), f = document.createElement('span');
    b.className = 'key'; b.type = 'button'; b.setAttribute('role', 'radio'); t.textContent = k.name; f.textContent = k.type.replace('ssh-', '') + '  ' + k.fp; const v = document.createElement('em'); v.textContent = k.vault; b.append(v, t, f);
    b.onclick = () => { pick(n); $('err').textContent = ''; };
    b.onkeydown = e => { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); $('err').textContent = ''; pick((n + d + keys.length) % keys.length, true); } };
    return b;
  }));
  const at = keys.findIndex(k => k.key === old), gone = old && at < 0 && keys.length;
  pick(Math.max(0, at), had);
  $('nokeys').hidden = keys.length > 0; $('err').textContent = '';
  status(!keys.length ? 'There are no keys to choose right now. Unlock your password manager and check that its SSH agent is turned on.' : gone ? 'The key you chose is no longer available. Check the selection.' : keys.length === 1 ? '1 key found' : keys.length + ' keys found');
}
async function loadServers() {
  const s = await api.servers();
  $('recent').replaceChildren(...s.slice(0, 6).map(x => { const b = document.createElement('button'); b.type = 'button'; b.textContent = x; b.onclick = () => { $('server').value = x; $('err').textContent = ''; }; return b; }));
}
$('retry').onclick = loadKeys;
$('paste').onclick = () => {
  pasting = !pasting; $('err').textContent = ''; $('pastebox').hidden = !pasting; $('keys').hidden = pasting;
  $('paste').textContent = pasting ? 'Choose from the list instead' : 'Paste a public key instead'; if (pasting) $('pub').focus();
};
$('server').oninput = $('pub').oninput = () => $('err').textContent = '';
$('server').onkeydown = e => { if (e.key === 'Enter') $('go').click(); };
$('go').onclick = async () => {
  if (running) return;
  const raw = pasting ? $('pub').value : keys[sel] ? keys[sel].key : '', c = await api.check($('server').value, raw);
  if (!c.key && !pasting && loading) { $('err').textContent = 'Wait, the app is still looking for keys.'; return; }
  if (!c.key) { (pasting ? $('pub') : $('keys').children[sel] || $('retry')).focus(); $('err').textContent = pasting ? 'That does not look like a public SSH key. It usually starts with ssh-ed25519 or ssh-rsa.' : 'Choose a key first.'; return; }
  if (c.server) { $('err').textContent = c.server; $('server').focus(); return; }
  if (running) return; running = true;
  $('form').hidden = $('nav').hidden = true; $('work').hidden = false; $('steps').replaceChildren(); $('result').hidden = $('again').hidden = true; $('cancel').hidden = false;
  head('work');
  const r = await api.copy({ key: raw, server: $('server').value, setup: $('setup').checked, agent: pasting || !keys[sel] ? '' : keys[sel].agent });
  running = false; $('ask').hidden = true; $('pw').value = '';
  for (const li of $('steps').querySelectorAll('.run')) { li.className = 'warn'; if (r.cancelled) li.lastChild.textContent = 'Login was not tested'; }
  if (r.cancelled && !r.copied) return back();
  if (r.cancelled) r.message = 'The key is on the server, but the login was not tested because you cancelled.';
  $('cancel').hidden = true; $('result').hidden = false; $('again').hidden = false; fixed = r.ok;
  $('rh').textContent = r.ok ? 'Done' : r.copied ? 'Almost done' : 'That did not work';
  $('rp').textContent = r.command ? 'You can now log in from Terminal with:' : r.message;
  $('cmd').hidden = !r.command; $('cmdt').textContent = r.command || '';
  $('det').hidden = !r.detail; $('det').open = false; $('dett').textContent = r.detail || '';
  $('again').textContent = r.ok ? 'Add another server' : 'Back'; $('rh').focus();
};
function back() { $('err').textContent = ''; $('work').hidden = true; $('form').hidden = $('nav').hidden = false; if (fixed) $('server').value = ''; fixed = false; loadServers(); $('server').focus(); }
$('again').onclick = back; $('cancel').onclick = () => api.cancel();
const clip = (b, t) => { const o = b.textContent; let timer; return async () => { await api.clip($(t).textContent); b.textContent = $('said').textContent = 'Copied'; clearTimeout(timer); timer = setTimeout(() => { b.textContent = o; $('said').textContent = ''; }, 1200); }; };
$('cmdc').onclick = clip($('cmdc'), 'cmdt'); $('detc').onclick = clip($('detc'), 'dett');
api.onStep((id, state, text) => {
  let li = document.getElementById('s-' + id);
  if (!li) { li = document.createElement('li'); li.id = 's-' + id; li.append(document.createElement('i'), document.createElement('span')); $('steps').append(li); }
  li.className = state; li.lastChild.textContent = text;
});
if (api.win) { document.body.classList.add('win'); $('addt').placeholder = $('saddt').placeholder = '\\\\.\\pipe\\…'; }
let kind = '';
api.onPrompt(p => {
  kind = p.kind; const host = kind === 'hostkey', odd = host && /different type/i.test(p.text);
  // The server decides what its own questions say, so they must not look like the app's words
  const name = (/^The authenticity of host '([^' ]+)/.exec(p.text) || [])[1] || $('server').value.trim();
  const who = (/^\((\S+@\S+)\) password:?\s*$/i.exec(p.text) || /^(\S+@\S+)'s password:/.exec(p.text) || [])[1], foreign = kind === 'server' && !who;
  $('askh').textContent = odd ? 'Careful: the server looks different' : host ? 'Is this the right server?' : kind === 'passphrase' ? 'Enter the passphrase for the key' : foreign ? 'The server asks' : p.retry ? 'Wrong password. Try again' : 'Enter the server password';
  $('askp').textContent = odd ? 'Your computer knows ' + name + ' with a different key. Only continue if you know the server was changed. Otherwise, click Cancel and ask whoever runs it. The fingerprint is now:'
    : host ? 'This is the first time you connect to ' + name + '. Check that the address is right. If you are not sure, compare the fingerprint with the one from whoever runs the server, or click Cancel. The server’s fingerprint:'
    : foreign ? '“' + p.text.trim() + '” The server wrote this text. Never enter the password for your password manager here.' : who ? 'For ' + who + '. It is not saved.' : p.text.replace(/:\s*$/, '') + '. It is not saved.';
  const f = host && /SHA256:\S+/.exec(p.text); $('fp').hidden = !host; $('fp').textContent = f ? f[0].replace(/\.$/, '') : p.text;
  $('pw').hidden = host; $('pw').value = ''; $('askok').textContent = host ? 'Yes, continue' : foreign ? 'Send' : 'Log in'; $('ask').hidden = false; (host ? $('askh') : $('pw')).focus();
});
$('ask').onsubmit = e => { e.preventDefault(); if (kind !== 'hostkey' && !$('pw').value) return; api.answer(kind === 'hostkey' ? 'yes' : $('pw').value); $('pw').value = ''; $('ask').hidden = true; head('work'); };
async function check() {
  $('recheck').disabled = true;
  if (!$('checks').children.length) { const li = document.createElement('li'); li.className = 'run'; li.append(document.createElement('i'), 'Looking for password managers…'); $('checks').append(li); }
  const r = await api.keys();
  $('none').hidden = r.vaults.length > 0;
  $('checks').replaceChildren(...r.vaults.map(v => {
    const li = document.createElement('li'), d = document.createElement('div'), b = document.createElement('b'), p = document.createElement('p');
    li.className = v.keys ? 'ok' : 'warn'; b.textContent = v.name; d.append(b, p); li.append(document.createElement('i'), d);
    p.textContent = v.keys ? (v.keys === 1 ? '1 key ready' : v.keys + ' keys ready') : v.agent && !['system', 'win'].includes(v.id) ? 'The agent is on but shares no keys. Unlock the app and check that it holds an SSH key.' : v.hint;
    if (!v.keys && v.installed) { const o = document.createElement('button'); o.textContent = v.open || 'Open ' + v.name; o.onclick = () => api.openVault(v.id); d.append(o); }
    return li;
  }));
  $('recheck').disabled = false;
  return r.keys.length > 0;
}
$('addopen').onclick = () => { $('addbox').hidden = !$('addbox').hidden; if (!$('addbox').hidden) { $('addbox').scrollIntoView({ block: 'end' }); $('addt').focus({ preventScroll: true }); } };
$('addbox').onsubmit = async e => { e.preventDefault(); const m = await api.addAgent($('addt').value); $('adderr').textContent = m; if (!m) { $('addt').value = ''; $('addbox').hidden = true; check(); } };
$('setuphelp').onclick = () => { guide(); check(); };
function guide() { if (running) return; $('form').hidden = $('work').hidden = $('settings').hidden = $('nav').hidden = true; $('guide').hidden = false; head('guide'); }
function savedList(id, items, empty, kind) {
  $(id).replaceChildren(...(items.length ? items : [null]).map(x => {
    const li = document.createElement('li'), t = document.createElement('span'); t.textContent = x === null ? empty : x; li.append(t);
    if (x === null) li.className = 'empty';
    else { const b = document.createElement('button'); b.textContent = 'Forget'; b.setAttribute('aria-label', 'Forget ' + x); b.onclick = async () => { const n = [...$(id).children].indexOf(li); drawSaved(await api.forget(kind, x)); const l = $(id).querySelectorAll('button'); (l[Math.min(n, l.length - 1)] || $(kind === 'agent' ? 'sagenth' : 'sservh')).focus(); }; li.append(b); }
    return li;
  }));
}
function drawSaved(s) { savedList('sservers', s.servers, 'None yet', 'server'); savedList('sagents', s.agents, 'None. The app finds most of them itself.', 'agent'); $('sclear').hidden = !s.servers.length; }
async function drawVaults() {
  const l = await api.vaultChoices();
  $('svaults').replaceChildren(...l.map(v => {
    const la = document.createElement('label'), c = document.createElement('input'), n = document.createElement('span');
    c.type = 'checkbox'; c.value = v.id; c.checked = v.on; n.textContent = v.name; la.append(c, n);
    if (v.found) { const f = document.createElement('small'); f.textContent = 'Found'; la.append(f); }
    c.onchange = async () => { vaultNote(); await api.setSettings({ vaults: chosen() }); };
    return la;
  }));
  vaultNote();
}
const chosen = () => [...document.querySelectorAll('#svaults input:checked')].map(c => c.value);
function vaultNote() {
  const n = chosen().length;
  $('svnote').textContent = api.win ? 'Choose the ones you use, so the help fits them. Windows can only use one SSH agent at a time, so only turn it on in one.'
    : n ? 'The app only gets keys from the ' + (n === 1 ? 'one you chose' : n + ' you chose') + ', plus agents it does not recognize. Clear all checkboxes to use them all.' : 'Choose one or more. Right now, the app gets keys from all of them.';
}
async function openSettings() {
  if (running || !$('settings').hidden) return;
  const s = await api.settings(); if (running) return;
  $('suser').value = s.user; $('stheme').value = s.theme; $('ssetup').checked = s.setup; $('sversion').textContent = 'Version ' + s.version;
  $('saddt').value = $('sadderr').textContent = ''; drawSaved(await api.saved()); await drawVaults(); userNote();
  from = ['guide', 'work'].find(id => !$(id).hidden) || 'form'; // go back there afterwards
  $('form').hidden = $('work').hidden = $('guide').hidden = $('nav').hidden = true; $('settings').hidden = false; $('settings').scrollTop = 0; head('settings');
}
const userOk = () => !$('suser').value.trim() || /^[A-Za-z0-9_][\w.-]*$/.test($('suser').value.trim());
function userNote() { const ok = userOk(); $('snote').className = ok ? 'note' : 'bad'; $('suser').setAttribute('aria-invalid', !ok); $('snote').textContent = ok ? 'Used when you only enter the server’s address.' : 'A username can only have letters, numbers, periods, hyphens and _.'; }
async function closeSettings() {
  if (!userOk()) return $('suser').focus();
  await api.setSettings({ user: $('suser').value.trim() });
  $('settings').hidden = true;
  if (from === 'form') return leave();
  $(from).hidden = false; head(from); if (from === 'guide') check();
}
$('opensettings').onclick = openSettings; api.onSettings(openSettings); $('sdone').onclick = closeSettings;
$('suser').oninput = userNote; $('suser').onkeydown = e => { if (e.key === 'Enter') closeSettings(); };
$('stheme').onchange = () => api.setSettings({ theme: $('stheme').value }); $('ssetup').onchange = () => { $('setup').checked = $('ssetup').checked; api.setSettings({ setup: $('ssetup').checked }); };
$('sclear').onclick = async () => { drawSaved(await api.forget('server', null)); $('sservh').focus(); };
$('saddbox').onsubmit = async e => { e.preventDefault(); const m = await api.addAgent($('saddt').value); $('sadderr').textContent = m; if (!m) { $('saddt').value = ''; drawSaved(await api.saved()); drawVaults(); } };
$('choose').onclick = openSettings;
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === ',') { e.preventDefault(); openSettings(); } else if (e.key === 'Escape' && !$('settings').hidden) closeSettings(); });
api.settings().then(s => { $('setup').checked = s.setup; if (s.user) $('server').placeholder = '192.168.1.10'; });
function leave() { try { localStorage.setItem('set', '1'); } catch {} $('guide').hidden = true; $('nav').hidden = $('form').hidden = false; loadKeys(); loadServers(); $('server').focus(); }
$('help').onclick = () => { guide(); check(); }; $('recheck').onclick = check; $('next').onclick = leave;
let seen = false; try { seen = localStorage.getItem('set'); } catch {}
if (seen) leave(); else { guide(); check(); }
