// Drives the real Electron shell (electron/main.cjs) with Playwright: menu, the host bridge, Save As, Open, Open Recent and the page's lack of Node.
// Needs a display: on Linux run `xvfb-run -a node e2e/electron.cjs` (root also needs the --no-sandbox the script passes). Not part of `npm test`.
const { _electron } = require('playwright');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const electronPath = require('electron');
let failed = 0;
const ok = (c, m) => {
  console.log(`${c ? 'PASS' : 'FAIL'} ${m}`);
  if (!c) failed++;
};

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'designapp-electron-'));
  const file = path.join(dir, 'kitchen.design.json');
  // DESIGN_PACKAGED=dist/linux-unpacked/designapp runs the packaged app (electron-builder output) instead of the source tree
  const packaged = process.env.DESIGN_PACKAGED && path.resolve(process.env.DESIGN_PACKAGED);
  const app = await _electron.launch({
    executablePath: packaged || electronPath,
    args: ['--no-sandbox', `--user-data-dir=${path.join(dir, 'profile')}`, ...(packaged ? [] : [path.join(__dirname, '..', 'electron', 'main.cjs')])],
    timeout: 60000,
  });
  const win = await app.firstWindow();
  const errors = [];
  win.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  win.on('pageerror', (e) => errors.push(e.message));
  try {
    await win.waitForFunction(() => window.__app, null, { timeout: 30000 });
  } catch (e) {
    // say what the window shows, so a failure on another machine can be read from its log
    console.log(
      'The app did not start. URL:',
      win.url(),
      '\nConsole errors:',
      errors.join(' | '),
      '\nPage text:',
      await win.evaluate(() => document.body?.innerText?.slice(0, 300)).catch(() => '?'),
    );
    await app.close().catch(() => {});
    throw e;
  }

  ok((await win.title()) === 'Design', 'the window opens the app');
  ok(
    await win.evaluate(
      () =>
        typeof window.designHost === 'object' && ['open', 'openRecent', 'recent', 'save', 'onCommand'].every((k) => typeof window.designHost[k] === 'function'),
    ),
    'the page gets the host bridge',
  );
  ok(await win.evaluate(() => typeof require === 'undefined' && typeof process === 'undefined'), 'the page has no Node');
  const menu = await app.evaluate(({ Menu }) => Menu.getApplicationMenu().items.map((i) => [i.label, i.submenu.items.map((s) => s.label || s.role)]));
  ok(
    menu.map((m) => m[0]).join() === 'File,Edit,View,Help' &&
      menu[0][1].includes('Open Recent') &&
      menu[0][1].includes('Save As...') &&
      menu[3][1].includes('Show the error log'),
    'the menu has File, Edit, View and Help, with Open Recent, Save As and the error log',
  );
  ok(await win.evaluate(() => window.__app.catalog.vendor.name.includes('KraftMaid')), 'the desktop app starts on the KraftMaid catalogs');
  // the window stays on the app: nothing opens a new window and the page cannot be sent to another site
  await win.evaluate(() => window.open('https://example.com/'));
  ok(app.windows().length === 1, 'a page cannot open a new window');
  const urlBefore = win.url();
  await win.evaluate(() => {
    location.href = 'https://example.com/';
  });
  await win.waitForTimeout(500);
  ok(win.url() === urlBefore, 'the page cannot be sent to another site');
  // a page error lands in the error log
  await win.evaluate(() =>
    setTimeout(() => {
      throw new Error('electron-test-error');
    }, 0),
  );
  await win.waitForTimeout(800);
  const userData = await app.evaluate(({ app: a }) => a.getPath('userData'));
  let logText = '';
  try {
    logText = fs.readFileSync(path.join(userData, 'logs', 'design.log'), 'utf8');
  } catch (e) {
    logText = String(e);
  }
  ok(/electron-test-error/.test(logText), 'a page error is written to the error log');
  // the cabinet checks below use the priced sample catalog
  await win.evaluate(() => localStorage.setItem('designapp.catalog', 'sample'));
  await win.reload();
  await win.waitForFunction(() => window.__app && window.__app.catalog.vendor.name.includes('Sample'));

  // a project with a room and a cabinet, then Save As through the menu command and a stubbed save dialog
  await win.evaluate(() => {
    const a = window.__app;
    a.newRoom(12, 10);
    a.place(a.view.runs[0].id, 'B-STD', { width: 24, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' } }, 0);
  });
  const cabinets = () => win.evaluate(() => window.__app.view.runs.reduce((n, r) => n + r.items.length, 0));
  const stub = (kind, p) =>
    app.evaluate(
      ({ dialog }, [k, f]) => {
        dialog[k === 'save' ? 'showSaveDialog' : 'showOpenDialog'] = async () =>
          k === 'save' ? { canceled: false, filePath: f } : { canceled: false, filePaths: [f] };
      },
      [kind, p],
    );
  const command = (cmd, arg) =>
    app.evaluate(({ BrowserWindow }, [c, a]) => BrowserWindow.getAllWindows()[0].webContents.send('host:command', c, a), [cmd, arg]);
  await stub('save', file);
  await command('saveAs');
  await win.waitForFunction(() => document.querySelector('#toast')?.textContent.length > 0, null, { timeout: 10000 }).catch(() => {});
  for (let i = 0; i < 50 && !fs.existsSync(file); i++) await new Promise((r) => setTimeout(r, 100));
  ok(fs.existsSync(file), 'Save As writes the file');
  const saved = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  ok(saved.format === 'designapp-document', 'the file is a design document');
  const recent = await win.evaluate(() => window.designHost.recent());
  ok(recent.length === 1 && recent[0].path === file && recent[0].name === 'kitchen.design.json', 'the file is in the recent list');
  const menu2 = await app.evaluate(({ Menu }) =>
    Menu.getApplicationMenu()
      .items[0].submenu.items.find((s) => s.label === 'Open Recent')
      .submenu.items.map((s) => s.label),
  );
  ok(menu2.includes('kitchen.design.json'), 'Open Recent in the menu shows it');

  // change the project, Save (no dialog: the same file), check the file followed
  await win.evaluate(() => {
    const a = window.__app;
    a.place(a.view.runs[0].id, 'B-STD', { width: 24, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' } }, 30);
  });
  const before = fs.statSync(file).mtimeMs;
  await command('save');
  for (let i = 0; i < 50 && fs.statSync(file).mtimeMs === before; i++) await new Promise((r) => setTimeout(r, 100));
  ok(fs.statSync(file).mtimeMs !== before && JSON.parse(fs.readFileSync(file, 'utf8')).placements !== undefined, 'Save writes to the same file without asking');
  ok(!fs.readdirSync(dir).some((f) => /\.tmp/.test(f)), 'no temporary file is left beside it');

  // start over, then Open it again
  await command('new');
  await win.click('text=Discard and start new');
  await win.waitForFunction(() => window.__app.view.runs.length === 0, null, { timeout: 10000 }).catch(() => {});
  ok((await cabinets()) === 0, 'File > New starts an empty project');
  await stub('open', file);
  await command('open');
  await win.waitForFunction(() => window.__app.view.runs.reduce((n, r) => n + r.items.length, 0) === 2, null, { timeout: 10000 }).catch(() => {});
  ok((await cabinets()) === 2, 'Open brings the saved project back with both cabinets');

  // Open Recent through the host bridge directly
  await command('new');
  await win.click('text=Discard and start new', { timeout: 2000 }).catch(() => {});
  await win.waitForFunction(() => window.__app.view.runs.length === 0, null, { timeout: 10000 }).catch(() => {});
  await command('openRecent', file);
  await win.waitForFunction(() => window.__app.view.runs.reduce((n, r) => n + r.items.length, 0) === 2, null, { timeout: 10000 }).catch(() => {});
  ok((await cabinets()) === 2, 'Open Recent opens it');

  // a file that is not a project is refused without crashing
  const junk = path.join(dir, 'junk.json');
  fs.writeFileSync(junk, '{"hello":1}');
  await app.evaluate(({ dialog }) => {
    dialog.showErrorBox = () => {};
  });
  ok((await win.evaluate((f) => window.designHost.openRecent(f), junk)) === null, 'a file that is not a project is refused');
  ok((await cabinets()) === 2, 'and the open project is untouched');

  const realErrors = errors.filter((t) => !/electron-test-error/.test(t)); // the error thrown on purpose above
  ok(realErrors.length === 0, 'no console errors: ' + realErrors.join(' | '));
  await app.close();
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error('ERROR', e);
  process.exit(1);
});
