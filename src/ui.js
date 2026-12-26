const $ = id => document.getElementById(id);
let keys = [], sel = -1, pasting = false, running = false, fixed = false;
function pick(n, focus) {
  sel = n;
  [...$('keys').children].forEach((b, i) => { b.setAttribute('aria-checked', i === n); b.tabIndex = i === n ? 0 : -1; if (i === n && focus) b.focus(); });
}
const head = id => $(id).querySelector('h1').focus();
async function loadKeys() {
  $('loading').hidden = false; $('nokeys').hidden = true;
  $('retry').disabled = true;
  const old = keys[sel] && keys[sel].key, r = await api.keys();
  $('retry').disabled = false; $('loading').hidden = true; keys = r.keys;
  $('keys').replaceChildren(...keys.map((k, n) => {
    const b = document.createElement('button'), t = document.createElement('b'), f = document.createElement('span');
    b.className = 'key'; b.type = 'button'; b.setAttribute('role', 'radio'); t.textContent = k.name; f.textContent = k.type.replace('ssh-', '') + '  ' + k.fp; const v = document.createElement('em'); v.textContent = k.vault; b.append(v, t, f);
    b.onclick = () => pick(n);
    b.onkeydown = e => { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); pick((n + d + keys.length) % keys.length, true); } };
    return b;
  }));
  pick(Math.max(0, keys.findIndex(k => k.key === old)));
  $('nokeys').hidden = keys.length > 0; $('why').textContent = 'Der er ingen nøgler at vælge lige nu. Lås din password-app op, og tjek, at dens SSH-agent er slået til.';
}
async function loadServers() {
  const s = await api.servers();
  $('recent').replaceChildren(...s.slice(0, 6).map(x => { const b = document.createElement('button'); b.type = 'button'; b.textContent = x; b.onclick = () => { $('server').value = x; $('err').textContent = ''; }; return b; }));
}
$('retry').onclick = loadKeys;
$('paste').onclick = () => {
  pasting = !pasting; $('pastebox').hidden = !pasting; $('keys').hidden = pasting;
  $('paste').textContent = pasting ? 'Vælg fra listen i stedet' : 'Indsæt en offentlig nøgle selv'; if (pasting) $('pub').focus();
};
$('server').oninput = $('pub').oninput = () => $('err').textContent = '';
$('server').onkeydown = e => { if (e.key === 'Enter') $('go').click(); };
$('go').onclick = async () => {
  if (running) return;
  const raw = pasting ? $('pub').value : keys[sel] ? keys[sel].key : '', c = await api.check($('server').value, raw);
  if (!c.key) { (pasting ? $('pub') : $('server')).focus(); $('err').textContent = pasting ? 'Det ligner ikke en offentlig SSH-nøgle. Den starter typisk med ssh-ed25519 eller ssh-rsa.' : 'Vælg først en nøgle.'; return; }
  if (c.server) { $('err').textContent = c.server; $('server').focus(); return; }
  if (running) return; running = true;
  $('form').hidden = $('nav').hidden = true; $('work').hidden = false; $('steps').replaceChildren(); $('result').hidden = $('again').hidden = true; $('cancel').hidden = false;
  head('work');
  const r = await api.copy({ key: raw, server: $('server').value, setup: $('setup').checked, agent: pasting || !keys[sel] ? '' : keys[sel].agent });
  running = false; $('ask').hidden = true; $('pw').value = '';
  if (r.cancelled && !r.copied) return back();
  if (r.cancelled) r.message = 'Nøglen ligger på serveren, men login er ikke testet, fordi du annullerede.';
  $('cancel').hidden = true; $('result').hidden = false; $('again').hidden = false; fixed = r.ok;
  $('rh').textContent = r.ok ? 'Færdig' : r.copied ? 'Næsten færdig' : 'Det lykkedes ikke';
  $('rp').textContent = r.command ? 'Du kan nu logge ind i Terminal med:' : r.message;
  $('cmd').hidden = !r.command; $('cmdt').textContent = r.command || '';
  $('det').hidden = !r.detail; $('det').open = false; $('dett').textContent = r.detail || '';
  $('again').textContent = r.ok ? 'Tag en server mere' : 'Tilbage'; $('rh').focus();
};
function back() { $('err').textContent = ''; $('work').hidden = true; $('form').hidden = $('nav').hidden = false; if (fixed) $('server').value = ''; fixed = false; loadServers(); $('server').focus(); }
$('again').onclick = back; $('cancel').onclick = () => api.cancel();
const clip = (b, t) => async () => { const o = b.textContent; await api.clip($(t).textContent); b.textContent = 'Kopieret'; setTimeout(() => b.textContent = o, 1200); };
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
  $('askh').textContent = odd ? 'Pas på: serveren ser anderledes ud' : host ? 'Er det den rigtige server?' : p.retry ? 'Forkert adgangskode. Prøv igen' : /passphrase/i.test(p.text) ? 'Skriv kodeordet til nøglen' : 'Skriv adgangskoden til serveren';
  $('askp').textContent = odd ? 'Din computer kender serveren med en anden nøgle. Fortsæt kun, hvis du ved, at serveren er ændret. Klik ellers Annuller, og spørg den, der står for serveren. Fingeraftrykket er nu:'
    : host ? 'Det er første gang, du forbinder til ' + $('server').value.trim() + '. Tjek, at adressen er rigtig. Er du i tvivl, så sammenlign fingeraftrykket med det, den ansvarlige for serveren oplyser, eller klik Annuller. Serverens fingeraftryk:' : p.text.replace(/:\s*$/, '') + '. Den bliver ikke gemt.';
  const f = host && /SHA256:\S+/.exec(p.text); $('fp').hidden = !host; $('fp').textContent = f ? f[0].replace(/\.$/, '') : p.text;
  $('pw').hidden = host; $('pw').value = ''; $('askok').textContent = host ? 'Ja, fortsæt' : 'Log ind'; $('ask').hidden = false; (host ? $('askh') : $('pw')).focus();
});
$('ask').onsubmit = e => { e.preventDefault(); if (kind !== 'hostkey' && !$('pw').value) return; api.answer(kind === 'hostkey' ? 'yes' : $('pw').value); $('pw').value = ''; $('ask').hidden = true; head('work'); };
async function check() {
  $('recheck').disabled = true;
  if (!$('checks').children.length) { const li = document.createElement('li'); li.className = 'run'; li.append(document.createElement('i'), 'Leder efter password-apps …'); $('checks').append(li); }
  const r = await api.keys();
  $('none').hidden = r.vaults.length > 0;
  $('checks').replaceChildren(...r.vaults.map(v => {
    const li = document.createElement('li'), d = document.createElement('div'), b = document.createElement('b'), p = document.createElement('p');
    li.className = v.keys ? 'ok' : 'warn'; b.textContent = v.name; d.append(b, p); li.append(document.createElement('i'), d);
    p.textContent = v.keys ? (v.keys === 1 ? '1 nøgle klar' : v.keys + ' nøgler klar') : v.agent && !['system', 'win'].includes(v.id) ? 'Agenten er slået til, men deler ingen nøgler. Lås appen op, og tjek, at der ligger en SSH-nøgle i den.' : v.hint;
    if (!v.keys && v.installed) { const o = document.createElement('button'); o.textContent = v.open || 'Åbn ' + v.name; o.onclick = () => api.openVault(v.id); d.append(o); }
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
    else { const b = document.createElement('button'); b.textContent = 'Glem'; b.setAttribute('aria-label', 'Glem ' + x); b.onclick = async () => { const n = [...$(id).children].indexOf(li); drawSaved(await api.forget(kind, x)); const l = $(id).querySelectorAll('button'); (l[Math.min(n, l.length - 1)] || $(kind === 'agent' ? 'sagenth' : 'sservh')).focus(); }; li.append(b); }
    return li;
  }));
}
function drawSaved(s) { savedList('sservers', s.servers, 'Ingen endnu', 'server'); savedList('sagents', s.agents, 'Ingen. Appen finder selv de fleste.', 'agent'); $('sclear').hidden = !s.servers.length; }
async function drawVaults() {
  const l = await api.vaultChoices();
  $('svaults').replaceChildren(...l.map(v => {
    const la = document.createElement('label'), c = document.createElement('input'), n = document.createElement('span');
    c.type = 'checkbox'; c.value = v.id; c.checked = v.on; n.textContent = v.name; la.append(c, n);
    if (v.found) { const f = document.createElement('small'); f.textContent = 'Fundet'; la.append(f); }
    c.onchange = async () => { vaultNote(); await api.setSettings({ vaults: chosen() }); };
    return la;
  }));
  vaultNote();
}
const chosen = () => [...document.querySelectorAll('#svaults input:checked')].map(c => c.value);
function vaultNote() {
  const n = chosen().length;
  $('svnote').textContent = api.win ? 'Vælg dem, du bruger, så passer hjælpen til dem. Windows kan kun bruge én SSH-agent ad gangen, så hav den kun slået til i én.'
    : n ? 'Appen henter kun nøgler fra ' + (n === 1 ? 'den valgte' : 'de ' + n + ' valgte') + (n ? '. Fjern alle flueben for at bruge dem alle.' : '') : 'Vælg en eller flere. Lige nu henter appen nøgler fra dem alle.';
}
async function openSettings() {
  if (running || !$('settings').hidden) return;
  const s = await api.settings(); if (running) return;
  $('suser').value = s.user; $('stheme').value = s.theme; $('ssetup').checked = s.setup; $('sversion').textContent = 'Version ' + s.version;
  $('saddt').value = $('sadderr').textContent = ''; drawSaved(await api.saved()); await drawVaults(); userNote();
  $('form').hidden = $('work').hidden = $('guide').hidden = $('nav').hidden = true; $('settings').hidden = false; $('settings').scrollTop = 0; head('settings');
}
const userOk = () => !$('suser').value.trim() || /^[A-Za-z0-9_][\w.-]*$/.test($('suser').value.trim());
function userNote() { const ok = userOk(); $('snote').className = ok ? 'note' : 'bad'; $('suser').setAttribute('aria-invalid', !ok); $('snote').textContent = ok ? 'Bruges, når du kun skriver serverens adresse.' : 'Et brugernavn må kun have bogstaver, tal, punktum, bindestreg og _.'; }
async function closeSettings() {
  if (!userOk()) return $('suser').focus();
  const s = await api.setSettings({ user: $('suser').value.trim() });
  $('setup').checked = s.setup; $('settings').hidden = true; leave();
}
$('opensettings').onclick = openSettings; api.onSettings(openSettings); $('sdone').onclick = closeSettings;
$('suser').oninput = userNote; $('suser').onkeydown = e => { if (e.key === 'Enter') closeSettings(); };
$('stheme').onchange = () => api.setSettings({ theme: $('stheme').value }); $('ssetup').onchange = () => api.setSettings({ setup: $('ssetup').checked });
$('sclear').onclick = async () => { drawSaved(await api.forget('server', null)); $('sservh').focus(); };
$('saddbox').onsubmit = async e => { e.preventDefault(); const m = await api.addAgent($('saddt').value); $('sadderr').textContent = m; if (!m) { $('saddt').value = ''; drawSaved(await api.saved()); drawVaults(); } };
$('choose').onclick = openSettings;
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === ',') { e.preventDefault(); openSettings(); } else if (e.key === 'Escape' && !$('settings').hidden) closeSettings(); });
api.settings().then(s => { $('setup').checked = s.setup; if (s.user) $('server').placeholder = '192.168.1.10'; });
function leave() { try { localStorage.setItem('set', '1'); } catch {} $('guide').hidden = true; $('nav').hidden = $('form').hidden = false; loadKeys(); loadServers(); $('server').focus(); }
$('help').onclick = () => { guide(); check(); }; $('recheck').onclick = check; $('next').onclick = leave;
let seen = false; try { seen = localStorage.getItem('set'); } catch {}
if (seen) leave(); else { guide(); check(); }
