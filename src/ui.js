const $ = id => document.getElementById(id);
let keys = [], sel = -1, loadNo = 0, loading = false, from = 'form', pasting = false, running = false, fixed = false;
function pick(n, focus) {
  sel = n;
  [...$('keys').children].forEach((b, i) => { b.setAttribute('aria-checked', i === n); b.tabIndex = i === n ? 0 : -1; if (i === n && focus) b.focus(); });
  const k = keys[n]; $('kinfo').textContent = k ? k.fp : ''; $('kinfo').title = k ? k.type : '';
  draw();
}
// The key and server shown while the app works. They follow the form, and keep what was sent while a key is on its way
function draw() {
  if (running || !$('work').hidden) return;
  const g = !$('guide').hidden, k = !g && !pasting && keys[sel], s = !g && $('server').value.trim();
  $('rkey').textContent = $('rkey').title = k ? k.name : 'Your key'; $('rserver').textContent = $('rserver').title = s || 'Your server';
}
const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };
// The error is shown right after the field it is about
const fail = (at, text) => { at.after($('err')); if (at !== $('nokeys')) at.setAttribute('aria-invalid', 'true'); $('err').textContent = text; };
const clear = () => { $('err').textContent = ''; $('server').removeAttribute('aria-invalid'); $('pub').removeAttribute('aria-invalid'); };
const head = id => $(id).querySelector('h1').focus();
// A plain count is only read aloud, because the list already shows it
const status = (t, quiet) => { $('keystatus').classList.toggle('sr', quiet); if ($('keystatus').textContent !== t) $('keystatus').textContent = t; };
async function loadKeys() {
  const my = ++loadNo; loading = true; status('Looking for keys…', keys.length > 0);
  const r = await api.keys(); if (my !== loadNo) return; // a newer load is running
  // Read the choice after waiting, so a key picked meanwhile is kept
  const old = keys[sel] && keys[sel].key, had = $('keys').contains(document.activeElement);
  loading = false; keys = r.keys;
  $('keys').replaceChildren(...keys.map((k, n) => {
    const b = el('button', 'key', el('b', '', k.name), ' ', el('span', '', k.vault));
    b.type = 'button'; b.setAttribute('role', 'radio');
    b.onclick = () => { pick(n); clear(); };
    b.onkeydown = e => { const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); clear(); pick((n + d + keys.length) % keys.length, true); } };
    return b;
  }));
  const at = keys.findIndex(k => k.key === old), gone = old && at < 0 && keys.length;
  pick(Math.max(0, at), had);
  $('nokeys').hidden = keys.length > 0; clear();
  status(!keys.length ? 'There are no keys to choose right now. Unlock your password manager and check that its SSH agent is turned on.' : gone ? 'The key you chose is no longer available. Check the selection.' : keys.length === 1 ? '1 key found' : keys.length + ' keys found', keys.length > 0 && !gone);
  if (document.activeElement === $('server')) $('server').scrollIntoView({ block: 'nearest' }); // the list may have pushed it down
}
async function loadServers() {
  const s = await api.servers();
  $('recent').replaceChildren(...s.slice(0, 6).map(x => { const b = document.createElement('button'); b.type = 'button'; b.textContent = x; b.onclick = () => { $('server').value = x; $('server').focus(); clear(); draw(); }; return b; }));
  $('recentbox').hidden = !s.length;
}
$('retry').onclick = async () => { await loadKeys(); const a = document.activeElement; if (keys.length && (a === document.body || a === $('retry'))) pick(sel, true); }; // the button is gone now, but never take focus from another field
$('paste').onclick = () => {
  pasting = !pasting; clear(); $('pastebox').hidden = !pasting; $('keys').hidden = pasting;
  $('paste').textContent = pasting ? 'Choose from the list' : 'Paste a public key instead'; if (pasting) $('pub').focus(); draw();
};
$('server').oninput = $('pub').oninput = () => { clear(); draw(); };
$('server').onkeydown = e => { if (e.key === 'Enter') $('go').click(); };
$('go').onclick = async () => {
  if (running) return;
  // What was chosen when the button was clicked, also if the list changes meanwhile
  const k = pasting ? null : keys[sel], server = $('server').value.trim(), raw = pasting ? $('pub').value : k ? k.key : '', c = await api.check(server, raw);
  if (!c.key && !pasting && loading) { fail($('nokeys'), 'Wait, the app is still looking for keys.'); return; }
  if (!c.key) { (pasting ? $('pub') : $('keys').children[sel] || $('retry')).focus(); fail(pasting ? $('pub') : $('nokeys'), pasting ? 'That does not look like a public SSH key. It usually starts with ssh-ed25519 or ssh-rsa.' : keys.length ? 'Choose a key first.' : 'There is no key yet. Click Try again, or paste a public key.'); return; }
  if (c.server) { fail($('server'), c.server); $('server').focus(); return; }
  if (running || $('form').hidden) return; running = true; // Settings may have opened meanwhile
  $('form').hidden = $('nav').hidden = true; $('work').hidden = false; $('steps').replaceChildren(); $('steps').hidden = false;
  $('rkey').textContent = $('rkey').title = k ? k.name : 'Your key'; $('rserver').title = server;
  $('rserver').replaceChildren(...server.split(/(?<=@)/).flatMap((x, i) => i ? [document.createElement('wbr'), x] : [x])); // a long name breaks after the @
  $('result').hidden = $('again').hidden = true; $('cancel').hidden = false;
  head('work');
  const r = await api.copy({ key: raw, server, setup: $('setup').checked, agent: k ? k.agent : '' });
  running = false; $('cancel').classList.remove('primary'); $('ask').hidden = true; $('pw').value = '';
  for (const li of $('steps').querySelectorAll('.run')) { li.className = 'warn'; if (r.cancelled) li.lastChild.textContent = 'Login was not tested'; }
  if (r.cancelled && !r.copied) return back();
  if (r.cancelled) r.message = 'The key is on the server, but the login was not tested because you cancelled.';
  $('cancel').hidden = true; $('result').hidden = false; $('again').hidden = false; fixed = r.ok;
  $('steps').hidden = !r.ok && !r.copied; // the heading says the same
  $('rh').textContent = r.ok ? 'Done' : r.copied ? 'Almost done' : 'Could not add the key';
  $('rp').textContent = r.command ? 'You can now log in without a password. Open Terminal, paste this and press ' + (api.win ? 'Enter' : 'Return') + ':' : r.message;
  $('cmd').hidden = !r.command; $('cmdt').textContent = r.command || '';
  $('det').hidden = !r.detail; $('det').open = false; $('dett').textContent = r.detail || '';
  $('again').textContent = r.ok ? 'Add another server' : 'Go back and try again';
  if (!$('update').hidden && !updating) showOffer(); // found while the app worked, so it was not read aloud
  $('rh').focus();
};
function back() { clear(); $('work').hidden = true; $('form').hidden = $('nav').hidden = false; if (fixed) $('server').value = ''; fixed = false; draw(); loadServers(); $('server').focus(); }
$('again').onclick = back; $('cancel').onclick = () => api.cancel();
const clip = (b, t) => { const o = b.textContent; let timer; return async () => { await api.clip($(t).textContent); b.textContent = $('said').textContent = 'Copied'; clearTimeout(timer); timer = setTimeout(() => { b.textContent = o; $('said').textContent = ''; }, 1200); }; };
$('cmdc').onclick = clip($('cmdc'), 'cmdt'); $('detc').onclick = clip($('detc'), 'dett');
api.onStep((id, state, text) => {
  let li = document.getElementById('s-' + id);
  if (!li) { li = document.createElement('li'); li.id = 's-' + id; li.append(document.createElement('i'), document.createElement('span')); $('steps').append(li); }
  li.className = state; li.lastChild.textContent = text;
});
if (api.win) { document.body.classList.add('win'); $('addt').placeholder = $('saddt').placeholder = '\\\\.\\pipe\\…';
  $('help').textContent = 'Help'; $('opensettings').textContent = 'Settings'; for (const [a, b] of [['askok', 'cancel'], ['next', 'recheck']]) $(b).before($(a)); } // Windows has the main button first
let kind = '';
api.onPrompt(p => {
  kind = p.kind; const host = kind === 'hostkey', odd = host && /different type/i.test(p.text);
  // A changed server is the risky case, so Cancel becomes the main button
  $('ask').classList.toggle('odd', odd); $('askok').classList.toggle('primary', !odd); $('cancel').classList.toggle('primary', odd);
  // The server decides what its own questions say, so they must not look like the app's words
  const name = (/^The authenticity of host '([^' ]+)/.exec(p.text) || [])[1] || $('server').value.trim();
  const who = (/^\((\S+@\S+)\) password:?\s*$/i.exec(p.text) || /^(\S+@\S+)'s password:/.exec(p.text) || [])[1], foreign = kind === 'server' && !who;
  $('askh').textContent = odd ? 'Careful: the server looks different' : host ? 'Is this the right server?' : kind === 'passphrase' ? (p.retry ? 'Wrong passphrase. Try again' : 'Enter the passphrase for the key') : foreign ? (p.retry ? 'The server asks again' : 'The server asks') : p.retry ? 'Wrong password. Try again' : 'Enter the server password';
  $('askp').textContent = odd ? 'Your computer knows ' + name + ' with a different key. Only continue if you know the server was changed. Otherwise, click Cancel and ask whoever runs it. The fingerprint is now:'
    : host ? 'This is the first time you connect to ' + name + '. Check the address. If you are unsure, compare this fingerprint with the one from whoever runs the server.'
    : foreign ? 'The server wrote the text below. Never enter the password for your password manager here.' : who ? 'For ' + who + '. It is not saved.' : p.text.replace(/:\s*$/, '') + '. It is not saved.';
  const f = host && /SHA256:\S+/.exec(p.text); $('fp').hidden = !host && !foreign; $('fp').textContent = f ? f[0].replace(/\.$/, '') : host || foreign ? p.text.trim() : ''; // kept apart from the app's own words
  $('pwbox').hidden = host; $('pw').value = ''; reveal(false); $('askok').textContent = host ? 'Yes, continue' : foreign ? 'Send' : 'Log in'; $('ask').hidden = false; (host ? $('askh') : $('pw')).focus();
});
$('ask').onsubmit = e => { e.preventDefault(); if (kind !== 'hostkey' && !$('pw').value) return; api.answer(kind === 'hostkey' ? 'yes' : $('pw').value); $('pw').value = ''; $('ask').hidden = true; $('cancel').classList.remove('primary'); reveal(false); head('work'); };
function reveal(on) { $('pw').type = on ? 'text' : 'password'; $('show').textContent = on ? 'Hide' : 'Show'; $('show').setAttribute('aria-label', on ? 'Hide password' : 'Show password'); }
$('show').onclick = () => { reveal($('pw').type === 'password'); $('pw').focus(); };
async function check() {
  if ($('recheck').getAttribute('aria-disabled') === 'true') return;
  $('recheck').setAttribute('aria-disabled', 'true'); // not disabled, or the keyboard focus would be lost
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
  $('recheck').setAttribute('aria-disabled', 'false');
  return r.keys.length > 0;
}
$('addopen').onclick = () => { $('addbox').hidden = !$('addbox').hidden; $('addopen').setAttribute('aria-expanded', !$('addbox').hidden); if (!$('addbox').hidden) { $('addbox').scrollIntoView({ block: 'end' }); $('addt').focus({ preventScroll: true }); } };
$('addbox').onsubmit = async e => { e.preventDefault(); const m = await api.addAgent($('addt').value); $('adderr').textContent = m; if (m) $('adderr').scrollIntoView({ block: 'nearest' }); if (!m) { $('addt').value = ''; $('addbox').hidden = true; $('addopen').setAttribute('aria-expanded', false); $('addopen').focus(); check(); } };
$('setuphelp').onclick = () => { guide(); check(); };
function guide() { if (running) return; $('form').hidden = $('work').hidden = $('settings').hidden = $('nav').hidden = true; $('guide').hidden = false; draw(); head('guide'); }
// One press or click forgets one item. The next button takes its place, so a held key or a double-click must not reach it
function savedList(id, items, empty, kind) {
  $(id).replaceChildren(...(items.length ? items : [null]).map(x => {
    const li = document.createElement('li'), t = document.createElement('span'); t.textContent = x === null ? empty : x; li.append(t);
    if (x === null) li.className = 'empty';
    else { const b = document.createElement('button'); b.textContent = 'Forget'; b.setAttribute('aria-label', 'Forget ' + x); b.onkeydown = e => { if (e.repeat) e.preventDefault(); }; b.onclick = async e => { if (e.detail > 1) return; const n = [...$(id).children].indexOf(li); drawSaved(await api.forget(kind, x)); const l = $(id).querySelectorAll('button'); (l[Math.min(n, l.length - 1)] || $(kind === 'agent' ? 'sagenth' : 'sservh')).focus(); }; li.append(b); }
    return li;
  }));
}
const saveError = r => { $('sfail').textContent = r.error || ''; return !r.error; }, set = async o => saveError(await api.setSettings(o));
function drawSaved(s) { saveError(s); savedList('sservers', s.servers, 'None yet', 'server'); savedList('sagents', s.agents, 'None. The app finds most of them itself.', 'agent'); $('sclear').hidden = !s.servers.length; }
async function drawVaults() {
  const l = await api.vaultChoices();
  $('svaults').replaceChildren(...l.map(v => {
    const la = document.createElement('label'), c = document.createElement('input'), n = document.createElement('span');
    c.type = 'checkbox'; c.value = v.id; c.checked = v.on; n.textContent = v.name; la.append(c, n);
    if (v.found) { const f = document.createElement('small'); f.textContent = 'Found'; la.append(f); }
    c.onchange = async () => { vaultNote(); await set({ vaults: chosen() }); };
    return la;
  }));
  vaultNote();
}
const chosen = () => [...document.querySelectorAll('#svaults input:checked')].map(c => c.value);
function vaultNote() {
  const n = chosen().length;
  $('svnote').textContent = api.win ? 'Choose the ones you use, so the help fits them. Windows can only use one SSH agent at a time, so only turn it on in one.'
    : n ? 'Only keys from ' + (n === 1 ? 'this one' : 'these') + ', and from agents the app does not recognize. Select none to use them all.' : 'None selected, so the app uses them all.';
}
let opening = false;
async function openSettings() {
  if (running || opening || !$('settings').hidden) return;
  opening = true; try { await showSettings(); } finally { opening = false; }
}
async function showSettings() {
  const s = await api.settings();
  $('suser').value = s.user; $('stheme').value = s.theme; $('ssetup').checked = s.setup; $('supdates').checked = s.updates; $('scheck').hidden = $('supdates').parentNode.hidden = s.managed; $('supnote').textContent = s.managed ? 'Your organization installs new versions.' : ''; $('sversion').textContent = 'Version ' + s.version;
  $('saddt').value = $('sadderr').textContent = ''; drawSaved(await api.saved()); await drawVaults(); userNote();
  if (running) return; // a key was sent off while this loaded
  from = ['guide', 'work'].find(id => !$(id).hidden) || 'form'; // go back there afterwards
  $('form').hidden = $('work').hidden = $('guide').hidden = $('nav').hidden = true; $('settings').hidden = false; $('settings').scrollTop = 0; title('Settings'); head('settings');
}
const title = t => { document.title = $('title').textContent = t; };
const userOk = () => !$('suser').value.trim() || /^[A-Za-z0-9_][\w.-]*$/.test($('suser').value.trim());
function userNote() { const ok = userOk(); $('snote').className = ok ? 'note' : 'bad'; $('suser').setAttribute('aria-invalid', !ok); $('snote').textContent = ok ? 'Used when you only enter the server’s address.' : 'A username can only have letters, numbers, periods, hyphens and _.'; }
async function closeSettings() {
  if (!userOk()) return $('suser').focus();
  const told = $('sfail').textContent, r = await api.setSettings({ user: $('suser').value.trim() }); hint(r.user); if (!saveError(r) && !told) return; // say it once, but never lock the user in
  $('settings').hidden = true; title('KeyCourier');
  if (from === 'form') return leave();
  $(from).hidden = false; head(from); if (from === 'guide') check();
}
$('opensettings').onclick = openSettings; api.onSettings(async u => { await openSettings(); if (u && !$('settings').hidden) { $('suph').scrollIntoView(); $('scheck').focus(); $('scheck').click(); } }); $('sdone').onclick = closeSettings;
$('suser').oninput = userNote; $('suser').onkeydown = e => { if (e.key === 'Enter') closeSettings(); };
$('stheme').onchange = () => set({ theme: $('stheme').value }); $('ssetup').onchange = () => { $('setup').checked = $('ssetup').checked; set({ setup: $('ssetup').checked }); };
let sure = false; const unsure = () => { sure = false; $('sclear').textContent = 'Forget all servers'; };
$('sclear').onblur = () => { unsure(); $('said').textContent = ''; };
$('sclear').onkeydown = e => { if (e.repeat) e.preventDefault(); }; // a held key or a double-click is not a second answer
$('sclear').onclick = async e => { if (e.detail > 1) return; if (!sure) { sure = true; $('sclear').textContent = $('said').textContent = 'Click again to forget them all'; return; } unsure(); $('said').textContent = ''; drawSaved(await api.forget('server', null)); $('sservh').focus(); };
$('saddbox').onsubmit = async e => { e.preventDefault(); const m = await api.addAgent($('saddt').value); $('sadderr').textContent = m; if (m) $('sadderr').scrollIntoView({ block: 'nearest' }); if (!m) { $('saddt').value = ''; drawSaved(await api.saved()); drawVaults(); } };
$('supdates').onchange = () => set({ updates: $('supdates').checked });
$('scheck').onclick = async () => {
  if ($('scheck').getAttribute('aria-disabled') === 'true') return;
  $('scheck').setAttribute('aria-disabled', 'true'); $('supnote').textContent = 'Looking…';
  const r = await api.checkUpdate(); $('scheck').setAttribute('aria-disabled', 'false');
  $('supnote').textContent = r.error || (r.busy ? 'Version ' + r.version + ' is on its way. You can keep using the app.' : r.version ? 'Version ' + r.version + ' is available. See the bottom of the window.' : 'You have the newest version.');
};
let updating = false, offer = '', staged = false; // staged: already fetched, so it is put in place when the app closes
const showOffer = () => { $('upt').textContent = ''; setTimeout(() => { if (!updating) $('upt').textContent = offer; }, 50); };
// The line is shown before it gets its text, because some screen readers only read changes in what is already visible
api.onUpdate((v, s) => {
  if (updating) return; $('uperr').textContent = ''; $('update').hidden = !v; if (!v) return;
  staged = !!s; if (s) $('supnote').textContent = ''; $('upgo').textContent = staged ? 'Restart' : 'Update'; offer = 'KeyCourier ' + v + (staged ? ' is ready' : ' is available'); showOffer();
});
api.onUpdateProgress(n => { $('upbar').value = n; });
$('upnews').onclick = () => api.updateNews();
$('uplater').onclick = () => { if (updating) return api.cancelUpdate(); $('update').hidden = true; if (!$('settings').hidden) $('suph').focus({ preventScroll: true }); else if (!$('form').hidden) $('server').focus(); else if (!$('guide').hidden) head('guide'); else ($('result').hidden ? $('cancel') : $('rh')).focus(); };
$('upgo').onkeydown = e => { if (e.repeat) e.preventDefault(); }; // a double-click on Cancel must not start it again
$('upgo').onclick = async e => {
  if (updating || e.detail > 1) return; updating = true; const had = document.activeElement === $('upgo');
  $('uperr').textContent = ''; $('upt').textContent = staged ? 'Restarting…' : 'Downloading the update…'; $('upbar').value = 0; $('upbar').hidden = $('uplater').hidden = staged;
  $('uplater').textContent = 'Cancel update'; $('update').classList.add('show');
  $('upt').tabIndex = -1; if (had) $(staged ? 'upt' : 'uplater').focus(); $('upgo').hidden = $('upnews').hidden = true; // moved first, or the keyboard focus would be lost
  const r = await api.installUpdate(), at = [$('uplater'), $('upt')].includes(document.activeElement);
  if (r.ok) { $('upt').textContent = 'KeyCourier closes and opens again in the new version.'; if (at) $('upt').focus(); $('upbar').hidden = $('uplater').hidden = true; return; }
  updating = false; $('upt').textContent = offer; $('uperr').textContent = r.message || ''; $('upbar').hidden = true; $('upgo').hidden = $('upnews').hidden = false;
  $('uplater').textContent = 'Later'; $('uplater').hidden = false; if (at) $('upgo').focus();
  if (!r.message) $('update').classList.remove('show'); // an error stays in view, also while the app works
};
$('choose').onclick = openSettings;
// The system accent color, moved just enough that text on it (4.5) and the focus ring (3) can be seen. Without it, style.css has a blue
function accent(hex) {
  const m = /^#?([0-9a-f]{6})/i.exec(hex || ''); if (!m) return;
  const c = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)), lum = c => c.map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
  const seen = (c, on) => { const [a, b] = [lum(c), lum(on)].sort((x, y) => y - x); return (a + .05) / (b + .05); };
  const move = (c, to, on, min) => { while (seen(c, on) < min) c = c.map(v => Math.round(v + (to - v) * .04) + Math.sign(to - v) * (Math.abs(to - v) < 13 && v !== to)); return c; };
  const light = lum(c) > .34, set = (n, c) => document.documentElement.style.setProperty(n, 'rgb(' + c + ')');
  set('--acc', light ? c : move(c, 0, [255, 255, 255], 4.5)); set('--accink', light ? [0, 0, 0] : [255, 255, 255]);
  set('--ringl', move(c, 0, [236, 236, 236], 3)); set('--ringd', move(c, 255, [58, 58, 58], 3));
}
if (api.onAccent) api.onAccent(accent);
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === ',') { e.preventDefault(); openSettings(); } else if (e.key === 'Escape' && !$('settings').hidden) closeSettings(); });
api.settings().then(s => { $('setup').checked = s.setup; hint(s.user); });
function hint(u) { $('server').placeholder = u ? '192.168.1.10' : 'root@192.168.1.10'; $('shint').textContent = u ? 'Logs in as ' + u + ' unless you write another username.' : 'Your username, @ and the server’s address.'; }
function leave() { try { localStorage.setItem('set', '1'); } catch {} $('guide').hidden = true; $('nav').hidden = $('form').hidden = false; draw(); loadKeys(); loadServers(); $('server').focus(); }
$('help').onclick = () => { guide(); check(); }; $('recheck').onclick = check; $('next').onclick = leave;
let seen = false; try { seen = localStorage.getItem('set'); } catch {}
if (seen) leave(); else { guide(); check(); }
