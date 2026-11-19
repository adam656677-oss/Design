// Desktop shell (Electron). Thin on purpose: the app is the same code that runs in a browser; this adds real files (open, save, save as, recent)
// written crash-safely, and a menu. Run and tested on Linux (`npm run test:electron`, which drives it with Playwright under Xvfb); NOT yet run on Windows.
// To try it: `npm install`, then `npm run electron`.
const { app, BrowserWindow, Menu, dialog, ipcMain } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

let win = null,
  server = null;
const recentFile = () => path.join(app.getPath('userData'), 'recent.json');

async function loadSafe() {
  return import(pathToFileURL(path.join(__dirname, '..', 'src', 'core', 'safeSave.js')).href);
}
async function readRecent() {
  try {
    return JSON.parse(await fs.readFile(recentFile(), 'utf8'));
  } catch {
    return [];
  }
}
async function writeRecent(list) {
  const { writeFileSafe } = await loadSafe();
  await writeFileSafe(fs, recentFile(), JSON.stringify(list));
}
async function remember(file) {
  const { rememberRecent } = await loadSafe();
  await writeRecent(rememberRecent(await readRecent(), { path: file, name: path.basename(file) }));
  buildMenu();
}

async function openPath(file) {
  const { readFileSafe } = await loadSafe();
  const r = await readFileSafe(fs, file, { validate: (t) => JSON.parse(t).format === 'designapp-document' });
  if (!r) {
    dialog.showErrorBox('Could not open', `${file} could not be read.`);
    return null;
  }
  await remember(file);
  return { path: file, name: path.basename(file), text: r.text, recovered: r.recovered };
}
const send = (cmd, arg) => win?.webContents.send('host:command', cmd, arg);

async function buildMenu() {
  const recent = await readRecent();
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: 'File',
        submenu: [
          { label: 'New', accelerator: 'CmdOrCtrl+N', click: () => send('new') },
          { label: 'Open...', accelerator: 'CmdOrCtrl+O', click: () => send('open') },
          {
            label: 'Open Recent',
            submenu: recent.length
              ? recent.map((e) => ({ label: e.name, sublabel: e.path, click: () => send('openRecent', e.path) }))
              : [{ label: 'No recent projects', enabled: false }],
          },
          { type: 'separator' },
          { label: 'Save', accelerator: 'CmdOrCtrl+S', click: () => send('save') },
          { label: 'Save As...', accelerator: 'CmdOrCtrl+Shift+S', click: () => send('saveAs') },
          { type: 'separator' },
          { role: 'quit' },
        ],
      },
      { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }] },
      { label: 'View', submenu: [{ role: 'reload' }, { role: 'togglefullscreen' }, { role: 'toggleDevTools' }] },
    ]),
  );
}

ipcMain.handle('host:open', async () => {
  const r = await dialog.showOpenDialog(win, { filters: [{ name: 'Design projects', extensions: ['json'] }], properties: ['openFile'] });
  return r.canceled || !r.filePaths[0] ? null : openPath(r.filePaths[0]);
});
ipcMain.handle('host:openRecent', (_e, file) => openPath(file));
ipcMain.handle('host:recent', () => readRecent());
ipcMain.handle('host:save', async (_e, { text, name, path: existing }) => {
  let file = existing;
  if (!file) {
    const r = await dialog.showSaveDialog(win, { defaultPath: name, filters: [{ name: 'Design projects', extensions: ['json'] }] });
    if (r.canceled || !r.filePath) return null;
    file = r.filePath;
  }
  const { writeFileSafe } = await loadSafe();
  await writeFileSafe(fs, file, text);
  await remember(file);
  return { path: file, name: path.basename(file) };
});

app.whenReady().then(async () => {
  const { startServer } = await import(pathToFileURL(path.join(__dirname, '..', 'serve.mjs')).href);
  server = await startServer(0);
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false },
  });
  await buildMenu();
  win.loadURL(`http://127.0.0.1:${server.address().port}/app/`);
});
app.on('window-all-closed', () => {
  server?.close();
  app.quit();
});
