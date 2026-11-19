// Exposes the few things the app may ask of the desktop shell. The page never gets Node.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('designHost', {
  open: () => ipcRenderer.invoke('host:open'),
  openRecent: (file) => ipcRenderer.invoke('host:openRecent', file),
  recent: () => ipcRenderer.invoke('host:recent'),
  save: (args) => ipcRenderer.invoke('host:save', args),
  onCommand: (fn) => ipcRenderer.on('host:command', (_e, cmd, arg) => fn(cmd, arg)),
  log: (level, message) => ipcRenderer.invoke('host:log', level, message).catch(() => {}),
});
