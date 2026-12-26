const { app, BrowserWindow, ipcMain, Menu, clipboard, shell, nativeTheme, screen, net } = require('electron');
const { execFile, spawn } = require('child_process');
const path = require('path');
const lib = require('./lib'), update = require('./update');
const WIN = process.platform === 'win32';
app.commandLine.appendSwitch('use-mock-keychain'); // the app stores nothing secret
let win, job = null, answer = null;
const send = (c, ...a) => { if (win && !win.isDestroyed()) win.webContents.send(c, ...a); };
function open() {
  const room = screen.getPrimaryDisplay().workAreaSize.height - 40; // small laptop screens
  win = new BrowserWindow({ width: 460, height: Math.min(750, room), minWidth: 400, minHeight: 420, title: 'KeyCourier', useContentSize: true, ...(WIN ? { autoHideMenuBar: true } : { titleBarStyle: 'hiddenInset' }), show: false, fullscreenable: false,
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
  win.on('closed', () => { win = null; if (job) job.cancel(); });
  win.loadFile(path.join(__dirname, 'index.html'));
}
const only = app.requestSingleInstanceLock();
if (!only) app.quit();
const front = () => { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); };
app.on('second-instance', front);
app.on('window-all-closed', () => app.quit());
const UNSAVED = 'The change could not be saved. Check that the disk is not full, and try again.';
ipcMain.handle('keys', () => lib.listKeys());
ipcMain.handle('servers', () => lib.listServers());
ipcMain.handle('check', (_, server, key) => ({ server: lib.parseServer(server).error || '', key: lib.parseKey(key) }));
ipcMain.handle('settings', () => ({ ...lib.getSettings(), version: app.getVersion() }));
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
  if (closing) return { ok: false, message: 'KeyCourier is closing to install the update.' };
  menu(false); job = new lib.Job(p => new Promise(r => { answer = r; send('prompt', p); }));
  try { return await lib.copyKey(job, req, (...a) => send('step', ...a)); }
  catch (e) { return { ok: false, message: 'An unexpected error occurred in the app.', detail: String(e.stack || e) }; }
  finally { job = null; answer = null; menu(true); }
});
// Updates: look on GitHub, and let the user decide when to install
let found = null, fetching = null, ready = null, closing = false;
const get = (...a) => net.fetch(...a);
const oldDir = () => path.join(app.getPath('userData'), 'update'), updateDir = () => WIN && process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'KeyCourier', 'update') : oldDir(); // not in the part of the profile that is copied over the network
const offline = e => /net::|fetch failed|abort|timeout/i.test(e.name + ' ' + e.message);
async function checkUpdate() {
  if (fetching || closing) return { version: found.version, busy: true };
  try {
    const n = await update.check(app.getVersion(), get);
    if (fetching || closing) return { version: found.version, busy: true };
    found = n; send('update', n ? n.version : ''); return { version: n ? n.version : '' };
  } catch (e) { return { error: offline(e) ? 'Could not check for updates. Check your internet connection and try again.' : 'Could not check for updates, because the answer from GitHub was not usable. Try again later.' }; }
}
ipcMain.handle('checkUpdate', checkUpdate);
ipcMain.handle('updateNews', () => shell.openExternal(update.RELEASES + '/latest'));
ipcMain.on('cancelUpdate', () => { if (fetching) fetching.abort(); });
// Returns { ok } when the installer is open, { cancelled }, or { message }
ipcMain.handle('installUpdate', async () => {
  if (!found) return { message: 'The update is no longer available. Check for updates again later.' };
  if (fetching || closing) return { message: 'The update is already on its way.' };
  if (job) return { message: 'Wait until the app has finished with the server.' };
  const u = found, stop = fetching = new AbortController();
  try {
    if (!ready || ready.sha256 !== u.sha256 || !await update.same(u, ready.file)) {
      let last = -1; ready = null;
      const file = await update.download(u, updateDir(), get, p => { const n = Math.floor(p * 100); if (n !== last) send('updateProgress', last = n); }, stop.signal);
      ready = { file, sha256: u.sha256 };
    }
    if (stop.signal.aborted) return { cancelled: true };
    if (job) return { message: 'The update is downloaded. Click Update to install it.' };
    closing = true; // from here on, no new work with a server
    // The installer needs the app to be closed
    if (WIN) await new Promise((ok, no) => { const c = spawn(ready.file, [], { detached: true, stdio: 'ignore' }); c.once('spawn', ok); c.once('error', no); c.unref(); });
    else { const e = await shell.openPath(ready.file); if (e) throw new Error(e); }
    setTimeout(() => app.quit(), WIN ? 1500 : 5000); return { ok: true }; // time to read why the app closes, but the Windows installer must not find it open
  } catch (e) {
    closing = false; if (stop.signal.aborted) return { cancelled: true };
    return { message: e.code === 'ENOSPC' ? 'There is not enough space on the disk for the update. Free up some space, and click Update again.'
      : offline(e) ? 'The download stopped. Check your internet connection, and click Update again.' : 'The update could not be installed. Click Update to try again, or click What is new and download it there.' };
  } finally { fetching = null; }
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
    if (lib.getSettings().updates) win.webContents.once('did-finish-load', () => setTimeout(checkUpdate, 2000));
  }
});
