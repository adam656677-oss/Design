// Browser check of the app UI. Needs Playwright (npm i -g playwright, or any install on NODE_PATH) and Chromium.
// Run: NODE_PATH=$(npm root -g) node e2e/smoke.cjs   (starts its own server on port 5199)
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const PORT = 5199, URL = `http://localhost:${PORT}/app/`, OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'design-e2e-'));
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const server = spawn(process.execPath, ['serve.mjs'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 700));
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const errors = [];
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await p.goto(URL); await p.waitForFunction(() => window.__app);
  const N = () => p.evaluate(() => window.__app.view.schedule.totalQty);

  await p.click('[data-tab=room]'); await p.click('[data-cmd=newRoom]');
  await p.fill('#f-Width', "14'"); await p.fill('#f-Depth', "12'"); await p.click('#dlg-ok');
  await p.waitForSelector('svg .wall');

  // drag & drop B-STD next to the bottom wall (inside the room, near its left end)
  const svg = await p.locator('#body-a svg').boundingBox();
  const target = await p.evaluate(() => { const w = [...document.querySelectorAll('#body-a svg .wall')][0].getBoundingClientRect(); return { x: w.x + 60, y: w.y - 14 }; });
  const dt = await p.evaluateHandle(() => new DataTransfer());
  await p.evaluate((d) => d.setData('text/plain', 'B-STD'), dt);
  await p.dispatchEvent('#body-a', 'dragover', { dataTransfer: dt, clientX: target.x, clientY: target.y });
  await p.dispatchEvent('#body-a', 'drop', { dataTransfer: dt, clientX: target.x, clientY: target.y });
  ok(await N() === 1, 'drag and drop places a cabinet');

  // select cabinet by clicking it; properties show; change width to 30
  await p.click('#body-a svg .cabinet');
  ok((await p.textContent('#props')).includes('B-STD'), 'clicking a cabinet shows its properties');
  await p.selectOption('#props .kv select >> nth=0', '30');
  ok(await p.evaluate(() => window.__app.view.runs.flatMap(r => r.items)[0].width) === 30, 'changing width in properties resizes the cabinet');

  // error path: move far past wall end -> toast error, state unchanged
  await p.fill('#props input[aria-label^=Position]', "40'"); await p.press('#props input[aria-label^=Position]', 'Enter');
  await p.waitForSelector('#toast.error');
  ok((await p.textContent('#toast')).length > 5, 'invalid move shows an error toast: ' + (await p.textContent('#toast')));
  ok(await N() === 1, 'invalid move leaves the cabinet in place');

  // keyboard undo/redo
  await p.keyboard.press('Control+z'); ok(await p.evaluate(() => window.__app.view.runs.flatMap(r => r.items)[0].width) === 24, 'Ctrl+Z undoes the resize');
  await p.keyboard.press('Control+y'); ok(await p.evaluate(() => window.__app.view.runs.flatMap(r => r.items)[0].width) === 30, 'Ctrl+Y redoes it');

  // delete key
  await p.click('#body-a svg .cabinet'); await p.keyboard.press('Delete'); ok(await N() === 0, 'Delete removes the selected cabinet');
  await p.keyboard.press('Control+z'); ok(await N() === 1, 'undo brings it back');

  // wall length via ribbon
  await p.click('#body-a svg .wall >> nth=1'); await p.click('[data-cmd=wallLength]');
  await p.fill('#f-Length', "15'"); await p.click('#dlg-ok');
  ok(await p.evaluate(() => window.__app.view.rooms.length) === 1, 'resizing a wall keeps one closed room');

  // door
  await p.click('#body-a svg .wall >> nth=2'); await p.click('[data-cmd=addDoor]'); await p.click('#dlg-ok');
  await p.waitForFunction(() => Object.keys(window.__app.view.project.openings).length === 1, null, { timeout: 3000 }).catch(() => {});
  ok(await p.evaluate(() => Object.keys(window.__app.view.project.openings).length) === 1, 'door added through the dialog');

  // quote dialog
  await p.click('[data-tab=present]'); await p.click('[data-cmd=quote]');
  ok((await p.textContent('#dlg-body')).includes('Total'), 'quote dialog lists a total'); await p.click('#dlg-ok');

  // downloads: save, glb, csv
  const dl = async (cmd, tab) => { await p.click(`[data-tab=${tab}]`); const [d] = await Promise.all([p.waitForEvent('download'), p.click(`[data-cmd=${cmd}]`)]); const path = OUT + '/' + d.suggestedFilename(); await d.saveAs(path); return path; };
  const saved = await dl('save', 'file'); const glb = await dl('glb', 'file'); const csv = await dl('csv', 'file');
  ok(fs.readFileSync(glb).readUInt32LE(0) === 0x46546c67, 'GLB export downloads a binary glTF (' + fs.statSync(glb).size + ' bytes) in the browser');
  ok(fs.readFileSync(csv, 'utf8').startsWith('mark,sku'), 'CSV export has the header row');

  // open the saved file in a fresh page
  const q1 = await p.evaluate(() => window.__app.view.quote.totalCents);
  await p.evaluate(() => localStorage.clear());
  const p2 = await ctx.newPage(); await p2.goto(URL); await p2.waitForFunction(() => window.__app);
  ok(await p2.evaluate(() => Object.keys(window.__app.view.project.walls).length) === 0, 'fresh page starts empty');
  await p2.setInputFiles('#file-open', saved); await p2.waitForFunction(() => window.__app.view.runs.length === 4);
  ok(await p2.evaluate(() => window.__app.view.quote.totalCents) === q1, 'Open restores walls, openings, cabinets and the same price');
  ok(await p2.evaluate(() => Object.keys(window.__app.view.project.openings).length) === 1, 'opening survived save/open');

  // autosave restore on reload
  await p2.reload(); await p2.waitForFunction(() => window.__app);
  ok(await p2.evaluate(() => window.__app.view.runs.length) === 4, 'autosave restores the project after reload');

  // simplified ribbon
  await p2.click('#ribbon-mode'); ok(await p2.evaluate(() => document.getElementById('ribbon').classList.contains('simple')), 'simplified ribbon toggles');
  await p2.click('#ribbon-mode');
  // 3D shows cabinets; screenshot final plan single view
  await p2.click('[data-tab=view]'); await p2.click('[data-cmd=layoutSingle]'); await p2.screenshot({ path: OUT + '/final-plan.png' });
  ok(errors.length === 0, 'no console errors: ' + errors.join(' | '));
  await b.close(); server.kill();
})().catch((e) => { console.error(e); process.exit(1); });
