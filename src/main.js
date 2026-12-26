const { app, BrowserWindow, ipcMain, Menu, clipboard, shell, nativeTheme, screen } = require('electron');
const { execFile } = require('child_process');
const path = require('path');
const lib = require('./lib');
const WIN = process.platform === 'win32';
app.commandLine.appendSwitch('use-mock-keychain'); // appen gemmer intet hemmeligt
let win, job = null, answer = null;
const send = (c, ...a) => { if (win && !win.isDestroyed()) win.webContents.send(c, ...a); };
function open() {
  const room = screen.getPrimaryDisplay().workAreaSize.height - 40; // små bærbare skærme
  win = new BrowserWindow({ width: 460, height: Math.min(730, room), minWidth: 400, minHeight: 420, title: 'SSH til server', useContentSize: true, ...(WIN ? { autoHideMenuBar: true } : { titleBarStyle: 'hiddenInset' }), show: false, fullscreenable: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false } });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.on('context-menu', (_, p) => { if (p.isEditable) Menu.buildFromTemplate([{ role: 'cut', label: 'Klip' }, { role: 'copy', label: 'Kopiér' }, { role: 'paste', label: 'Sæt ind' }]).popup({ window: win }); });
  if (WIN) win.webContents.on('before-input-event', (e, i) => { // ingen menulinje i Windows, så zoom klares her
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
ipcMain.handle('keys', () => lib.listKeys());
ipcMain.handle('servers', () => lib.listServers());
ipcMain.handle('check', (_, server, key) => ({ server: lib.parseServer(server).error || '', key: lib.parseKey(key) }));
ipcMain.handle('settings', () => ({ ...lib.getSettings(), version: app.getVersion() }));
ipcMain.handle('setSettings', (_, o) => { const s = lib.setSettings(o); nativeTheme.themeSource = s.theme; return s; });
ipcMain.handle('vaultChoices', () => lib.vaultChoices());
ipcMain.handle('saved', () => lib.saved());
ipcMain.handle('forget', (_, kind, v) => lib.forget(kind, v === null ? null : String(v)));
ipcMain.handle('addAgent', (_, t) => lib.addAgent(t));
ipcMain.handle('openVault', (_, id) => { if (WIN) return void shell.openPath(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'services.msc')); const p = lib.vaultApp(id); if (p) execFile('open', [p], () => {}); });
ipcMain.handle('clip', (_, t) => clipboard.writeText(String(t)));
ipcMain.on('answer', (_, a) => { const f = answer; answer = null; if (f) f(a); });
ipcMain.on('cancel', () => { if (job) job.cancel(); if (answer) { answer(null); answer = null; } });
ipcMain.handle('copy', async (_, req) => {
  if (job) return { ok: false, message: 'Appen er allerede i gang.' };
  job = new lib.Job(p => new Promise(r => { answer = r; send('prompt', p); }));
  try { return await lib.copyKey(job, req, (...a) => send('step', ...a)); }
  catch (e) { return { ok: false, message: 'Der skete en uventet fejl i appen.', detail: String(e.stack || e) }; }
  finally { job = null; answer = null; }
});
app.whenReady().then(() => {
  if (!only) return;
  nativeTheme.themeSource = lib.getSettings().theme;
  if (WIN) Menu.setApplicationMenu(null);
  else Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'SSH til server', submenu: [{ role: 'about', label: 'Om SSH til server' }, { type: 'separator' }, { label: 'Indstillinger …', accelerator: 'Cmd+,', click: () => { front(); send('openSettings'); } }, { type: 'separator' }, { role: 'hide', label: 'Skjul' }, { role: 'hideOthers', label: 'Skjul andre' }, { type: 'separator' }, { role: 'quit', label: 'Afslut' }] },
    { label: 'Rediger', submenu: [{ role: 'undo', label: 'Fortryd' }, { role: 'redo', label: 'Gentag' }, { type: 'separator' }, { role: 'cut', label: 'Klip' }, { role: 'copy', label: 'Kopiér' }, { role: 'paste', label: 'Sæt ind' }, { role: 'selectAll', label: 'Vælg alt' }] },
    { label: 'Vis', submenu: [{ role: 'zoomIn', label: 'Zoom ind' }, { role: 'zoomOut', label: 'Zoom ud' }, { role: 'resetZoom', label: 'Normal størrelse' }] },
    { label: 'Vindue', submenu: [{ role: 'minimize', label: 'Minimer' }, { role: 'close', label: 'Luk' }] }]));
  open();
});
