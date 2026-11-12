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

  // a wall cabinet drawn over a base cabinet must not block clicks on the base cabinet underneath
  await p2.evaluate(() => { const a = window.__app, r = a.view.runs.find((x) => x.items.some((i) => i.bottom === 0));
    a.place(r.id, 'W-GLS', { width: 36, height: 30, depth: 12, options: { doorStyle: 'glass', finish: 'white' } }, r.items[0].u); });
  const hit = await p2.evaluate(() => { const b = [...document.querySelectorAll('#body-a svg .cabinet:not(.wallhung)')][0].getBoundingClientRect();
    const el = document.elementFromPoint(b.x + b.width / 2, b.y + b.height * 0.2); return el.getAttribute('class'); });
  ok(!hit.includes('wallhung'), 'clicking the middle of a base cabinet under a wall cabinet hits the base cabinet (' + hit + ')');
  await p2.evaluate(() => window.__app.undo());
  // ---- layout features: grid, plan tabs, zoom, browser tree, context menu, history timeline ----
  const dims = () => p2.locator('#body-a svg .dim').count();
  ok(await p2.locator('#body-a svg .grid').count() > 10, 'plan shows a grid');
  ok(await dims() === 4, 'All view shows the four wall dimensions');
  await p2.click('#foot-a button:has-text("Cabinets")');
  ok(await dims() === 0 && await p2.locator('#body-a svg .cabinet').count() === 1, 'Cabinets tab hides dimensions and keeps cabinets');
  await p2.click('#foot-a button:has-text("Architecture")');
  ok(await p2.locator('#body-a svg .cabinet').count() === 0 && await p2.locator('#body-a svg .opening').count() === 1, 'Architecture tab hides cabinets and keeps openings');
  await p2.click('#foot-a button:has-text("All")');
  const roomW = () => p2.evaluate(() => document.querySelector('#body-a svg .room').getBoundingClientRect().width);
  const wBefore = await roomW();
  await p2.click('[aria-label="Zoom in"]'); await p2.click('[aria-label="Zoom in"]');
  const wZoom = await roomW();
  ok(wZoom > wBefore * 1.4, `zoom in enlarges the plan (${wBefore.toFixed(0)} -> ${wZoom.toFixed(0)} px)`);
  await p2.click('[aria-label="Fit plan to view"]');
  ok(Math.abs(await roomW() - wBefore) < 1, 'Fit restores the fitted size');
  await p2.click('[aria-label="Grid"]'); ok(await p2.locator('#body-a svg .grid').count() === 0, 'Grid button hides the grid'); await p2.click('[aria-label="Grid"]');

  await p2.click('[data-ltab=browser]');
  ok((await p2.textContent('#browser')).includes('Wall 1') && (await p2.textContent('#browser')).includes('B-STD'), 'Browser tree lists walls and cabinets');
  await p2.click('#browser .node:has-text("B-STD")');
  ok(await p2.evaluate(() => window.__ui.selection?.type) === 'item', 'clicking a browser node selects the cabinet');
  await p2.click('[data-ltab=catalog]');

  await p2.click('#body-a svg .cabinet', { button: 'right' });
  ok(await p2.isVisible('#ctx') && (await p2.textContent('#ctx')).includes('Delete'), 'right-click on a cabinet opens its menu');
  await p2.keyboard.press('Escape'); ok(!(await p2.isVisible('#ctx')), 'Escape closes the context menu');
  await p2.click('#body-a svg .wall >> nth=0', { button: 'right' });
  ok((await p2.textContent('#ctx')).includes('Add door'), 'right-click on a wall offers openings');
  await p2.keyboard.press('Escape');

  // a freshly opened file starts a new history; make two edits and step through them
  await p2.evaluate(() => { const a = window.__app, r = a.view.runs.find((x) => !x.items.length && !x.openings.length);
    const cfg = { width: 18, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' } };
    a.place(r.id, 'B-STD', cfg, 0); a.place(r.id, 'B-STD', cfg, 18); });
  ok(await p2.locator('#timeline button').count() === 3, 'history timeline shows Start plus two steps');
  await p2.click('#timeline button:has-text("Start")');
  ok(await p2.evaluate(() => window.__app.view.schedule.totalQty) === 1, 'clicking Start in the timeline rolls back to the opened file');
  await p2.click('#timeline button.future >> nth=-1');
  ok(await p2.evaluate(() => window.__app.view.schedule.totalQty) === 3, 'clicking the last step rolls forward again');
  await p2.screenshot({ path: OUT + '/layout.png' });

  // simplified ribbon
  await p2.click('#ribbon-mode'); ok(await p2.evaluate(() => document.getElementById('ribbon').classList.contains('simple')), 'simplified ribbon toggles');
  await p2.click('#ribbon-mode');
  // 3D shows cabinets; screenshot final plan single view
  await p2.click('[data-tab=view]'); await p2.click('[data-cmd=layoutSingle]'); await p2.screenshot({ path: OUT + '/final-plan.png' });
  ok(errors.length === 0, 'no console errors: ' + errors.join(' | '));
  await b.close(); server.kill();
})().catch((e) => { console.error(e); process.exit(1); });
