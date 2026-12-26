// An update is started with --selftest before it is put in place. It must end by itself, also if something is wrong
const TEST = process.argv.includes('--selftest'); if (TEST) process.on('uncaughtException', () => process.exit(1));
const { app, BrowserWindow, ipcMain, Menu, clipboard, shell, nativeTheme, screen, net, systemPreferences } = require('electron');
const { execFile } = require('child_process');
const fs = require('fs'), path = require('path');
const lib = require('./lib'), update = require('./update');
const WIN = process.platform === 'win32';
if (TEST) process.exit(0);
app.commandLine.appendSwitch('use-mock-keychain'); // the app stores nothing secret
let win, job = null, answer = null;
const send = (c, ...a) => { if (win && !win.isDestroyed()) win.webContents.send(c, ...a); };
function open() {
  const room = screen.getPrimaryDisplay().workAreaSize.height - 40; // small laptop screens
  win = new BrowserWindow({ width: 480, height: Math.min(500, room), minWidth: 400, minHeight: 420, title: 'KeyCourier', useContentSize: true, ...(WIN ? { autoHideMenuBar: true } : { titleBarStyle: 'hiddenInset' }), show: false, fullscreenable: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false } });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.on('context-menu', (_, p) => { if (p.isEditable) Menu.buildFromTemplate([{ role: 'cut', label: 'Cut' }, { role: 'copy', label: 'Copy' }, { role: 'paste', label: 'Paste' }]).popup({ window: win }); });
  if (WIN) win.webContents.on('before-input-event', (e, i) => { // no menu bar on Windows, so zoom is handled here
    if (i.type !== 'keyDown' || !i.control || i.alt) return;
    const z = win.webContents.getZoomLevel(), n = i.key === '+' || i.key === '=' ? z + 0.5 : i.key === '-' ? z - 0.5 : i.key === '0' ? 0 : null;
    if (n !== null) { e.preventDefault(); win.webContents.setZoomLevel(Math.max(-2, Math.min(5, n))); }
  });
  win.once('ready-to-show', () => win.show());
  win.on('focus', () => send('accent', accent())); // it may have been changed in the system's settings
  win.on('closed', () => { win = null; if (job) job.cancel(); });
  win.loadFile(path.join(__dirname, 'index.html'));
}
const only = app.requestSingleInstanceLock();
if (!only) app.quit();
const front = () => { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); };
app.on('second-instance', front);
app.on('window-all-closed', () => app.quit());
const UNSAVED = 'The change could not be saved. Check that the disk is not full, and try again.';
const accent = () => { try { return systemPreferences.getAccentColor(); } catch { return ''; } }; // not on Linux, where the tests run
ipcMain.handle('accent', accent);
ipcMain.handle('keys', () => lib.listKeys());
ipcMain.handle('servers', () => lib.listServers());
ipcMain.handle('check', (_, server, key) => ({ server: lib.parseServer(server).error || '', key: lib.parseKey(key) }));
ipcMain.handle('settings', () => ({ ...lib.getSettings(), version: app.getVersion(), managed: update.managed() }));
ipcMain.handle('setSettings', (_, o) => { let s; try { s = lib.setSettings(o); } catch { s = { ...lib.getSettings(), error: UNSAVED }; } nativeTheme.themeSource = s.theme; return s; });
ipcMain.handle('vaultChoices', () => lib.vaultChoices());
ipcMain.handle('saved', () => lib.saved());
ipcMain.handle('forget', (_, kind, v) => { try { return lib.forget(kind, v === null ? null : String(v)); } catch { return { ...lib.saved(), error: UNSAVED }; } });
ipcMain.handle('addAgent', (_, t) => lib.addAgent(t));
ipcMain.handle('openVault', (_, id) => { if (WIN) return void shell.openPath(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'services.msc')); const p = lib.vaultApp(id); if (p) execFile('open', [p], () => {}); });
ipcMain.handle('clip', (_, t) => clipboard.writeText(String(t)));
ipcMain.on('answer', (_, a) => { const f = answer; answer = null; if (f) f(a); });
ipcMain.on('cancel', () => { if (job) job.cancel(); if (answer) { answer(null); answer = null; } });
// Settings cannot open while the app works with a server
const menu = on => { const m = Menu.getApplicationMenu(); for (const id of ['updates', 'settings']) { const i = m && m.getMenuItemById(id); if (i) i.enabled = on; } };
ipcMain.handle('copy', async (_, req) => {
  if (job) return { ok: false, message: 'The app is already working.' };
  if (closing) return { ok: false, message: 'KeyCourier is closing to update.' };
  menu(false); job = new lib.Job(p => new Promise(r => { answer = r; send('prompt', p); }));
  try { return await lib.copyKey(job, req, (...a) => send('step', ...a)); }
  catch (e) { return { ok: false, message: 'An unexpected error occurred in the app.', detail: String(e.stack || e) }; }
  finally { job = null; answer = null; menu(true); }
});
// Updates: a new version is fetched and checked while the app is open, and put in place when it closes
let found = null, fetching = null, ready = null, closing = false, tidy = Promise.resolve();
const get = (...a) => net.fetch(...a), auto = () => lib.getSettings().updates;
const target = WIN ? '' : update.place(process.execPath); // the app to replace on a Mac
const oldDir = () => path.join(app.getPath('userData'), 'update'), updateDir = () => WIN && process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'KeyCourier', 'update') : oldDir(); // not in the part of the profile that is copied over the network
const offline = e => /net::|fetch failed|abort|timeout/i.test(e.name + ' ' + e.message);
const offer = () => send('update', found ? found.version : '', !!(found && ready && ready.version === found.version));
async function prepare(u, stop, onProgress) {
  if (ready && ready.version === u.version && (!WIN || await update.same(u, ready.file))) return;
  const old = ready; ready = null; if (!WIN && old) await update.remove(old.dir);
  const file = await update.have(u, updateDir()) || await update.download(u, updateDir(), get, onProgress, stop.signal);
  if (WIN) ready = { version: u.version, file };
  else {
    ready = { version: u.version, dir: await update.unpack(u, file, target, stop.signal) };
    fs.rmSync(path.dirname(file), { recursive: true, force: true });
  }
}
async function checkUpdate() {
  if (update.managed()) return { version: '' };
  await tidy;
  if (fetching || closing) return { version: found.version, busy: true };
  let n;
  try { n = await update.check(app.getVersion(), get); }
  catch (e) { return { error: offline(e) ? 'Could not check for updates. Check your internet connection and try again.' : 'Could not check for updates, because the answer from GitHub was not usable. Try again later.' }; }
  if (fetching || closing) return { version: found.version, busy: true };
  found = n;
  if (!n && ready) { if (!WIN) update.remove(ready.dir); ready = null; } // it was withdrawn
  if (!n || !auto() || !WIN && !target) { offer(); return { version: n ? n.version : '' }; }
  if (!WIN && ready && ready.version === n.version) { offer(); return { version: n.version }; }
  // If this fails, the user can still click Update, and then sees why
  const stop = fetching = new AbortController();
  prepare(n, stop, () => {}).catch(() => {}).finally(() => { fetching = null; offer(); });
  return { version: n.version, busy: true };
}
ipcMain.handle('checkUpdate', checkUpdate);
ipcMain.handle('updateNews', () => shell.openExternal(update.RELEASES + '/latest'));
ipcMain.on('cancelUpdate', () => { if (fetching) fetching.abort(); });
// Update now, and open the app again. Returns { ok } when the app is about to close, { cancelled }, or { message }
ipcMain.handle('installUpdate', async () => {
  if (!found) return { message: 'The update is no longer available. Check for updates again later.' };
  if (fetching || closing) return { message: 'The update is already on its way.' };
  if (job) return { message: 'Wait until the app has finished with the server.' };
  if (!WIN && !target) return { message: 'KeyCourier cannot replace itself in this folder. Move it to Applications and open it from there. If you are not an administrator on this Mac, ask one to install the new version.' };
  const stop = fetching = new AbortController(), quick = ready && ready.version === found.version;
  try {
    let last = -1; await prepare(found, stop, p => { const n = Math.floor(p * 100); if (n !== last) send('updateProgress', last = n); });
    if (stop.signal.aborted) return { cancelled: true };
    if (job) return { message: 'The update is downloaded. Click Update when the app has finished with the server.' };
    closing = true; // from here on, no new work with a server
    if (WIN) await update.setup(ready.file, true);
    else {
      try { update.swap(ready.dir, target, app.getVersion()); } catch (e) { update.remove(ready.dir); ready = null; throw e; } // so the next try fetches it again
      await update.reopen(target);
    }
    ready = null; setTimeout(() => app.quit(), quick ? 700 : 3000); return { ok: true }; // time to read why the app closes, also after a long download
  } catch (e) {
    closing = false; if (stop.signal.aborted) return { cancelled: true };
    return { message: e.code === 'ENOSPC' ? 'There is not enough space on the disk for the update. Free up some space, and click Update again.'
      : offline(e) ? 'The download stopped. Check your internet connection, and click Update again.' : 'The update could not be installed, and KeyCourier is unchanged. Try again, or click What is new and download it there.' };
  } finally { fetching = null; }
});
// The user closed the app: put the update in place, and leave the app closed. If it fails, the old version stays, and it is tried again next time
app.on('will-quit', () => {
  if (fetching) fetching.abort();
  if (ready && auto()) try { if (WIN) update.setup(ready.file, false).catch(() => {}); else update.swap(ready.dir, target, app.getVersion()); } catch {}
});
app.whenReady().then(() => {
  if (!only) return;
  nativeTheme.themeSource = lib.getSettings().theme;
  if (WIN) Menu.setApplicationMenu(null);
  else Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'KeyCourier', submenu: [{ role: 'about', label: 'About KeyCourier' }, { id: 'updates', label: 'Check for Updates…', click: () => { front(); send('openSettings', true); } }, { type: 'separator' }, { id: 'settings', label: 'Settings…', accelerator: 'Cmd+,', click: () => { front(); send('openSettings'); } }, { type: 'separator' }, { role: 'hide', label: 'Hide' }, { role: 'hideOthers', label: 'Hide Others' }, { type: 'separator' }, { role: 'quit', label: 'Quit KeyCourier' }] },
    { label: 'Edit', submenu: [{ role: 'undo', label: 'Undo' }, { role: 'redo', label: 'Redo' }, { type: 'separator' }, { role: 'cut', label: 'Cut' }, { role: 'copy', label: 'Copy' }, { role: 'paste', label: 'Paste' }, { role: 'selectAll', label: 'Select All' }] },
    { label: 'View', submenu: [{ role: 'zoomIn', label: 'Zoom In' }, { role: 'zoomOut', label: 'Zoom Out' }, { role: 'resetZoom', label: 'Actual Size' }] },
    { label: 'Window', submenu: [{ role: 'minimize', label: 'Minimize' }, { role: 'close', label: 'Close' }] }]));
  open();
  if (app.isPackaged) {
    update.clean(updateDir()); update.clean(oldDir()); // installers from earlier updates
    // The old version is only deleted when this one has shown its window
    win.webContents.once('did-finish-load', () => setTimeout(() => {
      if (target) tidy = update.leftover(target, app.getVersion()).then(r => { ready = r; }, () => {});
      if (auto()) checkUpdate();
    }, 2000));
  }
});
