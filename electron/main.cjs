// Desktop shell (Electron). Thin on purpose: the app is the same code that runs in a browser; this adds real files (open, save, save as, recent)
// written crash-safely, and a menu. Run and tested on Linux (`npm run test:electron`, which drives it with Playwright under Xvfb); NOT yet run on Windows.
// To try it: `npm install`, then `npm run electron`.
const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

let win = null,
  server = null;
const recentFile = () => path.join(app.getPath('userData'), 'recent.json');

// ---- error log: problems from the shell and from the page go to <userData>/logs/design.log (kept under 1 MB; the older half moves to design.old.log)
const logDir = () => path.join(app.getPath('userData'), 'logs');
const logFile = () => path.join(logDir(), 'design.log');
let logging = Promise.resolve();
function log(level, message) {
  const line = `${new Date().toISOString()} ${level} ${String(message).replace(/\s+$/, '')}\n`;
  logging = logging
    .then(async () => {
      await fs.mkdir(logDir(), { recursive: true });
      const st = await fs.stat(logFile()).catch(() => null);
      if (st && st.size > 1024 * 1024) await fs.rename(logFile(), path.join(logDir(), 'design.old.log'));
      await fs.appendFile(logFile(), line);
    })
    .catch(() => {});
  return logging;
}
process.on('uncaughtException', (e) => log('ERROR', `shell: ${e?.stack ?? e}`));
process.on('unhandledRejection', (e) => log('ERROR', `shell: ${e?.stack ?? e}`));
app.on('render-process-gone', (_e, _wc, d) => log('ERROR', `page stopped: ${d.reason} (exit ${d.exitCode})`));
app.on('child-process-gone', (_e, d) => log('ERROR', `${d.type} process stopped: ${d.reason}`));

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
      {
        label: 'Help',
        submenu: [
          {
            label: 'Show the error log',
            click: async () => {
              await fs.mkdir(logDir(), { recursive: true });
              await fs.appendFile(logFile(), '');
              shell.showItemInFolder(logFile());
            },
          },
          {
            label: 'About Design',
            click: () =>
              dialog.showMessageBox(win, {
                type: 'info',
                title: 'About Design',
                message: `Design ${app.getVersion()}`,
                detail: `Electron ${process.versions.electron}, Chrome ${process.versions.chrome}, Node ${process.versions.node}.\nError log: ${logFile()}`,
              }),
          },
        ],
      },
    ]),
  );
}

// the page may only ask from the app's own address (not from a page it was somehow sent to)
const fromApp = (e) => {
  try {
    const u = new URL(e.senderFrame?.url ?? '');
    return server && u.origin === `http://127.0.0.1:${server.address().port}`;
  } catch {
    return false;
  }
};
const guard =
  (fn) =>
  (e, ...args) => {
    if (!fromApp(e)) {
      log('WARN', `refused a request from ${e.senderFrame?.url ?? 'an unknown page'}`);
      throw new Error('Refused');
    }
    return fn(e, ...args);
  };
ipcMain.handle(
  'host:log',
  guard((_e, level, message) => log(level === 'ERROR' ? 'ERROR' : 'WARN', `page: ${String(message).slice(0, 4000)}`)),
);
ipcMain.handle(
  'host:open',
  guard(async () => {
    const r = await dialog.showOpenDialog(win, { filters: [{ name: 'Design projects', extensions: ['json'] }], properties: ['openFile'] });
    return r.canceled || !r.filePaths[0] ? null : openPath(r.filePaths[0]);
  }),
);
// only a file on the recent list: the page cannot name any other file to read
ipcMain.handle(
  'host:openRecent',
  guard(async (_e, file) => ((await readRecent()).some((x) => x.path === file) ? openPath(file) : null)),
);
ipcMain.handle(
  'host:recent',
  guard(() => readRecent()),
);
ipcMain.handle(
  'host:save',
  guard(async (_e, { text, name, path: existing }) => {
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
  }),
);

// one copy at a time: a second start brings the open window forward
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});
app.whenReady().then(async () => {
  const { startServer } = await import(pathToFileURL(path.join(__dirname, '..', 'serve.mjs')).href);
  server = await startServer(0);
  const origin = `http://127.0.0.1:${server.address().port}`;
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  // the window only ever shows the app: links to the web open in the browser, nothing opens a new window, and the page cannot be sent elsewhere
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(`${origin}/`)) {
      e.preventDefault();
      log('WARN', `blocked navigation to ${url}`);
    }
  });
  win.webContents.on('console-message', (_e, level, message, line, source) => {
    if (level >= 3) log('ERROR', `page console: ${message} (${source}:${line})`);
  });
  await buildMenu();
  log('INFO', `started Design ${app.getVersion()}`);
  win.loadURL(`${origin}/app/`);
});
app.on('window-all-closed', () => {
  server?.close();
  app.quit();
});
