const { contextBridge, ipcRenderer: i } = require('electron');
contextBridge.exposeInMainWorld('api', {
  win: process.platform === 'win32', keys: () => i.invoke('keys'), servers: () => i.invoke('servers'), check: (s, k) => i.invoke('check', s, k),
  copy: r => i.invoke('copy', r), clip: t => i.invoke('clip', t), settings: () => i.invoke('settings'), setSettings: o => i.invoke('setSettings', o), vaultChoices: () => i.invoke('vaultChoices'), saved: () => i.invoke('saved'), forget: (k, v) => i.invoke('forget', k, v),
  onSettings: f => i.on('openSettings', (_, u) => f(u)), checkUpdate: () => i.invoke('checkUpdate'), installUpdate: () => i.invoke('installUpdate'), cancelUpdate: () => i.send('cancelUpdate'), updateNews: () => i.invoke('updateNews'),
  onUpdate: f => i.on('update', (_, v, done) => f(v, done)), onUpdateProgress: f => i.on('updateProgress', (_, n) => f(n)), addAgent: t => i.invoke('addAgent', t), openVault: id => i.invoke('openVault', id),
  onAccent: f => { i.invoke('accent').then(f); i.on('accent', (_, c) => f(c)); },
  answer: a => i.send('answer', a), cancel: () => i.send('cancel'),
  onStep: f => i.on('step', (_, ...a) => f(...a)), onPrompt: f => i.on('prompt', (_, p) => f(p)) });
