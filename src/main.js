const { app, BrowserWindow, ipcMain, Menu, clipboard, shell, nativeTheme } = require('electron');
const { execFile } = require('child_process');
const path = require('path');
const lib = require('./lib');
const WIN = process.platform === 'win32';
app.commandLine.appendSwitch('use-mock-keychain'); // appen gemmer intet hemmeligt
let win, job = null, answer = null;
const send = (c, ...a) => { if (win && !win.isDestroyed()) win.webContents.send(c, ...a); };
function open() {
  win = new BrowserWindow({ width: 460, height: 730, minWidth: 400, minHeight: 520, title: 'SSH til server', useContentSize: true, ...(WIN ? { autoHideMenuBar: true } : { titleBarStyle: 'hiddenInset' }), show: false, fullscreenable: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false } });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => { win = null; if (job) job.cancel(); });
  win.loadFile(path.join(__dirname, 'index.html'));
}
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win) win.focus(); });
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
  nativeTheme.themeSource = lib.getSettings().theme;
  if (WIN) Menu.setApplicationMenu(null);
  else Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'SSH til server', submenu: [{ role: 'about', label: 'Om SSH til server' }, { type: 'separator' }, { label: 'Indstillinger …', accelerator: 'Cmd+,', click: () => send('openSettings') }, { type: 'separator' }, { role: 'hide', label: 'Skjul' }, { type: 'separator' }, { role: 'quit', label: 'Afslut' }] },
    { label: 'Rediger', submenu: [{ role: 'undo', label: 'Fortryd' }, { type: 'separator' }, { role: 'cut', label: 'Klip' }, { role: 'copy', label: 'Kopiér' }, { role: 'paste', label: 'Sæt ind' }, { role: 'selectAll', label: 'Vælg alt' }] },
    { label: 'Vindue', submenu: [{ role: 'minimize', label: 'Minimer' }, { role: 'close', label: 'Luk' }] }]));
  open();
});
