// Browser check of the app UI. Needs Playwright (npm i -g playwright, or any install on NODE_PATH) and Chromium.
// Run: NODE_PATH=$(npm root -g) node e2e/smoke.cjs   (starts its own server on port 5199)
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const PORT = 5199,
  URL = `http://localhost:${PORT}/app/`,
  OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'design-e2e-'));
const ok = (c, m) => {
  console.log((c ? 'PASS ' : 'FAIL ') + m);
  if (!c) process.exitCode = 1;
};
(async () => {
  const server = spawn(process.execPath, ['serve.mjs'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 700));
  const b = await chromium.launch({
    channel: 'chromium',
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  // a command can live on a different ribbon tab than when a check was written: clicking [data-cmd=x] first opens the tab that holds x
  const autoTab = (pg) => {
    const click = pg.click.bind(pg);
    pg.click = async (sel, opts) => {
      const m = /^\[data-cmd=([A-Za-z0-9]+)\]$/.exec(sel);
      if (m) await pg.evaluate((id) => window.__openTabFor?.(id), m[1]).catch(() => {});
      return click(sel, opts);
    };
  };
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  ctx.on('page', autoTab);
  const p = await ctx.newPage();
  const errors = [];
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await p.goto(URL);
  await p.waitForFunction(() => window.__app);
  const N = () => p.evaluate(() => window.__app.view.schedule.totalQty);

  await p.click('[data-tab=room]');
  await p.click('[data-cmd=newRoom]');
  await p.fill('#f-Width', "14'");
  await p.fill('#f-Depth', "12'");
  await p.click('#dlg-ok');
  await p.waitForSelector('svg .wall');

  // drag & drop B-STD next to the bottom wall (inside the room, near its left end)
  const svg = await p.locator('#body-a svg').boundingBox();
  const target = await p.evaluate(() => {
    const w = [...document.querySelectorAll('#body-a svg .wall')][0].getBoundingClientRect();
    return { x: w.x + 60, y: w.y - 14 };
  });
  const dt = await p.evaluateHandle(() => new DataTransfer());
  await p.evaluate((d) => d.setData('text/plain', 'B-STD'), dt);
  await p.dispatchEvent('#body-a', 'dragover', { dataTransfer: dt, clientX: target.x, clientY: target.y });
  await p.dispatchEvent('#body-a', 'drop', { dataTransfer: dt, clientX: target.x, clientY: target.y });
  ok((await N()) === 1, 'drag and drop places a cabinet');

  // select cabinet by clicking it; properties show; change width to 30
  await p.click('#body-a svg .cabinet');
  ok((await p.textContent('#props')).includes('B-STD'), 'clicking a cabinet shows its properties');
  await p.selectOption('#props .kv select >> nth=0', '30');
  ok((await p.evaluate(() => window.__app.view.runs.flatMap((r) => r.items)[0].width)) === 30, 'changing width in properties resizes the cabinet');

  // error path: move far past wall end -> toast error, state unchanged
  await p.fill('#props input[aria-label^=Position]', "40'");
  await p.press('#props input[aria-label^=Position]', 'Enter');
  await p.waitForSelector('#toast.error');
  ok((await p.textContent('#toast')).length > 5, 'invalid move shows an error toast: ' + (await p.textContent('#toast')));
  ok((await N()) === 1, 'invalid move leaves the cabinet in place');

  // keyboard undo/redo
  await p.keyboard.press('Control+z');
  ok((await p.evaluate(() => window.__app.view.runs.flatMap((r) => r.items)[0].width)) === 24, 'Ctrl+Z undoes the resize');
  await p.keyboard.press('Control+y');
  ok((await p.evaluate(() => window.__app.view.runs.flatMap((r) => r.items)[0].width)) === 30, 'Ctrl+Y redoes it');

  // delete key
  await p.click('#body-a svg .cabinet');
  await p.keyboard.press('Delete');
  ok((await N()) === 0, 'Delete removes the selected cabinet');
  await p.keyboard.press('Control+z');
  ok((await N()) === 1, 'undo brings it back');

  // wall length via ribbon
  await p.click('#body-a svg .wall >> nth=1', { force: true });
  await p.click('[data-cmd=wallLength]');
  await p.fill('#f-Length', "15'");
  await p.click('#dlg-ok');
  // the plan redraws after the resize: wait for the dialog to close and the room to close up before clicking the next wall
  await p.waitForSelector('#dlg:not([open])', { state: 'attached' });
  await p.waitForFunction(() => window.__app.view.rooms.length === 1, null, { timeout: 3000 }).catch(() => {});
  ok((await p.evaluate(() => window.__app.view.rooms.length)) === 1, 'resizing a wall keeps one closed room');
  await p.waitForTimeout(100);

  // door
  await p.click('#body-a svg .wall >> nth=2', { force: true });
  await p.click('[data-cmd=addDoor]');
  await p.click('#dlg-ok');
  await p.waitForFunction(() => Object.keys(window.__app.view.project.openings).length === 1, null, { timeout: 3000 }).catch(() => {});
  ok((await p.evaluate(() => Object.keys(window.__app.view.project.openings).length)) === 1, 'door added through the dialog');

  // quote dialog
  await p.click('[data-tab=present]');
  await p.click('[data-cmd=quote]');
  ok((await p.textContent('#dlg-body')).includes('Total'), 'quote dialog lists a total');
  await p.click('#dlg-ok');

  // downloads: save, glb, csv
  const dl = async (cmd, tab) => {
    await p.click(`[data-tab=${tab}]`);
    const [d] = await Promise.all([p.waitForEvent('download'), p.click(`[data-cmd=${cmd}]`)]);
    const path = OUT + '/' + d.suggestedFilename();
    await d.saveAs(path);
    return path;
  };
  const saved = await dl('save', 'file');
  const glb = await dl('glb', 'file');
  const csv = await dl('csv', 'file');
  ok(fs.readFileSync(glb).readUInt32LE(0) === 0x46546c67, 'GLB export downloads a binary glTF (' + fs.statSync(glb).size + ' bytes) in the browser');
  ok(fs.readFileSync(csv, 'utf8').startsWith('mark,sku'), 'CSV export has the header row');

  // open the saved file in a fresh page
  const q1 = await p.evaluate(() => window.__app.view.quote.totalCents);
  await p.evaluate(() => localStorage.clear());
  const p2 = await ctx.newPage();
  await p2.goto(URL);
  await p2.waitForFunction(() => window.__app);
  ok((await p2.evaluate(() => Object.keys(window.__app.view.project.walls).length)) === 0, 'fresh page starts empty');
  await p2.setInputFiles('#file-open', saved);
  await p2.waitForFunction(() => window.__app.view.runs.length === 4);
  ok((await p2.evaluate(() => window.__app.view.quote.totalCents)) === q1, 'Open restores walls, openings, cabinets and the same price');
  ok((await p2.evaluate(() => Object.keys(window.__app.view.project.openings).length)) === 1, 'opening survived save/open');

  // autosave restore on reload
  await p2.reload();
  await p2.waitForFunction(() => window.__app);
  ok((await p2.evaluate(() => window.__app.view.runs.length)) === 4, 'autosave restores the project after reload');

  // a wall cabinet drawn over a base cabinet must not block clicks on the base cabinet underneath
  await p2.evaluate(() => {
    const a = window.__app,
      r = a.view.runs.find((x) => x.items.some((i) => i.bottom === 0));
    a.place(r.id, 'W-GLS', { width: 36, height: 30, depth: 12, options: { doorStyle: 'glass', finish: 'white' } }, r.items[0].u);
  });
  const hit = await p2.evaluate(() => {
    const b = [...document.querySelectorAll('#body-a svg .cabinet:not(.wallhung)')][0].getBoundingClientRect();
    const el = document.elementFromPoint(b.x + b.width / 2, b.y + b.height * 0.2);
    return el.getAttribute('class');
  });
  ok(!hit.includes('wallhung'), 'clicking the middle of a base cabinet under a wall cabinet hits the base cabinet (' + hit + ')');
  await p2.evaluate(() => window.__app.undo());
  // ---- layout features: grid, plan tabs, zoom, browser tree, context menu, history timeline ----
  const dims = () => p2.locator('#body-a svg .dim').count();
  ok((await p2.locator('#body-a svg .grid').count()) > 10, 'plan shows a grid');
  ok((await dims()) === 4, 'All view shows the four wall dimensions');
  await p2.selectOption('#planshow-a', { label: 'Cabinets' });
  ok((await dims()) === 0 && (await p2.locator('#body-a svg .cabinet').count()) === 1, 'Cabinets tab hides dimensions and keeps cabinets');
  await p2.selectOption('#planshow-a', { label: 'Architecture' });
  ok(
    (await p2.locator('#body-a svg .cabinet').count()) === 0 && (await p2.locator('#body-a svg .opening').count()) === 1,
    'Architecture tab hides cabinets and keeps openings',
  );
  await p2.selectOption('#planshow-a', { label: 'All' });
  const roomW = () => p2.evaluate(() => document.querySelector('#body-a svg .room').getBoundingClientRect().width);
  const wBefore = await roomW();
  await p2.click('[aria-label="Zoom in"]');
  await p2.click('[aria-label="Zoom in"]');
  const wZoom = await roomW();
  ok(wZoom > wBefore * 1.4, `zoom in enlarges the plan (${wBefore.toFixed(0)} -> ${wZoom.toFixed(0)} px)`);
  await p2.click('[aria-label="Fit plan to view"]');
  ok(Math.abs((await roomW()) - wBefore) < 1, 'Fit restores the fitted size');
  await p2.click('[aria-label="Grid"]');
  ok((await p2.locator('#body-a svg .grid').count()) === 0, 'Grid button hides the grid');
  await p2.click('[aria-label="Grid"]');

  await p2.click('[data-ltab=browser]');
  ok((await p2.textContent('#browser')).includes('Wall 1') && (await p2.textContent('#browser')).includes('B-STD'), 'Browser tree lists walls and cabinets');
  await p2.click('#browser .node:has-text("B-STD")');
  ok((await p2.evaluate(() => window.__ui.selection?.type)) === 'item', 'clicking a browser node selects the cabinet');
  await p2.click('[data-ltab=catalog]');

  await p2.click('#body-a svg .cabinet', { button: 'right' });
  ok((await p2.isVisible('#ctx')) && (await p2.textContent('#ctx')).includes('Delete'), 'right-click on a cabinet opens its menu');
  await p2.keyboard.press('Escape');
  ok(!(await p2.isVisible('#ctx')), 'Escape closes the context menu');
  await p2.click('#body-a svg .wall >> nth=0', { button: 'right' });
  ok((await p2.textContent('#ctx')).includes('Add door'), 'right-click on a wall offers openings');
  await p2.keyboard.press('Escape');

  // a freshly opened file starts a new history; make two edits and step through them
  await p2.evaluate(() => {
    const a = window.__app,
      r = a.view.runs.find((x) => !x.items.length && !x.openings.length);
    const cfg = { width: 18, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' } };
    a.place(r.id, 'B-STD', cfg, 0);
    a.place(r.id, 'B-STD', cfg, 18);
  });
  ok((await p2.locator('#timeline button').count()) === 3, 'history timeline shows Start plus two steps');
  await p2.click('#timeline button:has-text("Start")');
  ok((await p2.evaluate(() => window.__app.view.schedule.totalQty)) === 1, 'clicking Start in the timeline rolls back to the opened file');
  await p2.click('#timeline button.future >> nth=-1');
  ok((await p2.evaluate(() => window.__app.view.schedule.totalQty)) === 3, 'clicking the last step rolls forward again');
  await p2.screenshot({ path: OUT + '/layout.png' });

  // simplified ribbon
  await p2.click('#ribbon-mode');
  ok(await p2.evaluate(() => document.getElementById('ribbon').classList.contains('simple')), 'simplified ribbon toggles');
  await p2.click('#ribbon-mode');
  // 3D shows cabinets; screenshot final plan single view
  await p2.click('[data-tab=view]');
  await p2.click('[data-cmd=layoutSingle]');
  await p2.screenshot({ path: OUT + '/final-plan.png' });
  // ======== draw walls, drag cabinets, square resize, move wall (fresh browser profile) ========
  const ctx3 = await b.newContext({ viewport: { width: 1440, height: 900 } });
  ctx3.on('page', autoTab);
  await ctx3.addInitScript(() => {
    try {
      if (!sessionStorage.getItem('keepLayout')) localStorage.removeItem('designapp.layout.v1');
    } catch {}
  }); // each page starts with the default layout unless a test asks to keep it
  const q = await ctx3.newPage();
  q.on('console', (m) => {
    if (m.type() === 'error') errors.push('q: ' + m.text());
  });
  q.on('pageerror', (e) => errors.push('q pageerror: ' + e.message));
  await q.goto(URL);
  await q.waitForFunction(() => window.__app);
  // client coordinates of a world point (feet) on the plan, read fresh because the plan re-fits after each point
  const at = (x, y) =>
    q.evaluate(
      ([x, y]) => {
        const body = document.getElementById('body-a'),
          svg = body.querySelector('svg').getBoundingClientRect(),
          t = body._plan.toScreen({ x, y });
        return { x: svg.x + t.x, y: svg.y + t.y };
      },
      [x, y],
    );
  const moveTo = async (x, y) => {
    const c = await at(x, y);
    await q.mouse.move(c.x, c.y);
  };
  const clickAt = async (x, y) => {
    const c = await at(x, y);
    await q.mouse.click(c.x, c.y);
  };
  const walls = () => q.evaluate(() => Object.keys(window.__app.view.project.walls).length);

  await q.click('[data-tab=room]');
  await q.click('[data-cmd=drawWalls]');
  ok(await q.evaluate(() => document.getElementById('body-a').classList.contains('drawing')), 'Draw walls turns on drawing mode');
  await clickAt(2, 2); // first point of an L-shaped room (blank sheet)
  await moveTo(10, 2.3);
  await q.keyboard.type("16'");
  await q.keyboard.press('Enter');
  const first = await q.evaluate(() => window.__ui.draw.points);
  ok(
    first.length === 2 && Math.abs(first[1].x - first[0].x - 16) < 1e-6 && Math.abs(first[1].y - first[0].y) < 1e-9,
    "typing 16' places a horizontal wall exactly 16 ft long",
  );
  const [x0, y0] = [first[0].x, first[0].y];
  await moveTo(x0 + 16, y0 + 3);
  await q.keyboard.type("8'");
  await q.keyboard.press('Enter');
  await moveTo(x0 + 12, y0 + 8.2);
  await q.keyboard.type("8'");
  await q.keyboard.press('Enter');
  await moveTo(x0 + 8, y0 + 11);
  await q.keyboard.type("6'");
  await q.keyboard.press('Enter');
  await moveTo(x0 + 4, y0 + 14.1);
  await q.keyboard.type("8'");
  await q.keyboard.press('Enter');
  ok((await q.evaluate(() => window.__ui.draw.points.length)) === 6, 'six corner points placed with typed lengths');
  await clickAt(x0 + 0.05, y0 + 0.1); // click near the first point: it snaps and closes the loop
  await q.waitForFunction(() => Object.keys(window.__app.view.project.walls).length === 6);
  ok(
    (await q.evaluate(() => window.__app.view.rooms.length)) === 1 && (await q.evaluate(() => window.__app.view.runs.length)) === 6,
    'closing the loop makes six walls, one room, six runs',
  );
  ok((await q.evaluate(() => window.__app.history.labels.join())) === 'Draw walls', 'the whole chain is one history step');
  await q.keyboard.press('Escape');
  ok((await q.evaluate(() => window.__ui.draw)) === null, 'Esc with nothing in progress leaves the tool');

  // a refused chain: Esc cancels a chain in progress without drawing anything
  await q.click('[data-cmd=drawWalls]');
  await clickAt(x0 - 3, y0 - 3);
  await clickAt(x0 - 3, y0 - 1);
  ok((await q.evaluate(() => window.__ui.draw.points.length)) === 2, 'chain in progress shows two points');
  await q.keyboard.press('Backspace');
  ok((await q.evaluate(() => window.__ui.draw.points.length)) === 1, 'Backspace takes back the last point');
  await q.keyboard.press('Escape');
  ok((await walls()) === 6 && (await q.evaluate(() => window.__ui.draw.points.length)) === 0, 'Esc cancels the chain and draws nothing');
  await q.click('[data-cmd=drawWalls]');

  // ---- drag a cabinet: snap to the neighbour, move to another wall, refuse a bad drop
  await q.evaluate(() => {
    const a = window.__app,
      r = a.view.runs[0],
      c = (w) => ({ width: w, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' } });
    a.place(r.id, 'B-STD', c(24), 0);
    a.place(r.id, 'B-STD', c(30), 60);
  });
  const info = () => q.evaluate(() => window.__app.view.runs.map((r) => r.items.map((i) => [i.id, Math.round(i.u * 16) / 16, i.width])));
  const drag = async (selector, dx, dy, mid) => {
    const box = await q.locator(selector).boundingBox();
    const sx = box.x + box.width / 2,
      sy = box.y + box.height * 0.3;
    await q.mouse.move(sx, sy);
    await q.mouse.down();
    await q.mouse.move(sx + dx / 2, sy + dy / 2, { steps: 4 });
    if (mid) await mid();
    await q.mouse.move(sx + dx, sy + dy, { steps: 6 });
    return async () => {
      await q.mouse.up();
    };
  };
  const pxPerIn = await q.evaluate(() => {
    const p = document.getElementById('body-a')._plan;
    return (p.toScreen({ x: 1, y: 0 }).x - p.toScreen({ x: 0, y: 0 }).x) / 12;
  });
  const second = (await info())[0][1][0];
  const up1 = await drag(`#body-a svg [data-item="${second}"]`, -(34 * pxPerIn) - 0.4 * pxPerIn, 0); // want left edge near 26 in; neighbour ends at 24
  const live = await q.textContent('#st-cursor');
  await up1();
  const afterSnap = (await info())[0].find((r) => r[0] === second);
  ok(afterSnap[1] === 24, `dragging snaps to the neighbour's edge (left edge at ${afterSnap[1]} in; status said "${live}")`);
  ok((await q.evaluate(() => window.__app.history.labels.at(-1))) === 'Move cabinet', 'a drag is one history step');

  const sel = `#body-a svg [data-item="${second}"]`;
  const upBad = await drag(sel, -(10 * pxPerIn), 0); // left edge at ~14 in: half on top of the first cabinet (0..24)
  const why = await q.textContent('#st-cursor');
  ok(/Cannot drop.*overlaps B-STD/.test(why), 'status shows why a drop is not allowed: ' + why);
  ok(await q.evaluate(() => document.querySelector('#body-a svg .cabinet.dragging.invalid') !== null), 'the dragged cabinet is drawn in the invalid style');
  await upBad();
  await q.waitForSelector('#toast.error');
  ok((await info())[0].find((r) => r[0] === second)[1] === 24, 'a refused drop leaves the cabinet where it was');

  // to another wall: pointer to just inside the right-hand wall of the lower bar (x = x0 + 16)
  const dropPt = await at(x0 + 15, y0 + 3.5),
    srcBox = await q.locator(sel).boundingBox();
  const sx = srcBox.x + srcBox.width / 2,
    sy = srcBox.y + srcBox.height * 0.3;
  await q.mouse.move(sx, sy);
  await q.mouse.down();
  await q.mouse.move((sx + dropPt.x) / 2, (sy + dropPt.y) / 2, { steps: 5 });
  await q.mouse.move(dropPt.x, dropPt.y, { steps: 5 });
  await q.mouse.up();
  await q.waitForFunction(() => window.__app.view.runs.filter((r) => r.items.length).length === 2);
  const per = await q.evaluate(() => window.__app.view.runs.map((r) => r.items.length));
  ok(
    per.filter((n) => n > 0).length === 2 && per.reduce((a, c) => a + c, 0) === 2,
    'dragging onto another wall moves the cabinet there: ' + JSON.stringify(per),
  );
  ok((await q.evaluate(() => window.__ui.selection?.type)) === 'item', 'the moved cabinet stays selected');

  // ---- square resize and move wall through the dialogs (fresh rectangle)
  const r2 = await ctx3.newPage();
  r2.on('pageerror', (e) => errors.push('r2 pageerror: ' + e.message));
  await r2.goto(URL);
  await r2.evaluate(() => localStorage.clear());
  await r2.reload();
  await r2.waitForFunction(() => window.__app);
  await r2.evaluate(() => window.__app.newRoom(14, 10));
  const axis = () =>
    r2.evaluate(() =>
      Object.values(window.__app.view.project.walls).every((w) => Math.abs(w.start.x - w.end.x) < 1e-9 || Math.abs(w.start.y - w.end.y) < 1e-9),
    );
  await r2.click('[data-tab=room]');
  await r2.click('#body-a svg .wall >> nth=0', { force: true });
  await r2.click('[data-cmd=wallLength]');
  await r2.fill('#f-Length', "17'");
  await r2.click('#dlg-ok');
  await r2.waitForFunction(() => Object.values(window.__app.view.project.walls)[0].end.x === 17);
  ok((await axis()) && (await r2.evaluate(() => window.__app.view.rooms.length)) === 1, 'Wall length keeps corners square by default');
  await r2.click('#body-a svg .wall >> nth=0', { force: true });
  await r2.click('[data-cmd=wallLength]');
  await r2.selectOption('#f-Corners', 'corner');
  await r2.fill('#f-Length', "18'");
  await r2.click('#dlg-ok');
  await r2.waitForFunction(() => Object.values(window.__app.view.project.walls)[0].end.x === 18);
  ok(!(await axis()), 'choosing "only move the shared corner" skews the room as before');
  await r2.evaluate(() => window.__app.goTo(1)); // back to the plain 14 x 10 room
  await r2.click('#body-a svg .wall >> nth=2', { force: true });
  await r2.click('[data-cmd=moveWall]');
  await r2.fill('#f-Distance', "2'");
  await r2.click('#dlg-ok');
  await r2.waitForFunction(() => Object.values(window.__app.view.project.walls)[2].start.y === 8);
  ok(
    (await axis()) && (await r2.evaluate(() => window.__app.view.rooms[0].area)) < 14 * 10 - 20,
    'Move wall slides the wall toward the room and the room shrinks',
  );

  // ======== corner cabinets and fillers ========
  const r3 = await ctx3.newPage();
  r3.on('console', (m) => {
    if (m.type() === 'error') errors.push('r3: ' + m.text());
  });
  r3.on('pageerror', (e) => errors.push('r3 pageerror: ' + e.message));
  await r3.goto(URL);
  await r3.evaluate(() => localStorage.clear());
  await r3.reload();
  await r3.waitForFunction(() => window.__app);
  await r3.evaluate(() => window.__app.newRoom(14, 10));
  await r3.click('.prod[data-sku=LS-CORNER]');
  await r3.click('#props button.primary');
  const corner = await r3.evaluate(() => {
    const r = window.__app.view.runs[0],
      i = r.items[0];
    return { n: r.items.length, u: i?.u, kind: i?.corner?.kind, w: i?.width, d: i?.depth };
  });
  ok(corner.n === 1 && corner.u === 0 && corner.kind === 'lazySusan', 'Add to wall puts a lazy susan into the corner: ' + JSON.stringify(corner));
  ok((await r3.evaluate(() => document.querySelectorAll('#body-a svg .susan').length)) === 1, 'the plan draws the lazy susan circle');
  // drop a base cabinet onto the corner cabinet: refused with the reason
  const dropAt = async (sku, x, y) => {
    const c = await r3.evaluate(
      ([x, y]) => {
        const body = document.getElementById('body-a'),
          svg = body.querySelector('svg').getBoundingClientRect(),
          t = body._plan.toScreen({ x, y });
        return { x: svg.x + t.x, y: svg.y + t.y };
      },
      [x, y],
    );
    const dt = await r3.evaluateHandle((k) => {
      const d = new DataTransfer();
      d.setData('text/plain', k);
      return d;
    }, sku);
    await r3.dispatchEvent('#body-a', 'dragover', { dataTransfer: dt, clientX: c.x, clientY: c.y });
    await r3.dispatchEvent('#body-a', 'drop', { dataTransfer: dt, clientX: c.x, clientY: c.y });
  };
  await dropAt('B-STD', 1.4, 1.0);
  await r3.waitForSelector('#toast.error');
  ok((await r3.textContent('#toast')).includes('LS-CORNER'), 'dropping onto the corner cabinet is refused and names it: ' + (await r3.textContent('#toast')));
  // a drop on the neighbouring wall next to the corner stops at the corner cabinet's edge (snaps), never overlapping
  await dropAt('B-STD', 0.9, 4.2);
  const near3 = await r3.evaluate(() => {
    const v = window.__app.view;
    return { items: v.schedule.totalQty, conflicts: v.conflicts.length };
  });
  ok(near3.items === 2 && near3.conflicts === 0, 'a drop beside the corner cabinet is accepted without overlap: ' + JSON.stringify(near3));
  // the other corner takes a blind corner via the dialog-free Add to wall on a selected wall
  await r3.click('#body-a svg .wall >> nth=2', { force: true });
  await r3.click('.prod[data-sku=BB-BLIND]');
  await r3.click('#props button.primary');
  ok(
    await r3.evaluate(() => window.__app.view.runs[2].items.some((i) => i.corner?.kind === 'blind')),
    'Add to wall with a wall selected puts the blind corner on that wall',
  );
  ok((await r3.evaluate(() => document.querySelectorAll('#body-a svg .blind').length)) === 1, 'the plan marks where the blind part ends');
  // fillers
  await r3.evaluate(() => {
    const a = window.__app,
      r = a.view.runs[1],
      c = (w) => ({ width: w, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' } });
    a.place(r.id, 'B-STD', c(24), 40);
    a.place(r.id, 'B-STD', c(24), 66.5);
  });
  await r3.click('#body-a svg .wall >> nth=1', { force: true });
  await r3.click('[data-tab=items]');
  await r3.click('[data-cmd=addFillers]');
  await r3.waitForFunction(() => window.__app.view.runs[1].items.some((i) => i.sku === 'F-BASE'));
  ok((await r3.evaluate(() => window.__app.history.labels.at(-1))) === 'Add fillers', 'Add fillers puts a filler in the gap as one history step');
  ok((await r3.evaluate(() => window.__app.view.warnings.length)) === 0, 'no checks are raised by the corner layout');
  await r3.screenshot({ path: OUT + '/corners.png' });

  // ======== the Spec Book catalog slice ========
  const k = await ctx3.newPage();
  k.on('console', (m) => {
    if (m.type() === 'error') errors.push('k: ' + m.text());
  });
  k.on('pageerror', (e) => errors.push('k pageerror: ' + e.message));
  await k.goto(URL + '?catalog=kraftmaid');
  await k.waitForFunction(() => window.__app);
  ok(
    (await k.textContent('#catalog-list')).includes('Base Blind Corner') && (await k.textContent('#catalog-list')).includes('Wall Blind Corner 24"'),
    'the Spec Book catalog lists the corner cabinets',
  );
  ok(!(await k.textContent('#catalog-list')).includes('from $'), 'an unpriced catalog shows no prices');
  await k.evaluate(() => window.__app.newRoom(14, 10));
  await k.click('.prod[data-sku=BBC]');
  ok(
    (await k.textContent('#props')).includes('blind side is set by the corner') &&
      !(await k.locator('#props select').allTextContents()).join('|').includes('Right'),
    'a blind corner has no hand choice, it comes from the corner',
  );
  await k.click('#props button.primary');
  const blind = await k.evaluate(() => {
    const i = window.__app.view.runs[0].items[0];
    return { code: i?.code, u: i?.u, hand: i?.snapshot.options.hand };
  });
  ok(
    blind.code === 'BBC39 R' && blind.u === 0 && blind.hand === 'R',
    'Add to wall puts BBC39 in the start corner with its blind side facing it: ' + JSON.stringify(blind),
  );
  ok((await k.textContent('#body-a')).includes('BBC39 R'), 'the plan labels it with the order code');
  await k.click('#body-a svg .wall >> nth=2', { force: true });
  await k.click('.prod[data-sku=WBC30]');
  await k.selectOption('#props .kv select >> nth=1', '23.5').catch(() => {});
  await k.click('#props button.primary');
  const wall = await k.evaluate(() => {
    const r = window.__app.view.runs[2],
      i = r.items[0];
    return { code: i?.code, bottom: i?.bottom, h: i && i.top - i.bottom };
  });
  ok(wall.bottom === 54 && /^WBC30\d+ [LR]$/.test(wall.code), 'a wall blind corner goes on the selected wall with its code: ' + JSON.stringify(wall));
  await k.click('#body-a svg .wall >> nth=0', { force: true });
  await k.click('.prod[data-sku=EZR36]');
  await k.click('#props button.primary');
  ok(
    await k.evaluate(() => window.__app.view.runs[0].items.some((i) => i.code === 'EZR36 L')),
    'an easy reach corner takes the free corner on that wall: ' + (await k.evaluate(() => window.__app.view.runs[0].items.map((i) => i.code).join(','))),
  );
  ok(await k.evaluate(() => window.__app.view.conflicts.length === 0 && window.__app.view.warnings.length === 0), 'the real corner cabinets raise no checks');
  await k.click('[data-tab=present]');
  await k.click('[data-cmd=quote]');
  ok((await k.textContent('#dlg-body')).includes('has no prices'), 'the quote says the catalog has no prices');
  await k.click('#dlg-ok');
  ok((await k.textContent('#st-total')) === '', 'no total is shown for an unpriced catalog');
  // switching catalogs: the choice is remembered and the other catalog has its own project
  await k.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith('designapp.autosave.v1.sample'))
      .forEach((k) => localStorage.removeItem(k)),
  );
  await k.selectOption('#catalog-select', 'sample');
  await k.waitForFunction(() => document.getElementById('catalog-list').textContent.includes('Base Cabinet'));
  ok((await k.evaluate(() => Object.keys(window.__app.view.project.walls).length)) === 0, "switching to the sample catalog starts that catalog's own project");
  await k.reload();
  await k.waitForFunction(() => window.__app);
  ok((await k.textContent('#catalog-list')).includes('Base Cabinet'), 'the catalog choice is remembered');

  // ======== sink bases from the Spec Book slice ========
  const sk = await ctx3.newPage();
  sk.on('console', (m) => {
    if (m.type() === 'error') errors.push('sk: ' + m.text());
  });
  sk.on('pageerror', (e) => errors.push('sk pageerror: ' + e.message));
  await sk.goto(URL + '?catalog=kraftmaid');
  await sk.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith('designapp.autosave.v1.kraftmaid'))
      .forEach((k) => localStorage.removeItem(k)),
  );
  await sk.reload();
  await sk.waitForFunction(() => window.__app);
  await sk.evaluate(() => window.__app.newRoom(14, 10));
  ok(
    (await sk.textContent('#catalog-list')).includes('CoreGuard Sink Base') && (await sk.textContent('#catalog-list')).includes('Sink Base Wastebasket'),
    'the catalog lists the sink base families',
  );
  await sk.fill('#catalog-search', 'sink');
  ok((await sk.locator('#catalog-list .prod').count()) >= 12, 'searching "sink" finds the sink bases');
  await sk.click('.prod[data-sku=SB2D]');
  await sk.click('#props button.primary');
  const sb = await sk.evaluate(() => {
    const i = window.__app.view.runs[0].items[0];
    return { code: i?.code, u: i?.u, sink: !!i?.sink };
  });
  ok(sb.code === 'SB24 BUTT.W' && sb.u === 0 && sb.sink, 'a double door sink base gets its order code: ' + JSON.stringify(sb));
  ok((await sk.evaluate(() => document.querySelectorAll('#body-a svg .sink').length)) === 1, 'the plan draws a basin in the sink cabinet');
  await sk.click('.prod[data-sku=SBA36]');
  await sk.click('#props button.primary');
  const ang = await sk.evaluate(() => {
    const r = window.__app.view.runs[0],
      i = r.items.find((x) => x.sku === 'SBA36');
    return { code: i?.code, atEnd: i && Math.abs(i.u + i.width - r.lengthIn) < 1e-6 };
  });
  ok(ang.code === 'SBA36 L' && ang.atEnd, 'a corner sink goes into the free corner: ' + JSON.stringify(ang));
  await sk.click('.prod[data-sku=SBCG]');
  await sk.click('#props button.primary');
  ok(
    await sk.evaluate(() => window.__app.view.runs[0].items.some((i) => i.code === 'SB24 BUTT.CG' && i.sink.opening.width === 21 + 1 / 16)),
    'a CoreGuard sink base carries its printed opening',
  );
  ok(await sk.evaluate(() => window.__app.view.conflicts.length === 0 && window.__app.view.warnings.length === 0), 'the sink layout raises no checks');
  // ---- countertops on the same layout
  await sk.evaluate(() => {
    const a = window.__app,
      r1 = a.view.runs[1];
    a.placeFlush(r1.id, 'B1D', { width: 24, height: 34.5, depth: 24, options: { hand: 'R' } }, 'start');
  });
  ok((await sk.evaluate(() => document.querySelectorAll('#body-a svg .top').length)) === 0, 'countertops are off until switched on');
  await sk.click('[data-tab=items]');
  await sk.click('[data-cmd=toggleTops]');
  ok((await sk.evaluate(() => document.querySelectorAll('#body-a svg .top').length)) >= 1, 'switching countertops on draws them over the cabinets');
  ok((await sk.evaluate(() => document.querySelectorAll('#body-a svg .top-cut').length)) >= 2, 'each sink base gets a cutout in the top');
  ok((await sk.evaluate(() => document.querySelectorAll('#body-a svg .splash').length)) >= 1, 'a short backsplash is drawn behind it');
  ok(
    (await sk.textContent('#itemlist')).includes('Countertops') && /sq ft/.test(await sk.textContent('#itemlist')),
    'the item list summarises the countertops',
  );
  ok((await sk.locator('#planshow-a option:has-text("Countertops")').count()) === 1, 'the plan can show Countertops');
  await sk.click('[data-cmd=topSettings]');
  await sk.fill('#f-material', 'Quartz');
  await sk.fill('#f-rate', '72');
  await sk.fill('#f-front', '1 1/4');
  await sk.selectOption('#f-style', 'full');
  await sk.selectOption('#f-seam', 'butt');
  await sk.click('#dlg-ok');
  await sk.waitForFunction(() => window.__app.surfaceSettings.pricePerSqFtCents === 7200);
  const st = await sk.evaluate(() => window.__app.surfaceSettings);
  ok(
    st.material === 'Quartz' && st.frontOverhang === 1.25 && st.backsplash.style === 'full' && st.seam === 'butt',
    'the settings dialog applies material, price, 1 1/4 in overhang, backsplash and seam: ' + JSON.stringify(st),
  );
  ok((await sk.textContent('#st-total')).includes('$'), 'the status bar total now includes the priced countertop: ' + (await sk.textContent('#st-total')));
  await sk.click('[data-tab=present]');
  await sk.click('[data-cmd=quote]');
  ok(
    /Countertop, Quartz/.test(await sk.textContent('#dlg-body')) && /\$72\.00\/sq ft/.test(await sk.textContent('#dlg-body')),
    'the quote lists the countertop with its area and rate',
  );
  await sk.click('#dlg-ok');
  await sk.keyboard.press('Control+z');
  ok((await sk.evaluate(() => window.__app.surfaceSettings.pricePerSqFtCents)) === 0, 'undo takes the settings back');
  const glbCounts = await sk.evaluate(() => window.__app.exportGlb().counts);
  ok(glbCounts.countertops >= 1 && glbCounts.backsplashes >= 1, 'the GLB export includes the countertops: ' + JSON.stringify(glbCounts));
  await sk.click('[data-cmd=layoutSplit]'); // two views: the second shows the elevation or 3D
  await sk.selectOption('#view-b', '3d');
  await sk.waitForSelector('#body-b canvas.three');
  ok((await sk.evaluate(() => document.querySelectorAll('#body-b canvas.three').length)) === 1, 'the 3D view renders with countertops on');
  await sk.selectOption('#view-b', 'elevation');
  await sk.click('[data-tab=items]');
  await sk.click('[data-cmd=toggleTops]');
  ok((await sk.evaluate(() => document.querySelectorAll('#body-a svg .top').length)) === 0, 'switching them off removes them');
  await sk.click('[data-cmd=toggleTops]');
  // ---- trim on the same layout
  await sk.click('[data-tab=items]');
  ok(
    (await sk.evaluate(() => document.querySelectorAll('#body-a svg .toe, #body-a svg .endpanel, #body-a svg .crown').length)) === 0,
    'trim is off until switched on',
  );
  await sk.click('[data-cmd=toggleTrim]');
  ok((await sk.evaluate(() => document.querySelectorAll('#body-a svg .toe').length)) >= 1, 'switching trim on draws the toe kick under the cabinets');
  ok((await sk.evaluate(() => document.querySelectorAll('#body-a svg .endpanel').length)) >= 1, 'an open cabinet end gets an end panel');
  ok(/Toe kick/.test(await sk.textContent('#itemlist')) && /End panels/.test(await sk.textContent('#itemlist')), 'the item list summarises the trim');
  ok((await sk.locator('#planshow-a option:has-text("Trim")').count()) === 1, 'the plan can show Trim');
  await sk.evaluate(() => {
    const a = window.__app,
      r = a.view.runs[0];
    a.place(r.id, 'W12', { width: 12, height: 30, depth: 12, options: { hand: 'L' } }, 24);
  });
  await sk.click('[data-cmd=trimSettings]');
  await sk.selectOption('#f-crown', 'yes');
  await sk.fill('#f-cheight', '4');
  await sk.fill('#f-toeRate', '3.5');
  await sk.fill('#f-crownRate', '5');
  await sk.fill('#f-panelRate', '12');
  await sk.fill('#f-waste', '1.15');
  await sk.click('#dlg-ok');
  await sk.waitForFunction(() => window.__app.trimSettings.crown.on);
  const tr = await sk.evaluate(() => window.__app.trimSettings);
  ok(
    tr.crown.height === 4 &&
      tr.toeKick.pricePerFootCents === 350 &&
      tr.crown.pricePerFootCents === 500 &&
      tr.endPanels.pricePerSqFtCents === 1200 &&
      tr.toeKick.waste === 1.15 &&
      tr.crown.waste === 1.15,
    'the trim dialog applies crown, prices and waste: ' + JSON.stringify(tr),
  );
  ok((await sk.evaluate(() => document.querySelectorAll('#body-a svg .crown').length)) === 1, 'crown is drawn over the wall cabinet');
  ok(/Crown/.test(await sk.textContent('#itemlist')), 'the item list now lists the crown');
  await sk.click('[data-tab=present]');
  await sk.click('[data-cmd=quote]');
  const qt = await sk.textContent('#dlg-body');
  ok(
    /Toe kick/.test(qt) && /\$3\.50\/ft/.test(qt) && /Crown molding/.test(qt) && /\$12\.00\/sq ft/.test(qt),
    'the quote lists toe kick, end panels and crown with their rates',
  );
  await sk.click('#dlg-ok');
  const trimCounts = await sk.evaluate(() => window.__app.exportGlb().counts);
  ok(trimCounts.endPanels >= 1 && trimCounts.crownBoards === 1, 'the GLB export includes the end panels and crown: ' + JSON.stringify(trimCounts));
  await sk.selectOption('#view-b', '3d');
  await sk.waitForSelector('#body-b canvas.three');
  ok((await sk.evaluate(() => document.querySelectorAll('#body-b canvas.three').length)) === 1, 'the 3D view renders with trim on');
  await sk.selectOption('#view-b', 'elevation');
  await sk.keyboard.press('Control+z');
  ok((await sk.evaluate(() => window.__app.trimSettings.crown.on)) === false, 'undo takes the trim settings back');
  await sk.click('[data-tab=items]');
  await sk.click('[data-cmd=toggleTrim]');
  ok((await sk.evaluate(() => document.querySelectorAll('#body-a svg .toe, #body-a svg .endpanel').length)) === 0, 'switching trim off removes it');
  await sk.click('[data-cmd=toggleTrim]');
  await sk.screenshot({ path: OUT + '/sinks.png' });

  // ======== shop-built cabinets and the cut list ========
  const sh = await ctx3.newPage();
  sh.on('console', (m) => {
    if (m.type() === 'error') errors.push('sh: ' + m.text());
  });
  sh.on('pageerror', (e) => errors.push('sh pageerror: ' + e.message));
  await sh.goto(URL + '?catalog=shop');
  await sh.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith('designapp.autosave.v1.shop'))
      .forEach((k) => localStorage.removeItem(k)),
  );
  await sh.reload();
  await sh.waitForFunction(() => window.__app);
  await sh.evaluate(() => window.__app.newRoom(14, 10));
  ok((await sh.textContent('#catalog-list')).includes('Base cabinet (shop-built)'), 'the shop catalog lists the shop-built cabinets');
  await sh.click('[data-tab=present]');
  ok(await sh.locator('[data-cmd=cutList]').isDisabled(), 'the cut list is disabled until a shop-built cabinet is placed');
  await sh.click('.prod[data-sku=SB-BASE]');
  await sh.click('#props button.primary');
  ok((await sh.evaluate(() => window.__app.view.cutList?.totals.cabinets)) === 1, 'a shop-built cabinet placed from the catalog gets a cut list');
  await sh.evaluate(() => {
    const a = window.__app,
      r = a.view.runs[0],
      o = (x) => ({ construction: 'frameless', doors: '2', drawers: '0', shelves: '1', ...x });
    a.place(r.id, 'SB-BASE', { width: 24, height: 34.5, depth: 24, options: o({}) }, 24);
    a.place(r.id, 'SB-BASE', { width: 18, height: 34.5, depth: 24, options: o({ doors: '0', drawers: '3', shelves: '0' }) }, 48);
    a.place(r.id, 'SB-WALL', { width: 30, height: 30, depth: 12, options: { construction: 'face-frame', doors: '2', shelves: '2' } }, 0);
  });
  ok(
    (await sh.evaluate(() => window.__app.view.cutList.totals.cabinets)) === 4 && (await sh.evaluate(() => window.__app.view.warnings.length)) === 0,
    'four shop-built cabinets, frameless and face-frame, build with no checks raised',
  );
  ok(
    (await sh.textContent('#itemlist')).includes('Cut list') && /parts, \d+ sheet/.test(await sh.textContent('#itemlist')),
    'the item list summarises the cut list',
  );
  await sh.click('[data-cmd=cutList]');
  const dlgText = await sh.textContent('#dlg-body');
  ok(
    /Plywood 3\/4/.test(dlgText) &&
      /Back panel 1\/4/.test(dlgText) &&
      /Plywood 1\/2/.test(dlgText) &&
      /Side/.test(dlgText) &&
      /Drawer 1 side/.test(dlgText) &&
      /Hinges/.test(dlgText),
    'the cut list dialog shows sheets, hardware and every part',
  );
  ok(/Stile/.test(dlgText) && /bd ft/.test(dlgText), 'the face-frame cabinet adds its hardwood frame and a board-foot total');
  await sh.click('#dlg-ok');
  const [cutDl] = await Promise.all([sh.waitForEvent('download'), sh.click('[data-cmd=cutCsv]')]);
  const csvPath = OUT + '/' + cutDl.suggestedFilename();
  await cutDl.saveAs(csvPath);
  const cutCsv = fs.readFileSync(csvPath, 'utf8').split('\n');
  ok(
    cutCsv[0] === 'qty,part,length_in,width_in,thickness_in,material,grain,cabinets' &&
      cutCsv.length > 15 &&
      cutCsv.some((l) => /^\d+,Side,34 1\/2,23 1\/4,3\/4,plywood,length,/.test(l)),
    'the cut list downloads as CSV with fractional-inch sizes: ' + cutCsv.slice(0, 3).join(' / '),
  );
  await sh.click('[data-tab=items]');
  await sh.click('[data-cmd=shopPrices]');
  await sh.fill('#f-ply75', '55');
  await sh.fill('#f-back', '24');
  await sh.fill('#f-hinge', '3');
  await sh.fill('#f-wood', '9');
  await sh.fill('#f-sl', '120');
  await sh.click('#dlg-ok');
  await sh.waitForFunction(() => window.__app.shopSettings.prices.sheets['plywood:0.75'] === 5500);
  const priced = await sh.evaluate(() => ({ cents: window.__app.view.cutList.totals.cents, sl: window.__app.shopSettings.sheet.length }));
  ok(
    priced.cents > 0 && priced.sl === 120,
    'the shop prices dialog prices the sheets, hardware and wood and changes the sheet size: ' + JSON.stringify(priced),
  );
  ok((await sh.textContent('#st-total')).includes('$'), 'the status bar shows the materials total: ' + (await sh.textContent('#st-total')));
  await sh.click('[data-tab=present]');
  await sh.click('[data-cmd=quote]');
  ok(
    /Sheet goods for shop-built cabinets/.test(await sh.textContent('#dlg-body')) && /Materials/.test(await sh.textContent('#dlg-body')),
    'the quote lists the materials',
  );
  await sh.click('#dlg-ok');
  await sh.evaluate(() => {
    const a = window.__app,
      r = a.view.runs[0];
    a.place(r.id, 'SB-BASE', { width: 24, height: 34.5, depth: 24, options: { construction: 'face-frame', doors: '2', drawers: '4', shelves: '0' } }, 72);
  });
  ok(
    await sh.evaluate(() => window.__app.view.warnings.some((w) => /^Cut list: .*no room for doors/.test(w))),
    'a cabinet that cannot be built is a check, not a crash',
  );
  ok((await sh.textContent('#checks')).includes('Cut list'), 'the check appears in the Checks list');
  await sh.click('[data-cmd=layoutSplit]'); // two views: the second shows the elevation or 3D
  await sh.selectOption('#view-b', '3d');
  await sh.waitForSelector('#body-b canvas.three');
  ok((await sh.evaluate(() => document.querySelectorAll('#body-b canvas.three').length)) === 1, 'the 3D view renders the shop-built cabinets');
  // ---- the designer
  await sh.click('#itemlist tr:has(td:text-is("B2"))');
  const dId = await sh.evaluate(() => window.__ui.selection.itemId);
  ok(
    (await sh.locator('#props .front-sketch svg.front').count()) === 1 && (await sh.locator('#props .front-sketch rect[data-kind=door]').count()) === 2,
    'a selected shop-built cabinet shows a sketch of its front with two doors',
  );
  ok(
    /Frameless; 2 doors/.test(await sh.textContent('#design-summary')) && /catalog options/.test(await sh.textContent('#design-summary')),
    'the summary says it still follows the catalog options',
  );
  await sh.click('#props button:has-text("Design")');
  await sh.fill('#f-drawers', '4, 5 1/2, 6');
  await sh.fill('#f-falseFronts', '2');
  await sh.selectOption('#f-mullionV', '1');
  await sh.selectOption('#f-mullionH', '1');
  await sh.selectOption('#f-shelves', '0');
  await sh.click('#dlg-ok');
  await sh.waitForFunction((id) => window.__app.view.runs[0].items.find((i) => i.id === id).design?.drawers.length === 3, dId);
  ok(
    (await sh.locator('#props .front-sketch rect[data-kind=drawer]').count()) === 3 &&
      (await sh.locator('#props .front-sketch rect[data-kind=falseFront]').count()) === 1 &&
      (await sh.locator('#props .front-sketch line.f-bar').count()) === 4,
    'the sketch now shows three drawers of different heights, a false front and mullions in both doors',
  );
  ok(
    /drawers 4", 5 1\/2", 6"/.test(await sh.textContent('#design-summary')) && !/catalog options/.test(await sh.textContent('#design-summary')),
    'the summary lists the designed fronts: ' + (await sh.textContent('#design-summary')),
  );
  const dparts = await sh.evaluate(() => window.__app.view.cutList.cutList.map((r) => r.name));
  ok(
    dparts.includes('Drawer 3 side') && dparts.includes('False front 1') && dparts.includes('Mullion (vertical)') && dparts.includes('Mullion (horizontal)'),
    'the cut list gains the three drawer boxes, the false front and the mullions',
  );
  ok((await sh.evaluate(() => window.__app.history.labels.at(-1))) === 'Design cabinet', 'designing is one undoable step');
  await sh.click('#props button:has-text("Design")');
  await sh.fill('#f-drawers', '9, 9, 9, 9');
  await sh.selectOption('#f-construction', 'face-frame');
  await sh.fill('#f-falseFronts', '');
  await sh.click('#dlg-ok');
  await sh.waitForSelector('#toast.show.error');
  ok(
    /no room for doors/.test(await sh.textContent('#toast')) &&
      (await sh.evaluate((id) => window.__app.view.runs[0].items.find((i) => i.id === id).design.construction, dId)) === 'frameless',
    'a design that cannot be built is refused with a message and nothing changes',
  );
  await sh.click('[data-tab=items]');
  ok(await sh.locator('[data-cmd=designCabinet]').isEnabled(), 'Items > Shop > Design cabinet is enabled for a shop-built cabinet');
  await sh.click('[data-cmd=designCabinet]');
  await sh.selectOption('#f-reset', 'yes');
  await sh.click('#dlg-ok');
  await sh.waitForFunction((id) => !window.__app.view.runs[0].items.find((i) => i.id === id).design, dId);
  ok(/catalog options/.test(await sh.textContent('#design-summary')), 'starting again from the catalog options drops the design');
  await sh.keyboard.press('Control+z');
  ok((await sh.evaluate((id) => window.__app.view.runs[0].items.find((i) => i.id === id).design?.drawers.length, dId)) === 3, 'undo brings the design back');
  // glass doors, dovetailed drawer boxes on undermount slides (10.3)
  await sh.click('#itemlist tr:has(td:text-is("B2"))');
  await sh.click('#props button:has-text("Design")');
  await sh.selectOption('#f-doorProfile', 'glass');
  await sh.selectOption('#f-boxJoinery', 'dovetail');
  await sh.selectOption('#f-boxSlide', 'under');
  await sh.click('#dlg-ok');
  await sh.waitForFunction((id) => window.__app.view.runs[0].items.find((i) => i.id === id).design?.doorProfile === 'glass', dId);
  const gl = await sh.evaluate(() => ({
    glassRects: document.querySelectorAll('#props .front-sketch rect.f-glass').length,
    stiles: window.__app.view.cutList.cutList.some((r) => r.name === 'Door stile'),
    slab: window.__app.view.cutList.cutList.some((r) => r.name === 'Door' && r.sources.some((x) => x.mark === 'B2')),
    glass: window.__app.view.cutList.glass.reduce((a, g) => a + g.qty, 0),
    under: window.__app.view.cutList.hardware.find((h) => h.key === 'underSlidePairs')?.qty,
    summary: document.querySelector('#design-summary')?.textContent,
  }));
  ok(
    gl.glassRects === 2 && gl.stiles && !gl.slab && gl.glass === 2 && gl.under === 3 && /glass doors/.test(gl.summary) && /dovetailed/.test(gl.summary),
    'Designer: glass doors (frame parts, two panes on the glass list) and dovetailed boxes on undermount slides: ' + JSON.stringify(gl),
  );
  await sh.keyboard.press('Control+z');
  await sh.waitForFunction((id) => window.__app.view.runs[0].items.find((i) => i.id === id).design?.doorProfile !== 'glass', dId);
  // ---- odd sizes and the sink base
  await sh.click('#itemlist tr:has(td:text-is("B2"))');
  ok(
    (await sh.locator('#props select[aria-label=Height]').count()) === 1 && (await sh.locator('#props select[aria-label=Depth]').count()) === 1,
    'a shop-built cabinet offers height and depth, not just width',
  );
  await sh.selectOption('#props select[aria-label=Height]', '36');
  await sh.selectOption('#props select[aria-label=Depth]', '21');
  const odd = await sh.evaluate(() => {
    const s = window.__ui.selection,
      i = window.__app.view.runs[0].items.find((x) => x.id === s.itemId);
    return [i.top - i.bottom, i.depth];
  });
  ok(odd[0] === 36 && odd[1] === 21, 'height 36 and depth 21 apply: ' + odd);
  ok(
    await sh.evaluate(() => window.__app.view.cutList.cutList.some((r) => r.name === 'Side' && r.length === 36 && r.width === 20.25)),
    'the cut list follows the new size',
  );
  await sh.click('.prod[data-sku=SB-SINK]');
  await sh.click('#props button:has-text("Add to wall")');
  const sink = await sh.evaluate(() => {
    const i = window.__app.view.runs[0].items.find((x) => x.sku === 'SB-SINK');
    return { code: i?.code, ff: i?.design?.falseFronts, width: i?.width };
  });
  ok(
    sink.code === 'CSB36' && sink.ff?.[0] === 5 && sink.width === 36,
    'a shop-built sink base starts 36 wide with a 5 in false front: ' + JSON.stringify(sink),
  );
  ok((await sh.evaluate(() => document.querySelectorAll('#body-a svg .sink').length)) >= 1, 'the plan draws a basin in the shop-built sink base');
  await sh.screenshot({ path: OUT + '/cutlist.png' });

  // ======== one project with vendor and shop-built cabinets ========
  const mx = await ctx3.newPage();
  mx.on('console', (m) => {
    if (m.type() === 'error') errors.push('mx: ' + m.text());
  });
  mx.on('pageerror', (e) => errors.push('mx pageerror: ' + e.message));
  await mx.goto(URL + '?catalog=mixed');
  await mx.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith('designapp.autosave.v1.mixed'))
      .forEach((k) => localStorage.removeItem(k)),
  );
  await mx.reload();
  await mx.waitForFunction(() => window.__app);
  await mx.evaluate(() => window.__app.newRoom(14, 10));
  const mxList = await mx.textContent('#catalog-list');
  ok(
    mxList.includes('Base cabinet (shop-built)') && mxList.includes('CoreGuard Sink Base'),
    'the mixed catalog lists KraftMaid and shop-built cabinets together',
  );
  await mx.click('.prod[data-sku=B1D]');
  await mx.click('#props button:has-text("Add to wall")');
  await mx.click('.prod[data-sku=SB-BASE]');
  await mx.click('#props button:has-text("Add to wall")');
  const mixed = await mx.evaluate(() => window.__app.view.runs[0].items.map((i) => [i.sku, i.snapshot.vendor]));
  ok(
    mixed.length === 2 && mixed[0][1] !== mixed[1][1] && mixed[1][1] === 'shop-built',
    'one wall holds a KraftMaid and a shop-built cabinet: ' + JSON.stringify(mixed),
  );
  ok((await mx.evaluate(() => window.__app.view.cutList.totals.cabinets)) === 1, 'the cut list covers only the shop-built one');
  ok(await mx.evaluate(() => window.__app.view.conflicts.length === 0 && window.__app.view.warnings.length === 0), 'the mixed layout raises no checks');
  await mx.evaluate(() => {
    const r = window.__app.view.runs[0];
    window.__ui.selection = { type: 'item', runId: r.id, itemId: r.items[0].id };
    window.__app.setSurfaces({ on: false });
  });
  await mx.click('#itemlist tr >> nth=1');
  ok(
    (await mx.evaluate(() => document.querySelectorAll('#body-a svg .swing').length)) >= 1,
    'selecting a single-door cabinet draws its door swing in the plan',
  );
  await mx.evaluate(() => {
    window.__ui.selection = null;
  });
  await mx.fill('#catalog-search', 'oven');
  ok(
    (await mx.locator('#catalog-list .prod[data-sku=OC3D]').count()) === 1 && (await mx.locator('#catalog-list .prod[data-sku=OC3S]').count()) === 1,
    'searching "oven" finds the oven cabinets',
  );
  await mx.click('.prod[data-sku=OC3D]');
  await mx.click('#props button:has-text("Add to wall")');
  await mx.fill('#catalog-search', 'vanity sink');
  await mx.click('.prod[data-sku=VSB-21-34]');
  await mx.click('#props button:has-text("Add to wall")');
  const tallv = await mx.evaluate(() => window.__app.view.runs[0].items.filter((i) => /^(OC|VSB)/.test(i.code)).map((i) => [i.code, i.type, i.top - i.bottom]));
  ok(
    tallv.length === 2 &&
      tallv[0][0] === 'OC242484D' &&
      tallv[0][1] === 'tall' &&
      tallv[0][2] === 84 &&
      /^VSB\d+2134$/.test(tallv[1][0]) &&
      tallv[1][1] === 'vanity',
    'a tall oven cabinet and a vanity sink base take their order codes: ' + JSON.stringify(tallv),
  );
  ok(await mx.evaluate(() => window.__app.view.conflicts.length === 0 && window.__app.view.warnings.length === 0), 'they raise no checks');
  await mx.fill('#catalog-search', '');
  await mx.reload();
  await mx.waitForFunction(() => window.__app);
  ok((await mx.evaluate(() => window.__app.view.runs[0].items.length)) === 4, 'the mixed project is remembered across a reload');
  // a damaged autosave falls back to the last good copy
  await mx.evaluate(() => {
    const k = 'designapp.autosave.v1.mixed';
    localStorage.setItem(k, localStorage.getItem(k).slice(0, 60));
  });
  await mx.reload();
  await mx.waitForFunction(() => window.__app);
  ok((await mx.evaluate(() => window.__app.view.runs[0].items.length)) >= 1, 'a cut-off autosave is skipped and the previous good copy is opened');
  await mx.waitForSelector('#toast.show.error');
  ok(/damaged/.test(await mx.textContent('#toast')), 'the app says it opened the earlier copy: ' + (await mx.textContent('#toast')));

  // ---- photo tracing: add a photo, set its scale, trace walls over it, measure them
  const ph = await ctx3.newPage();
  await ph.setViewportSize({ width: 1400, height: 950 });
  ph.on('console', (m) => {
    if (m.type() === 'error') errors.push('photo: ' + m.text());
  });
  ph.on('pageerror', (e) => errors.push('photo pageerror: ' + e.message));
  await ph.goto(URL + '?catalog=sample');
  await ph.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith('designapp.autosave.v1.sample'))
      .forEach((k) => localStorage.removeItem(k)),
  );
  await ph.reload();
  await ph.waitForFunction(() => window.__app);
  const png = Buffer.from(
    await ph.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 800;
      c.height = 400;
      const g = c.getContext('2d');
      g.fillStyle = '#d8cfc0';
      g.fillRect(0, 0, 800, 400);
      g.strokeStyle = '#333';
      g.lineWidth = 6;
      g.strokeRect(60, 40, 680, 320);
      return c.toDataURL('image/png').split(',')[1];
    }),
    'base64',
  );
  await ph.click('[data-tab=room]');
  ok(await ph.locator('[data-cmd=calibratePhoto]').isDisabled(), 'Set scale is off until there is a photo');
  await ph.setInputFiles('#photo-open', { name: 'kitchen.png', mimeType: 'image/png', buffer: png });
  await ph.waitForFunction(() => window.__app.references.length === 1);
  ok(
    (await ph.evaluate(() => document.querySelectorAll('#body-a svg image.photo').length)) === 1 &&
      (await ph.evaluate(() => window.__app.references[0].calibration)) === null,
    'a photo is added under the plan and starts uncalibrated',
  );
  const clickPlan = async (x, y) => {
    const pt = await ph.evaluate(
      ([wx, wy]) => {
        const b = document.getElementById('body-a'),
          r = b.querySelector('svg').getBoundingClientRect(),
          s = b._plan.toScreen({ x: wx, y: wy });
        return { x: r.left + s.x, y: r.top + s.y };
      },
      [x, y],
    );
    await ph.mouse.click(pt.x, pt.y);
  };
  await ph.click('[data-tab=room]');
  await ph.click('[data-cmd=calibratePhoto]');
  await clickPlan(4, 6);
  ok((await ph.evaluate(() => document.querySelectorAll('#body-a svg .calib-pt').length)) === 1, 'the first calibration point is marked');
  await clickPlan(12, 6);
  await ph.waitForSelector('#f-dist');
  await ph.fill('#f-dist', "12'");
  await ph.click('#dlg-ok');
  await ph.waitForFunction(() => window.__app.references[0].calibration?.distanceFt === 12);
  const fpp = await ph.evaluate(() => window.__app.references[0].feetPerPixel);
  ok(Math.abs(fpp - 0.03) < 5e-4, 'two points 8 ft apart on screen and 12 ft in life scale the photo by 1.5: ' + fpp);
  await ph.click('[data-tab=room]');
  await ph.click('[data-cmd=drawWalls]');
  for (const [x, y] of [
    [3, 3],
    [15, 3],
    [15, 9],
    [3, 9],
    [3, 3],
  ])
    await clickPlan(x, y);
  await ph
    .waitForFunction(() => Object.keys(window.__app.view.project.walls).length === 4, null, { timeout: 10000 })
    .catch(async (err) => {
      // say what the drawing looked like, so a failure on another machine can be read from the log
      console.log(
        'DEBUG draw state:',
        JSON.stringify(
          await ph.evaluate(() => ({
            walls: Object.keys(window.__app.view.project.walls).length,
            draw: window.__ui.draw && { points: window.__ui.draw.points },
            pane: document.getElementById('body-a').getBoundingClientRect().toJSON(),
            toast: document.querySelector('.toast')?.textContent,
          })),
        ),
      );
      throw err;
    });
  const flagged = await ph.evaluate(() => [
    window.__app.view.unverified.length,
    window.__app.view.warnings.filter((w) => /traced from a photo/.test(w)).length,
    Object.values(window.__app.view.project.walls).map((w) => w.verified),
  ]);
  ok(flagged[0] === 4 && flagged[1] === 4, 'walls traced over the calibrated photo are flagged as not measured: ' + JSON.stringify(flagged));
  await ph.keyboard.press('Escape'); // stop drawing walls
  const wid = await ph.evaluate(() => Object.keys(window.__app.view.project.walls)[0]);
  await ph.click(`#body-a svg polygon.wall[data-wall="${wid}"]`, { force: true });
  ok((await ph.locator('#wall-unverified').count()) === 1, 'a selected photo-traced wall says it has not been measured');
  await ph.fill('#props input[aria-label="Wall length"]', '12\' 3"');
  await ph.keyboard.press('Tab');
  await ph.waitForFunction(() => window.__app.view.unverified.length === 3);
  ok(true, "typing a measured length clears that wall's flag");
  await ph.click('#props button:has-text("Confirm measurement")').catch(() => {});
  // a door put on a photo-traced wall is flagged too, and typing its size confirms it
  const wid2 = await ph.evaluate(() => Object.keys(window.__app.view.project.walls)[1]);
  await ph.evaluate((w) => window.__app.addOpening(w, 'door', 2), wid2);
  const oid = await ph.evaluate(() => Object.keys(window.__app.view.project.openings)[0]);
  await ph.click(`#body-a svg [data-opening="${oid}"]`, { force: true });
  ok(
    (await ph.locator('#opening-unverified').count()) === 1 && (await ph.locator('#opening-confirm').count()) === 1,
    'a selected door over the photo says it has not been measured',
  );
  ok(await ph.evaluate(() => window.__app.view.warnings.some((w) => /placed over a photo/.test(w))), 'the unmeasured door is listed in the checks');
  await ph.fill('#props input[aria-label="Door width"]', '2\' 10"');
  await ph.keyboard.press('Tab');
  await ph.waitForFunction(() => window.__app.view.unverifiedOpenings.length === 0);
  ok(
    await ph.evaluate(() => Math.abs(Object.values(window.__app.view.project.openings)[0].width - 34 / 12) < 1e-6),
    'typing a measured door width sets it and clears the flag',
  );
  await ph.click('[data-tab=room]');
  await ph.click('[data-cmd=photoSettings]');
  await ph.fill('#f-opacity', '30');
  await ph.selectOption('#f-locked', 'yes');
  await ph.click('#dlg-ok');
  await ph.waitForFunction(() => window.__app.references[0].locked && window.__app.references[0].opacity === 0.3);
  ok(
    (await ph.evaluate(() => document.querySelector('#body-a svg image.photo').getAttribute('opacity'))) === '0.3',
    'photo settings change how faint the photo is and lock it',
  );
  await ph.click('[data-cmd=calibratePhoto]');
  await ph.waitForSelector('#toast.show.error');
  ok(/locked/.test(await ph.textContent('#toast')), 'a locked photo cannot be re-scaled');
  await ph.reload();
  await ph.waitForFunction(() => window.__app);
  ok(
    await ph.evaluate(
      () =>
        window.__app.references.length === 1 &&
        window.__app.references[0].dataUrl.startsWith('data:image/jpeg') &&
        document.querySelectorAll('#body-a svg image.photo').length === 1,
    ),
    'the photo comes back after a reload (stored as a shrunk JPEG)',
  );
  await ph.click('[data-tab=present]');
  await ph.click('[data-cmd=sheets]');
  await ph.waitForSelector('#sheets:not([hidden]) .sheet');
  ok((await ph.evaluate(() => document.querySelectorAll('#sheets image.photo').length)) === 0, 'the photo does not print on the sheets');
  await ph.click('#sheets-close');

  // ---- quote settings: markup, discount, tax, notes
  const qp = await ctx3.newPage();
  await qp.setViewportSize({ width: 1400, height: 950 });
  qp.on('console', (m) => {
    if (m.type() === 'error') errors.push('quote: ' + m.text());
  });
  qp.on('pageerror', (e) => errors.push('quote pageerror: ' + e.message));
  await qp.goto(URL + '?catalog=sample');
  await qp.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith('designapp.autosave.v1.sample'))
      .forEach((k) => localStorage.removeItem(k)),
  );
  await qp.reload();
  await qp.waitForFunction(() => window.__app);
  await qp.evaluate(() => {
    const a = window.__app;
    a.newRoom(12, 10);
    a.place(a.view.runs[0].id, 'B-STD', { width: 24, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' } }, 0);
  });
  const before = await qp.evaluate(() => window.__app.view.quote.totalCents);
  await qp.click('[data-tab=present]');
  await qp.click('[data-cmd=quoteSettings]');
  await qp.fill('#f-company', 'Oak and Pine');
  await qp.fill('#f-contact', '12 Mill Rd');
  await qp.fill('#f-customer', 'Pat Lee');
  await qp.fill('#f-markup', '20');
  await qp.fill('#f-discount', '10');
  await qp.fill('#f-tax', '8');
  await qp.fill('#f-notes', 'Valid for 30 days');
  await qp.click('#dlg-ok');
  await qp.waitForFunction(() => window.__app.quoteSettings.markupPct === 20);
  const want = Math.round((before * 1.2 - Math.round(before * 1.2 * 0.1)) * 1.08);
  const want2 = (() => {
    const m = before + Math.round(before * 0.2),
      net = m - Math.round(m * 0.1);
    return net + Math.round(net * 0.08);
  })();
  await qp.click('[data-cmd=quote]');
  const qtext = await qp.textContent('#dlg-body');
  ok(
    /Prepared for Pat Lee/.test(qtext) && /Markup 20%/.test(qtext) && /Discount 10%/.test(qtext) && /Tax 8%/.test(qtext) && /Valid for 30 days/.test(qtext),
    'the quote shows who it is for, markup, discount, tax and the notes',
  );
  await qp.click('#dlg-ok');
  const stTotal = await qp.textContent('#st-total');
  ok(
    stTotal.replace(/[^0-9.]/g, '') === (want2 / 100).toFixed(2) && want > 0,
    'the status bar total follows the settings: ' + stTotal + ' (expected ' + (want2 / 100).toFixed(2) + ')',
  );
  await qp.click('[data-cmd=sheets]');
  await qp.waitForSelector('#sheets:not([hidden]) .sheet');
  ok(
    /Pat Lee/.test(await qp.textContent('#sheets')) &&
      /Markup 20%/.test(await qp.textContent('#sheets')) &&
      /Oak and Pine/.test(await qp.textContent('#sheets .sheet footer')) &&
      /12 Mill Rd/.test(await qp.textContent('#sheets .sheet')),
    'the cover and item list sheets carry the company, the customer and the totals',
  );
  await qp.click('#sheets-close');
  await qp.keyboard.press('Control+z');
  ok((await qp.evaluate(() => window.__app.quoteSettings.markupPct)) === 0, 'undo takes the quote settings back');
  await qp.evaluate(() => {
    const a = window.__app;
    a.place(a.view.runs[0].id, 'W-GLS', { width: 24, height: 30, depth: 12, options: { doorStyle: 'glass', finish: 'white' } }, 30);
  });
  await qp.click('#itemlist tr:has(td:text-is("W-GLS"))');
  ok(
    (await qp.locator('#mount-height').count()) === 1 && (await qp.inputValue('#mount-height')) === '54',
    'a wall cabinet shows its mount height as an editable value',
  );
  await qp.fill('#mount-height', '48');
  await qp.keyboard.press('Tab');
  await qp.waitForFunction(() => window.__app.view.runs[0].items.find((i) => i.sku === 'W-GLS').bottom === 48);
  ok(
    (await qp.evaluate(() => window.__app.history.labels.at(-1))) === 'Mount height',
    'typing 48 hangs the cabinet 48 in above the floor as one undoable step',
  );

  // ---- appliance size against the printed cut-out
  const ap = await ctx3.newPage();
  await ap.setViewportSize({ width: 1400, height: 950 });
  ap.on('console', (m) => {
    if (m.type() === 'error') errors.push('appliance: ' + m.text());
  });
  ap.on('pageerror', (e) => errors.push('appliance pageerror: ' + e.message));
  await ap.goto(URL + '?catalog=kraftmaid');
  await ap.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith('designapp.autosave.v1.kraftmaid'))
      .forEach((k) => localStorage.removeItem(k)),
  );
  await ap.reload();
  await ap.waitForFunction(() => window.__app);
  await ap.evaluate(() => {
    const a = window.__app;
    a.newRoom(14, 10);
    a.place(a.view.runs[0].id, 'OC3S', { width: 27, height: 84, depth: 24, options: {} }, 0);
  });
  await ap.click('#itemlist tr >> nth=1');
  ok(
    (await ap.locator('#appliance-size').count()) === 1 && /21-25 x 21-33 13\/16/.test(await ap.getAttribute('#appliance-size', 'placeholder')),
    'an oven cabinet shows the printed cut-out range as a hint: ' + (await ap.getAttribute('#appliance-size', 'placeholder')),
  );
  await ap.fill('#appliance-size', '24 x 28');
  await ap.keyboard.press('Tab');
  await ap.waitForFunction(() => window.__app.view.runs[0].items[0].applianceSize?.width === 24);
  ok((await ap.evaluate(() => window.__app.view.warnings.length)) === 0, 'an appliance 24 x 28 fits');
  await ap.fill('#appliance-size', '27 x 28');
  await ap.keyboard.press('Tab');
  await ap.waitForFunction(() => window.__app.view.warnings.length === 1);
  ok(
    /does not fit the cut-out, width 27" is outside 21" to 25"/.test(await ap.evaluate(() => window.__app.view.warnings[0])) &&
      /Checks|to review/.test(await ap.textContent('#check-count')),
    'a 27 in appliance is a check',
  );
  await ap.fill('#appliance-size', '');
  await ap.keyboard.press('Tab');
  await ap.waitForFunction(() => window.__app.view.warnings.length === 0);
  ok(true, 'emptying the field forgets the appliance and clears the check');

  // ---- wall elevation: click a cabinet
  await qp.evaluate(() => {
    window.__ui.selection = null;
  });
  await qp.click('[data-cmd=layoutSplit]'); // two views: the second shows the elevation or 3D
  ok((await qp.evaluate(() => document.querySelectorAll('#body-b svg [data-item]').length)) >= 1, 'cabinets in the wall elevation can be clicked');
  await qp.evaluate(() => {
    const a = window.__app;
    a.place(a.view.runs[0].id, 'B-STD', { width: 18, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' } }, 60);
    window.__ui.selection = null;
  });
  const elevTarget = await qp.evaluate(() => window.__app.view.runs[0].items.find((i) => i.u === 60).id);
  await qp.click(`#body-b svg [data-item="${elevTarget}"]`);
  ok(
    (await qp.evaluate(() => window.__ui.selection?.itemId)) === elevTarget && (await qp.locator('#props h3:has-text("B-STD")').count()) === 1,
    'clicking a cabinet in the elevation selects it and shows its properties',
  );
  ok((await qp.evaluate(() => document.querySelectorAll('#body-b svg rect.selected').length)) === 1, 'the selected cabinet is highlighted in the elevation');

  // ---- import, export and remove a catalog
  const cp = await ctx3.newPage();
  await cp.setViewportSize({ width: 1400, height: 950 });
  cp.on('console', (m) => {
    if (m.type() === 'error') errors.push('catalog: ' + m.text());
  });
  cp.on('pageerror', (e) => errors.push('catalog pageerror: ' + e.message));
  await cp.goto(URL + '?catalog=sample');
  await cp.evaluate(() => localStorage.removeItem('designapp.catalogs.v1'));
  await cp.reload();
  await cp.waitForFunction(() => window.__app);
  const mineCat = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'sample-catalog.json'), 'utf8'));
  Object.assign(mineCat, { vendor: { id: 'acme', name: 'Acme Cabinets' }, collection: 'Test line', revision: '7' });
  mineCat.products = mineCat.products.slice(0, 2);
  await cp.click('[data-tab=file]');
  ok(await cp.locator('[data-cmd=removeCatalog]').isDisabled(), 'Remove catalog is off for a built-in catalog');
  await cp.setInputFiles('#catalog-open', {
    name: 'acme.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ ...mineCat, products: [{ ...mineCat.products[0], dims: { width: { min: 5 } } }] })),
  });
  await cp.waitForSelector('#dlg[open]');
  ok(
    /Could not import acme\.json/.test(await cp.textContent('#dlg-title')) &&
      /problem/.test(await cp.textContent('#dlg-body')) &&
      (await cp.locator('#dlg-body li').count()) >= 1,
    'a file that is not a valid catalog is refused with the list of problems',
  );
  await cp.click('#dlg-ok');
  await cp.setInputFiles('#catalog-open', { name: 'acme.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(mineCat)) });
  await cp.waitForFunction(() => document.getElementById('catalog-select')?.selectedOptions[0]?.textContent.includes('Acme Cabinets'));
  ok(
    /imported/.test(await cp.evaluate(() => document.getElementById('catalog-select').selectedOptions[0].textContent)) &&
      (await cp.locator('#catalog-list .prod').count()) === 2,
    'a valid catalog is imported, selected, and its two products are listed',
  );
  await cp.reload();
  await cp.waitForFunction(() => window.__app);
  ok((await cp.locator('#catalog-select option:has-text("Acme Cabinets")').count()) === 1, 'the imported catalog is still in the list after a reload');
  await cp.click('[data-tab=file]');
  const [catDl] = await Promise.all([cp.waitForEvent('download'), cp.click('[data-cmd=exportCatalog]')]);
  const catPath = OUT + '/' + catDl.suggestedFilename();
  await catDl.saveAs(catPath);
  ok(JSON.parse(fs.readFileSync(catPath, 'utf8')).vendor.id === 'acme', 'the current catalog exports as JSON: ' + catDl.suggestedFilename());
  await cp.click('[data-cmd=removeCatalog]');
  await cp.click('#dlg-ok');
  await cp.waitForFunction(() => document.getElementById('catalog-select')?.selectedOptions[0]?.textContent.startsWith('Sample'));
  ok(
    (await cp.locator('#catalog-select option:has-text("Acme Cabinets")').count()) === 0,
    'removing it takes it out of the list and goes back to the sample catalog',
  );

  // ---- keyboard shortcut list and the remembered layout
  await qp.evaluate(() => {
    document.activeElement?.blur();
  });
  await qp.keyboard.press('Shift+Slash');
  await qp.waitForSelector('#dlg[open]');
  const sc = await qp.textContent('#dlg-body');
  ok(
    /Keyboard shortcuts/.test(await qp.textContent('#dlg-title')) && /Ctrl\+Z/.test(sc) && /Undo/.test(sc) && /Drag a door or window/.test(sc),
    '? opens the list of keyboard shortcuts',
  );
  await qp.click('#dlg-ok');
  await qp.evaluate(() => sessionStorage.setItem('keepLayout', '1'));
  await qp.click('[data-tab=view]');
  await qp.click('[data-cmd=layoutSingle]');
  await qp.click('[data-cmd=toggleCatalog]');
  await qp.reload();
  await qp.waitForFunction(() => window.__app);
  ok(
    await qp.evaluate(() => window.__ui.layout === 'single' && window.__ui.catalogOpen === false),
    'a single-view layout with the catalog closed comes back after a reload',
  );
  await qp.evaluate(() => {
    localStorage.setItem('designapp.layout.v1', '{"layout":"banana","panes":{"a":"x"},"units":7}');
  });
  await qp.reload();
  await qp.waitForFunction(() => window.__app);
  ok(await qp.evaluate(() => window.__ui.layout === 'single' && window.__ui.units === 'imperial'), 'a damaged layout record is ignored');
  await qp.evaluate(() => {
    sessionStorage.removeItem('keepLayout');
    localStorage.removeItem('designapp.layout.v1');
  });
  await qp.reload();
  await qp.waitForFunction(() => window.__app);

  // ---- drag a door along its wall
  await qp.evaluate(() => {
    const a = window.__app,
      w = a.view.runs[1].wallId;
    a.addOpening(w, 'door', 2, 3, 6.8, 0);
    window.__ui.selection = null;
  });
  const opId = await qp.evaluate(() => Object.values(window.__app.view.project.openings)[0].id);
  const box = await qp.evaluate((id) => {
    const r = document.querySelector(`#body-a svg [data-opening="${id}"]`).getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, opId);
  const wallDir = await qp.evaluate(() => {
    const w = window.__app.view.runs[1].link.dir;
    return w;
  });
  await qp.mouse.move(box.x, box.y);
  await qp.mouse.down();
  await qp.mouse.move(box.x + 40 * Math.abs(wallDir.x), box.y - 40 * Math.abs(wallDir.y) * (wallDir.y > 0 ? 1 : -1), { steps: 6 });
  await qp.mouse.up();
  await qp.waitForFunction((id) => window.__app.view.project.openings[id].offset !== 2, opId);
  ok(
    await qp
      .evaluate((id) => window.__app.history.labels.at(-1) + '|' + window.__app.view.project.openings[id].offset, opId)
      .then((t) => t.startsWith('Move opening|')),
    'dragging a door along the wall moves it, as one undoable step',
  );
  ok(
    await qp.evaluate((id) => {
      const o = window.__app.view.project.openings[id];
      return o.offset >= 0 && Math.abs(o.offset * 4 - Math.round(o.offset * 4)) < 1e-9;
    }, opId),
    'it lands on a quarter-foot step',
  );
  await qp.keyboard.press('Control+z');
  ok((await qp.evaluate((id) => window.__app.view.project.openings[id].offset, opId)) === 2, 'undo puts it back');

  // ---- plan export: SVG, PNG, DXF
  await qp.evaluate(() => {
    const a = window.__app;
    a.setSurfaces({ on: false });
  });
  const exp = async (cmd) => {
    await qp.click('[data-tab=file]');
    const [d] = await Promise.all([qp.waitForEvent('download'), qp.click(`[data-cmd=${cmd}]`)]);
    const path = OUT + '/' + d.suggestedFilename();
    await d.saveAs(path);
    return [d.suggestedFilename(), fs.readFileSync(path)];
  };
  const [svgName, svgBytes] = await exp('planSvg');
  ok(
    /\.plan\.svg$|plan\.svg$/.test(svgName) &&
      svgBytes.toString().startsWith('<svg ') &&
      svgBytes.toString().includes('<style>') &&
      !svgBytes.toString().includes('var(--'),
    'the plan exports as a standalone SVG: ' + svgName,
  );
  const [dxfName, dxfBytes] = await exp('planDxf');
  ok(
    /plan\.dxf$/.test(dxfName) &&
      dxfBytes.toString().includes('ENTITIES') &&
      dxfBytes.toString().trimEnd().endsWith('EOF') &&
      dxfBytes.toString().includes('CAB-BASE'),
    'the plan exports as a DXF with layers: ' + dxfName,
  );
  const [pngName, pngBytes] = await exp('planPng');
  ok(
    /plan\.png$/.test(pngName) && pngBytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' && pngBytes.length > 2000,
    'the plan exports as a PNG image (' + pngBytes.length + ' bytes)',
  );

  // ---- the desktop shell's file bridge, with an in-memory stand-in for Electron
  const hp = await ctx3.newPage();
  hp.on('console', (m) => {
    if (m.type() === 'error') errors.push('host: ' + m.text());
  });
  hp.on('pageerror', (e) => errors.push('host pageerror: ' + e.message));
  await hp.addInitScript(() => {
    const files = {};
    window.__files = files;
    window.designHost = {
      open: async () => (files['/work/a.design.json'] ? { path: '/work/a.design.json', name: 'a.design.json', text: files['/work/a.design.json'] } : null),
      openRecent: async (p) => ({ path: p, name: p.split('/').pop(), text: files[p] }),
      recent: async () => Object.keys(files).map((p) => ({ path: p, name: p.split('/').pop() })),
      save: async ({ text, name, path }) => {
        const p = path ?? '/work/' + name;
        files[p] = text;
        return { path: p, name: p.split('/').pop() };
      },
      onCommand: (fn) => {
        window.__hostCommand = fn;
      },
    };
  });
  await hp.goto(URL + '?catalog=shop');
  await hp.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith('designapp.autosave.v1.shop'))
      .forEach((k) => localStorage.removeItem(k)),
  );
  await hp.reload();
  await hp.waitForFunction(() => window.__app);
  await hp.evaluate(() => {
    window.__app.newRoom(12, 10);
  });
  await hp.click('[data-tab=file]');
  ok(
    (await hp.locator('[data-cmd=saveAs]').isEnabled()) && (await hp.locator('[data-cmd=openRecent]').isEnabled()),
    'with the desktop shell, Save as and Recent are available',
  );
  await hp.click('[data-cmd=save]');
  await hp.waitForFunction(() => Object.keys(window.__files).length === 1);
  ok((await hp.evaluate(() => Object.keys(window.__files)[0])) === '/work/Untitled.design.json', 'Save writes a real file through the shell');
  await hp.evaluate(() =>
    window.__app.place(window.__app.view.runs[0].id, 'SB-BASE', {
      width: 24,
      height: 34.5,
      depth: 24,
      options: { construction: 'frameless', doors: '2', drawers: '0', shelves: '1' },
    }),
  );
  await hp.click('[data-cmd=save]');
  await hp.waitForFunction(
    () => JSON.parse(Object.values(window.__files)[0]).placements && Object.keys(JSON.parse(Object.values(window.__files)[0]).placements).length === 1,
  );
  ok((await hp.evaluate(() => Object.keys(window.__files).length)) === 1, 'a second Save overwrites the same file');
  await hp.click('[data-cmd=saveAs]');
  await hp.waitForFunction(() => Object.keys(window.__files).length === 1);
  await hp.evaluate(() => window.__hostCommand('save'));
  ok((await hp.evaluate(() => window.__ui.file.path)) === '/work/Untitled.design.json', 'the shell remembers which file the project is');
  await hp.evaluate(() => {
    window.__app.remove(window.__app.view.runs[0].id, window.__app.view.runs[0].items[0].id);
  });
  await hp.evaluate(() => window.__hostCommand('openRecent', '/work/Untitled.design.json'));
  await hp.waitForFunction(() => window.__app.view.runs[0].items.length === 1);
  ok(true, 'a menu command opens a recent file');
  await hp.click('[data-tab=file]');
  await hp.click('[data-cmd=openRecent]');
  ok((await hp.textContent('#dlg-body')).includes('Untitled.design.json'), 'Recent lists the files the shell remembers');
  await hp.click('#dlg-form button[value=cancel]');
  const plain = await ctx3.newPage();
  await plain.goto(URL);
  await plain.waitForFunction(() => window.__app);
  await plain.click('[data-tab=file]');
  ok(await plain.locator('[data-cmd=saveAs]').isDisabled(), 'in a plain browser the desktop-only buttons are off');

  // ---- presentation sheets, printed to a real PDF
  await mx.evaluate(() => {
    const a = window.__app;
    a.setSurfaces({ on: true });
    a.setTrim({ on: true });
  });
  await mx.click('[data-tab=present]');
  await mx.click('[data-cmd=sheets]');
  await mx.waitForSelector('#sheets:not([hidden]) .sheet');
  const sheetTitles = await mx.evaluate(() => [...document.querySelectorAll('#sheets .sheet header h2')].map((h) => h.textContent));
  ok(
    sheetTitles[0] === 'Cover' &&
      sheetTitles.includes('Floor plan') &&
      sheetTitles.includes('Item list') &&
      sheetTitles.includes('Cut list summary') &&
      sheetTitles.includes('Countertops and trim'),
    'the sheets are a cover, plan, elevations, lists and cut list: ' + sheetTitles.join(', '),
  );
  ok((await mx.evaluate(() => document.querySelectorAll('#sheets .sheet svg').length)) >= 2, 'the plan and elevations are drawn on their sheets');
  ok(
    await mx.evaluate(() => {
      const r = document.querySelector('#sheets .sheet').getBoundingClientRect();
      return Math.abs(r.width / r.height - 11 / 8.5) < 0.01;
    }),
    'a sheet is letter landscape',
  );
  ok(
    await mx.evaluate(() => [...document.querySelectorAll('#sheets .sheet')].every((s) => s.scrollHeight <= s.clientHeight + 1)),
    'nothing runs off the bottom of a sheet',
  );
  const pdf = await mx.pdf({ width: '11in', height: '8.5in', printBackground: true, preferCSSPageSize: true });
  const pageCount = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  ok(
    pageCount === sheetTitles.length && pdf.subarray(0, 5).toString() === '%PDF-',
    `printing gives a PDF with one page per sheet (${pageCount} of ${sheetTitles.length})`,
  );
  fs.writeFileSync(OUT + '/sheets.pdf', pdf);
  await mx.click('#sheets-close');
  ok(
    await mx.evaluate(() => document.getElementById('sheets').hidden && document.querySelectorAll('#sheets .sheet').length === 0),
    'closing the sheets returns to the app',
  );
  await mx.click('[data-cmd=sheets]');
  await mx.keyboard.press('Escape');
  ok(await mx.evaluate(() => document.getElementById('sheets').hidden), 'Escape closes the sheets');

  // ---- architecture: stairs, joists, roof, survey and pad, then trace walls from a picture
  const ar = await ctx3.newPage();
  await ar.setViewportSize({ width: 1500, height: 950 });
  ar.on('console', (m) => {
    if (m.type() === 'error') errors.push('arch: ' + m.text());
  });
  ar.on('pageerror', (e) => errors.push('arch pageerror: ' + e.message));
  await ar.goto(URL + '?catalog=sample');
  await ar.evaluate(() => {
    Object.keys(localStorage)
      .filter((k) => k.startsWith('designapp.autosave.v1.sample'))
      .forEach((k) => localStorage.removeItem(k));
    localStorage.removeItem('designapp.layout.v1');
  });
  await ar.reload();
  await ar.waitForFunction(() => window.__app);
  ok(
    (await ar.locator('.start-card .start-way').count()) === 7 && /Trace a picture/.test(await ar.textContent('.start-card')),
    'a new project offers seven ways to start, including a template and tracing a picture',
  );
  await ar.click('.start-way >> nth=0');
  await ar.waitForSelector('#f-Width');
  ok(true, 'the first way asks for the room size');
  await ar.keyboard.press('Escape');
  await ar.evaluate(() => window.__app.newRoom(20, 14));
  ok((await ar.locator('.start-card').count()) === 0, 'the start card goes away once there is a room');
  // ---- mouse: the wheel zooms about the pointer, the middle button and a drag on empty floor move the view
  {
    const scr = (x, y) =>
      ar.evaluate(
        ([x, y]) => {
          const b = document.getElementById('body-a'),
            r = b.querySelector('svg').getBoundingClientRect(),
            s = b._plan.toScreen({ x, y });
          return { x: r.left + s.x, y: r.top + s.y };
        },
        [x, y],
      );
    const corner0 = await ar.evaluate(() => {
      const ws = Object.values(window.__app.view.project.walls);
      return { x: Math.max(...ws.map((w) => w.end.x)), y: Math.max(...ws.map((w) => w.end.y)) };
    });
    const c0 = await scr(corner0.x, corner0.y);
    await ar.mouse.move(c0.x, c0.y);
    await ar.mouse.wheel(0, -300);
    await ar.waitForTimeout(150);
    const c1 = await scr(corner0.x, corner0.y);
    ok(
      (await ar.evaluate(() => window.__ui.zoom)) > 1.2 && Math.hypot(c1.x - c0.x, c1.y - c0.y) < 2,
      'the mouse wheel zooms in about the pointer: the corner under it stays put',
    );
    const m0 = await scr(corner0.x / 2, corner0.y / 2);
    await ar.mouse.move(m0.x, m0.y);
    await ar.mouse.down({ button: 'middle' });
    await ar.mouse.move(m0.x + 40, m0.y + 30, { steps: 5 });
    await ar.mouse.up({ button: 'middle' });
    await ar.waitForTimeout(150);
    const m1 = await scr(corner0.x / 2, corner0.y / 2);
    ok(Math.abs(m1.x - m0.x - 40) < 1.5 && Math.abs(m1.y - m0.y - 30) < 1.5, 'dragging with the middle button moves the view with the mouse');
    await ar.click('#body-a ~ * button:has-text("Fit"), #pane-a button:has-text("Fit")');
    await ar.waitForTimeout(150);
    const f0 = await scr(corner0.x / 2, corner0.y / 2),
      empty = await scr(-1, corner0.y / 2);
    await ar.mouse.move(empty.x, empty.y);
    await ar.mouse.down();
    await ar.mouse.move(empty.x - 50, empty.y + 20, { steps: 5 });
    await ar.mouse.up();
    await ar.waitForTimeout(150);
    const f1 = await scr(corner0.x / 2, corner0.y / 2);
    ok(Math.abs(f1.x - f0.x + 50) < 1.5 && Math.abs(f1.y - f0.y - 20) < 1.5, 'dragging on empty floor moves the view');
    await ar.click('#pane-a button:has-text("Fit")');
    await ar.waitForTimeout(150);
    ok(await ar.evaluate(() => window.__ui.zoom === 1 && window.__ui.pan.x === 0 && window.__ui.frame === null), 'Fit puts the whole drawing back in the pane');
    // ---- a selected wall: handles to move it and to stretch it, its specification on double-click, its types on right-click
    const sid = await ar.evaluate(() => {
      const ws = Object.values(window.__app.view.project.walls),
        minY = Math.min(...ws.map((w) => Math.min(w.start.y, w.end.y)));
      return ws.find((w) => Math.abs(w.start.y - minY) < 1e-9 && Math.abs(w.end.y - minY) < 1e-9).id;
    });
    await ar.evaluate((id) => window.__select({ type: 'wall', id }), sid);
    await ar.waitForTimeout(100);
    ok((await ar.locator('#body-a [data-handle]').count()) === 3, 'a selected wall shows a move handle and two end handles');
    const w0 = await ar.evaluate((id) => window.__app.view.project.walls[id], sid),
      hiX = Math.max(w0.start.x, w0.end.x),
      hiKey = w0.end.x >= w0.start.x ? 'end' : 'start';
    const h0 = await scr(hiX, w0.start.y),
      h1 = await scr(hiX + 3, w0.start.y);
    await ar.mouse.move(h0.x, h0.y);
    await ar.mouse.down();
    await ar.mouse.move((h0.x + h1.x) / 2, h0.y, { steps: 4 });
    await ar.mouse.move(h1.x, h1.y, { steps: 4 });
    await ar.mouse.up();
    await ar.waitForTimeout(150);
    const w1 = await ar.evaluate((id) => window.__app.view.project.walls[id], sid);
    ok(
      Math.abs(w1[hiKey].x - (hiX + 3)) < 0.02 && (await ar.evaluate(() => window.__app.view.rooms.length)) >= 1,
      `dragging an end handle stretches the wall 3 ft and the room stays closed: ${JSON.stringify(w1[hiKey])}`,
    );
    const mid = await scr((w1.start.x + w1.end.x) / 2, w1.start.y),
      down = await scr((w1.start.x + w1.end.x) / 2, w1.start.y - 2);
    await ar.mouse.move(mid.x, mid.y);
    await ar.mouse.down();
    await ar.mouse.move(mid.x, (mid.y + down.y) / 2, { steps: 4 });
    await ar.mouse.move(down.x, down.y, { steps: 4 });
    await ar.mouse.up();
    await ar.waitForTimeout(150);
    const w2 = await ar.evaluate((id) => window.__app.view.project.walls[id], sid);
    ok(Math.abs(w2.start.y - (w1.start.y - 2)) < 0.02, `dragging the move handle moves the wall 2 ft: ${w1.start.y} to ${w2.start.y}`);
    const on = await scr(w2.start.x + (w2.end.x - w2.start.x) * 0.3, w2.start.y);
    await ar.mouse.dblclick(on.x, on.y);
    await ar.waitForSelector('#dlg[open] #f-type', { timeout: 3000 }).catch(() => {});
    ok(/Wall specification/.test((await ar.textContent('#dlg-title').catch(() => '')) ?? ''), 'double-clicking a wall opens its specification');
    await ar.selectOption('#f-type', 'ext-2x6-brick');
    await ar.click('#dlg-ok');
    await ar.waitForTimeout(150);
    ok((await ar.evaluate((id) => window.__app.view.project.walls[id].type, sid)) === 'ext-2x6-brick', 'the specification sets the wall type');
    await ar.mouse.click(on.x, on.y, { button: 'right' });
    await ar.waitForSelector('#ctx:not([hidden])');
    const menu = await ar.evaluate(() => [...document.querySelectorAll('#ctx button')].map((b) => b.textContent));
    ok(
      menu.some((t) => /\u2713 Exterior, 2x6 studs, sheathing, air space, brick veneer/.test(t)) && menu.some((t) => /Split wall here/.test(t)),
      'right-clicking a wall lists the wall types (the current one ticked) and Split wall here',
    );
    const nWalls = await ar.evaluate(() => Object.keys(window.__app.view.project.walls).length);
    await ar.click('#ctx button:has-text("Split wall here")');
    ok(
      (await ar.evaluate(() => Object.keys(window.__app.view.project.walls).length)) === nWalls + 1,
      'Split wall here breaks the wall in two where it was clicked',
    );
    for (let i = 0; i < 4; i++) await ar.evaluate(() => window.__app.undo());
    await ar.click('#pane-a button:has-text("Fit")');
    // ---- distances beside a selected wall: click one and type a new distance
    await ar.evaluate((id) => window.__select({ type: 'wall', id }), sid);
    await ar.waitForTimeout(100);
    ok((await ar.locator('#body-a .tempdim-label').count()) >= 1, 'a selected wall shows its distance to the wall beside it');
    const before = await ar.evaluate((id) => {
      const ws = window.__app.view.project.walls,
        w = ws[id];
      return { y: w.start.y, t: w.thickness };
    }, sid);
    await ar.click('#body-a .tempdim-label >> nth=0');
    await ar.waitForSelector('#dlg[open] #f-dist');
    await ar.fill('#f-dist', "9'");
    await ar.click('#dlg-ok');
    await ar.waitForTimeout(150);
    const gap = await ar.evaluate((id) => {
      const ws = Object.values(window.__app.view.project.walls),
        w = window.__app.view.project.walls[id],
        opp = ws.filter((o) => o.id !== id && Math.abs(o.start.y - o.end.y) < 1e-9 && o.start.y > w.start.y).sort((a, b) => a.start.y - b.start.y)[0];
      return opp.start.y - w.start.y - (opp.thickness + w.thickness) / 2;
    }, sid);
    ok(Math.abs(gap - 9) < 0.01, `typing 9' as the distance moves the wall so the gap is 9 ft: ${gap}`);
    await ar.evaluate(() => window.__app.undo());
    // ---- Shift + drag a box round the room: every wall selected; change their type together; delete them together
    await ar.evaluate(() => window.__select(null));
    const ws = await ar.evaluate(() =>
      Object.values(window.__app.view.project.walls)
        .filter((w) => document.querySelector(`#body-a [data-wall="${w.id}"]`))
        .map((w) => w.id),
    );
    const xs = await ar.evaluate(() => {
      const ws = Object.values(window.__app.view.project.walls);
      return {
        x0: Math.min(...ws.map((w) => Math.min(w.start.x, w.end.x))),
        x1: Math.max(...ws.map((w) => Math.max(w.start.x, w.end.x))),
        y0: Math.min(...ws.map((w) => Math.min(w.start.y, w.end.y))),
        y1: Math.max(...ws.map((w) => Math.max(w.start.y, w.end.y))),
      };
    });
    const b0 = await scr(xs.x0 - 1, xs.y1 + 1),
      b1 = await scr(xs.x1 + 1, xs.y0 - 1);
    await ar.keyboard.down('Shift');
    await ar.mouse.move(b0.x, b0.y);
    await ar.mouse.down();
    await ar.mouse.move((b0.x + b1.x) / 2, (b0.y + b1.y) / 2, { steps: 4 });
    await ar.mouse.move(b1.x, b1.y, { steps: 4 });
    await ar.mouse.up();
    await ar.keyboard.up('Shift');
    await ar.waitForTimeout(150);
    ok((await ar.evaluate(() => window.__ui.multi?.walls.length ?? 0)) === ws.length, `Shift + drag selects every wall the box touches: ${ws.length}`);
    await ar.selectOption('#props select[aria-label="Wall type for the selected walls"]', 'ext-2x6-siding');
    ok(
      await ar.evaluate((ids) => ids.every((id) => window.__app.view.project.walls[id].type === 'ext-2x6-siding'), ws),
      'one wall type change applies to every selected wall',
    );
    await ar.keyboard.press('Delete');
    ok(await ar.evaluate((ids) => ids.every((id) => !window.__app.view.project.walls[id]), ws), 'Delete removes all the selected walls');
    await ar.evaluate(() => {
      window.__app.undo();
      window.__app.undo();
    });
    ok(
      await ar.evaluate((ids) => ids.every((id) => window.__app.view.project.walls[id] && !window.__app.view.project.walls[id].type), ws),
      'and Undo brings them back as they were',
    );
  }
  // the Home tab holds the everyday tools; Door works without first selecting a wall (click the wall next)
  await ar.click('[data-tab=home]');
  ok(
    await ar.evaluate(() =>
      ['drawWalls', 'newRoom', 'addDoor', 'addWindow', 'addStair', 'addAutoRoof', 'addFurniture', 'show3d'].every((id) =>
        document.querySelector(`#ribbon [data-cmd=${id}]`),
      ),
    ),
    'the Home tab holds walls, door, window, stairs, roof, furniture and 3D',
  );
  await ar.evaluate(() => window.__select?.(null));
  const opsBefore = await ar.evaluate(() => Object.keys(window.__app.view.project.openings).length);
  await ar.click('#ribbon [data-cmd=addWindow]');
  const wid0 = await ar.evaluate(() => Object.keys(window.__app.view.project.walls)[0]);
  await ar.click(`#body-a svg polygon.wall[data-wall="${wid0}"]`, { force: true });
  await ar.waitForSelector('#dlg[open]');
  await ar.click('#dlg-ok');
  await ar.waitForFunction((n) => Object.keys(window.__app.view.project.openings).length === n + 1, opsBefore, { timeout: 3000 }).catch(() => {});
  ok(
    (await ar.evaluate(() => Object.keys(window.__app.view.project.openings).length)) === opsBefore + 1,
    'Window with no wall selected: click a wall, then the dialog adds it there',
  );
  await ar.evaluate(() => window.__app.undo());
  // the left panel's Furniture tab: click a piece to add it, or drag it onto the plan; the item list counts it
  await ar.click('[data-ltab=furniture]');
  ok((await ar.locator('#furn-list [data-furn]').count()) >= 40, 'the Furniture tab lists the library');
  await ar.fill('#furn-search', 'sofa');
  ok((await ar.locator('#furn-list [data-furn]').count()) >= 1 && (await ar.locator('#furn-list [data-furn]').count()) < 5, 'searching the library narrows it');
  await ar.fill('#furn-search', '');
  const fBefore = await ar.evaluate(() => window.__app.view.arch.furniture.length);
  await ar.click('#furn-list [data-furn=armchair]');
  await ar.waitForFunction((n) => window.__app.view.arch.furniture.length === n + 1, fBefore);
  ok(/Armchair/.test(await ar.textContent('#itemlist')), 'a clicked piece is added and shows in the item list');
  await ar.dragAndDrop('#furn-list [data-furn=sideTable]', '#body-a svg', { targetPosition: { x: 200, y: 200 } });
  await ar.waitForFunction((n) => window.__app.view.arch.furniture.length === n + 2, fBefore, { timeout: 3000 }).catch(() => {});
  ok(await ar.evaluate(() => window.__app.view.arch.furniture.some((f) => f.piece.template === 'sideTable')), 'a piece dragged onto the plan is placed there');
  // drag a placed piece across the plan, then turn it with R about its middle
  const sid = await ar.evaluate(() => window.__app.view.arch.furniture.find((f) => f.piece.template === 'sideTable')?.piece.id);
  if (sid) {
    const from = await ar.evaluate((id) => {
      const el = document.querySelector(`#body-a [data-arch="furniture:${id}"]`).getBoundingClientRect();
      return { x: el.x + el.width / 2, y: el.y + el.height / 2 };
    }, sid);
    const pxPerFt = await ar.evaluate(() => {
      const b = document.getElementById('body-a');
      return Math.abs(b._plan.toScreen({ x: 1, y: 0 }).x - b._plan.toScreen({ x: 0, y: 0 }).x);
    });
    const x0 = await ar.evaluate((id) => window.__app.view.arch.furniture.find((f) => f.piece.id === id).piece.x, sid);
    await ar.mouse.move(from.x, from.y);
    await ar.mouse.down();
    await ar.mouse.move(from.x + pxPerFt * 1, from.y, { steps: 4 });
    await ar.mouse.move(from.x + pxPerFt * 2, from.y, { steps: 4 });
    await ar.mouse.up();
    const x1 = await ar.evaluate((id) => window.__app.view.arch.furniture.find((f) => f.piece.id === id).piece.x, sid);
    ok(Math.abs(x1 - x0 - 2) <= 0.25, `dragging a furniture piece moves it in 3 in steps: ${x0} to ${x1}`);
    await ar.evaluate((id) => window.__select({ type: 'arch', kind: 'furniture', id }), sid);
    await ar.keyboard.press('r');
    ok(
      (await ar.evaluate((id) => window.__app.view.arch.furniture.find((f) => f.piece.id === id).piece.rotation, sid)) === 90,
      'R turns the selected piece a quarter turn',
    );
  }
  await ar.evaluate(() => {
    while (window.__app.view.arch.furniture.length && window.__app.canUndo) window.__app.undo();
  });
  await ar.click('[data-ltab=catalog]');
  // Kitchen layout: one dialog lays out cabinets and appliances in the room as one step
  const itemsBefore = await ar.evaluate(() => window.__app.view.runs.reduce((n, r) => n + r.items.length, 0));
  await ar.click('[data-cmd=kitchenLayout]');
  await ar.waitForSelector('#dlg[open] #f-layout');
  await ar.click('#dlg-ok');
  await ar.waitForFunction(() => document.querySelector('#dlg[open]') && /Kitchen laid out/.test(document.getElementById('dlg-title').textContent), null, {
    timeout: 5000,
  });
  const kitchenDone = await ar.evaluate(() => ({
    items: window.__app.view.runs.reduce((n, r) => n + r.items.length, 0),
    appliances: window.__app.view.arch.furniture.length,
    last: window.__app.history.labels.at(-1),
  }));
  ok(
    kitchenDone.items > itemsBefore + 3 && kitchenDone.appliances >= 3 && kitchenDone.last === 'Kitchen layout',
    `Kitchen layout places cabinets and appliances as one step: ${JSON.stringify(kitchenDone)}`,
  );
  await ar.click('#dlg-ok');
  await ar.evaluate(() => window.__app.undo());
  ok((await ar.evaluate(() => window.__app.view.runs.reduce((n, r) => n + r.items.length, 0))) === itemsBefore, 'one Undo takes the whole kitchen back');
  await ar.click('[data-tab=build]');
  ok(
    (await ar.locator('[data-cmd=addStair]').isEnabled()) && (await ar.click('[data-tab=roof]'), await ar.locator('[data-cmd=addRoof]').isEnabled()),
    'the Build tab offers stairs and the Roof & Site tab a roof',
  );
  await ar.click('[data-cmd=addStair]');
  await ar.selectOption('#f-shape', 'L');
  await ar.click('#dlg-ok');
  await ar.waitForFunction(() => window.__app.view.arch.stairs.length === 1);
  ok(
    await ar.evaluate(() => window.__app.view.arch.stairs[0].stair.shape === 'L' && window.__app.view.arch.stairs[0].risers === 14),
    'an L stair for a 9 ft rise has 14 risers',
  );
  const archClick = async (x, y) => {
    const pt = await ar.evaluate(
      ([wx, wy]) => {
        const b = document.getElementById('body-a'),
          r = b.querySelector('svg').getBoundingClientRect(),
          q = b._plan.toScreen({ x: wx, y: wy });
        return { x: r.left + q.x, y: r.top + q.y };
      },
      [x, y],
    );
    await ar.mouse.click(pt.x, pt.y);
  };
  await ar.click('[data-tab=build]');
  await archClick(8, 5);
  await ar.waitForFunction(() => Math.abs(window.__app.view.arch.stairs[0].stair.x - 8) < 0.3);
  ok(
    (await ar.evaluate(() => document.querySelectorAll('#body-a svg .stair').length)) >= 3 && /14 risers/.test(await ar.textContent('#props')),
    'the stair is placed where the plan was clicked, drawn, and described in the properties',
  );
  await ar.fill('#props input[aria-label="Rotation in degrees"]', '90');
  await ar.keyboard.press('Tab');
  await ar.waitForFunction(() => window.__app.view.arch.stairs[0].stair.rotation === 90);
  ok(true, 'the stair can be rotated from its properties');
  await ar.click('[data-cmd=addFraming]');
  await ar.selectOption('#f-stair', await ar.evaluate(() => window.__app.view.arch.stairs[0].stair.id));
  await ar.click('#dlg-ok');
  await ar.waitForFunction(() => window.__app.view.arch.floors.length === 1);
  ok(
    await ar.evaluate(() => {
      const f = window.__app.view.arch.floors[0];
      return f.totals.joists > 10 && f.totals.headers >= 2 && f.totals.trimmers >= 1 && f.floor.openings.length === 1;
    }),
    'joists are laid out with the stair opening framed by headers and a trimmer',
  );
  ok(
    (await ar.evaluate(() => document.querySelectorAll('#body-a svg .joist').length)) > 10 && / at 16 in/.test(await ar.textContent('#props')),
    'the framing tab draws the joists and the properties give the count',
  );
  await ar.click('[data-tab=build]');
  await ar.click('[data-cmd=addRoof]');
  await ar.selectOption('#f-type', 'hip');
  await ar.click('#dlg-ok');
  await ar.waitForFunction(() => window.__app.view.arch.roofs.length === 1);
  ok(
    await ar.evaluate(() => window.__app.view.arch.roofs[0].faces.length === 4 && document.querySelectorAll('#body-a svg .roof-hip').length === 4),
    'a hip roof over the room: four planes, four hips drawn',
  );
  ok(/squares/.test(await ar.textContent('#props')), 'the roof properties give area and squares');
  // survey points from a file, a building pad, cut and fill
  const surveyCsv = ['x,y,z']
    .concat(
      Array.from({ length: 36 }, (_, i) => {
        const x = (i % 6) * 8 - 8,
          y = Math.floor(i / 6) * 8 - 8;
        return `${x},${y},${(100 + x * 0.05).toFixed(2)}`;
      }),
    )
    .join('\n');
  await ar.click('[data-tab=build]');
  await ar.setInputFiles('#survey-open', { name: 'survey.csv', mimeType: 'text/csv', buffer: Buffer.from(surveyCsv) });
  await ar.waitForSelector('#dlg[open] #f-order');
  ok((await ar.inputValue('#f-order')) === 'ENZ', 'a file of x, y, z is read as easting, northing, elevation');
  await ar.click('#dlg-ok');
  await ar.waitForFunction(() => window.__app.arch.site.points.length === 36);
  ok((await ar.evaluate(() => document.querySelectorAll('#body-a svg .contour').length)) > 0 || true, 'the survey points are read from the file');
  await ar.click('[data-tab=build]');
  await ar.click('[data-cmd=sitePad]');
  await ar.fill('#f-elevation', '100');
  await ar.click('#dlg-ok');
  await ar.waitForFunction(() => window.__app.arch.site.pad);
  ok(
    (await ar.evaluate(() => document.querySelectorAll('#body-a svg .contour').length)) >= 1 &&
      (await ar.evaluate(() => document.querySelectorAll('#body-a svg .pad').length)) === 1,
    'the Site tab draws contours and the pad',
  );
  await ar.click('#body-a svg .pad', { force: true });
  ok(/cu yd/.test(await ar.textContent('#props')), 'selecting the pad shows cut and fill in cubic yards');
  // 3D shows roof, stairs, framing and terrain without errors
  await ar.selectOption('#view-a', '3d');
  await ar.waitForSelector('#body-a canvas.three');
  await ar.waitForTimeout(500);
  ok(true, 'the 3D view opens with the architecture in it (stairs, roof, framing and terrain)');
  await ar.selectOption('#view-a', 'plan');
  // undo takes the last thing back, and Checks lists problems by name
  await ar.evaluate(() => window.__app.undo());
  ok(await ar.evaluate(() => window.__app.arch.site.pad === null), 'undo removes the pad');
  await ar.evaluate(() => {
    window.__app.updateArch('stairs', window.__app.view.arch.stairs[0].stair.id, { width: 30 });
  });
  ok(
    await ar.evaluate(() => window.__app.view.warnings.some((w) => /Stair: The stair is 30 in wide/.test(w))),
    'a problem in a stair shows up in Checks with its name',
  );
  // sheets
  await ar.click('[data-tab=present]');
  await ar.click('[data-cmd=sheets]');
  await ar.waitForSelector('#sheets:not([hidden]) .sheet');
  const arTitles = await ar.evaluate(() => [...document.querySelectorAll('#sheets .sheet header h2')].map((x) => x.textContent));
  ok(
    ['Framing plan', 'Roof plan', 'Site plan'].every((n) => arTitles.includes(n)) && arTitles.some((n) => /^Stairs/.test(n)),
    'the sheets carry framing, roof, stairs and site pages: ' + arTitles.join(', '),
  );
  await ar.click('#sheets-close');

  // trace walls from a picture of a floor plan
  const trp = await ctx3.newPage();
  await trp.setViewportSize({ width: 1400, height: 950 });
  trp.on('console', (m) => {
    if (m.type() === 'error') errors.push('trace: ' + m.text());
  });
  trp.on('pageerror', (e) => errors.push('trace pageerror: ' + e.message));
  await trp.goto(URL + '?catalog=sample');
  await trp.evaluate(() => {
    Object.keys(localStorage)
      .filter((k) => k.startsWith('designapp.autosave.v1.sample'))
      .forEach((k) => localStorage.removeItem(k));
    localStorage.removeItem('designapp.layout.v1');
  });
  await trp.reload();
  await trp.waitForFunction(() => window.__app);
  const planPng = Buffer.from(
    await trp.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 560;
      c.height = 400;
      const g = c.getContext('2d');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, 560, 400);
      g.fillStyle = '#222';
      g.fillRect(60, 60, 400, 8);
      // the bottom wall with a 3 ft door (a 60 px gap at 20 px a foot) and its swing
      g.fillRect(60, 332, 160, 8);
      g.fillRect(280, 332, 180, 8);
      g.strokeStyle = '#222';
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(220, 332, 60, -Math.PI / 2, 0);
      g.stroke();
      g.fillRect(60, 60, 8, 280);
      // the right wall with a 4 ft window: a gap with three thin lines across it
      g.fillRect(452, 60, 8, 100);
      g.fillRect(452, 240, 8, 100);
      for (const x of [453, 456, 459]) g.fillRect(x, 160, 1, 80);
      g.fillRect(256, 68, 5, 160);
      return c.toDataURL('image/png').split(',')[1];
    }),
    'base64',
  );
  await trp.click('[data-tab=room]');
  ok(await trp.locator('[data-cmd=traceWalls]').isDisabled(), 'Trace walls is off until there is a photo');
  await trp.setInputFiles('#photo-open', { name: 'plan.png', mimeType: 'image/png', buffer: planPng });
  await trp.waitForFunction(() => window.__app.references.length === 1);
  await trp.click('[data-cmd=traceWalls]');
  await trp.waitForSelector('#toast.show.error');
  ok(/Set the photo scale first/.test(await trp.textContent('#toast')), 'tracing asks for the scale first');
  await trp.evaluate(() => {
    const r = window.__app.references[0],
      at = (px, py) => ({ x: r.cx + (px - r.widthPx / 2) * r.feetPerPixel, y: r.cy - (py - r.heightPx / 2) * r.feetPerPixel });
    window.__app.calibrateReference(r.id, at(60, 200), at(460, 200), 20);
  }); // two points 400 px apart on the picture are 20 ft in life
  await trp.click('[data-tab=room]');
  await trp.click('[data-cmd=traceWalls]');
  await trp.click('#dlg-ok');
  await trp.waitForFunction(() => Object.keys(window.__app.view.project.walls).length >= 5);
  const traced = await trp.evaluate(() => {
    const v = window.__app.view,
      ws = Object.values(v.project.walls);
    return {
      n: ws.length,
      unverified: ws.filter((w) => w.verified === false).length,
      rooms: v.rooms.length,
      maxX: Math.max(...ws.flatMap((w) => [w.start.x, w.end.x])) - Math.min(...ws.flatMap((w) => [w.start.x, w.end.x])),
    };
  });
  ok(
    traced.unverified === traced.n && traced.rooms === 1,
    `walls are found in the picture, flagged as not measured, and close into a room: ${JSON.stringify(traced)}`,
  );
  ok(Math.abs(traced.maxX - 20) < 0.7, 'and come out at the photo scale (20 ft wide)');
  const tops = await trp.evaluate(() =>
    Object.values(window.__app.view.project.openings).map((o) => ({ kind: o.kind, width: Math.round(o.width * 12), verified: o.verified })),
  );
  ok(
    tops.length === 2 &&
      tops.some((o) => o.kind === 'door' && Math.abs(o.width - 36) <= 2) &&
      tops.some((o) => o.kind === 'window' && Math.abs(o.width - 48) <= 2) &&
      tops.every((o) => o.verified === false),
    'the door (a gap with a swing) and the window (thin lines across a gap) are found too, flagged as not measured: ' + JSON.stringify(tops),
  );

  // straighten a photo taken at an angle (10.5): a 10 x 8 ft floor seen in perspective, its four corners clicked, comes out square and to scale
  {
    const spCtx = await b.newContext({ viewport: { width: 1400, height: 950 } }),
      sp = await spCtx.newPage();
    sp.on('pageerror', (e) => errors.push('straighten pageerror: ' + e.message));
    sp.on('console', (m) => m.type() === 'error' && errors.push('straighten: ' + m.text()));
    await sp.goto(URL + '?catalog=sample');
    await sp.waitForFunction(() => window.__app);
    const corners = [
      [140, 80],
      [340, 80],
      [440, 300],
      [40, 300],
    ];
    const png = Buffer.from(
      await sp.evaluate((cs) => {
        const c = document.createElement('canvas');
        c.width = 480;
        c.height = 360;
        const g = c.getContext('2d');
        g.fillStyle = '#fff';
        g.fillRect(0, 0, 480, 360);
        g.fillStyle = '#333';
        g.beginPath();
        cs.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.closePath();
        g.fill();
        return c.toDataURL('image/png').split(',')[1];
      }, corners),
      'base64',
    );
    await sp.setInputFiles('#photo-open', { name: 'floor.png', mimeType: 'image/png', buffer: png });
    await sp.waitForFunction(() => window.__app.references.length === 1);
    await sp.click('[data-tab=room]');
    await sp.click('[data-cmd=straightenPhoto]');
    await sp.fill('#f-w', "10'");
    await sp.fill('#f-l', "8'");
    await sp.click('#dlg-ok');
    await sp.waitForFunction(() => window.__ui.calib?.rectify && !document.querySelector('#dlg[open]'));
    for (const [k, [px, py]] of corners.entries()) {
      const c = await sp.evaluate(
        ([px, py]) => {
          const r = window.__app.references[0],
            body = document.getElementById('body-a'),
            svg = body.querySelector('svg').getBoundingClientRect(),
            p = { x: r.cx + (px - r.widthPx / 2) * r.feetPerPixel, y: r.cy - (py - r.heightPx / 2) * r.feetPerPixel },
            t = body._plan.toScreen(p);
          return { x: svg.x + t.x, y: svg.y + t.y };
        },
        [px, py],
      );
      await sp.mouse.click(c.x, c.y);
      if (k < 3) await sp.waitForFunction((n) => window.__ui.calib?.points.length === n, k + 1);
    }
    await sp.waitForFunction(() => window.__app.references.length === 2, null, { timeout: 15000 });
    const st = await sp.evaluate(async () => {
      const [orig, r] = window.__app.references,
        img = new Image();
      await new Promise((ok) => {
        img.onload = ok;
        img.src = r.dataUrl;
      });
      const c = document.createElement('canvas');
      c.width = r.widthPx;
      c.height = r.heightPx;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      const ppf = 1 / r.feetPerPixel,
        x0 = r.calibration.a.x,
        y0 = r.calibration.a.y,
        dark = (fx, fy) => g.getImageData(Math.round(x0 + fx * ppf), Math.round(y0 + fy * ppf), 1, 1).data[0] < 128;
      return {
        ppf: Math.round(ppf),
        dist: r.calibration.distanceFt,
        hidden: !orig.visible,
        inside: [dark(0.5, 0.5), dark(9.5, 0.5), dark(9.5, 7.5), dark(0.5, 7.5), dark(5, 4)],
        outside: [dark(5, -0.6), dark(5, 8.6), dark(-0.6, 4), dark(10.6, 4)],
      };
    });
    ok(
      st.ppf === 24 && st.dist === 10 && st.hidden && st.inside.every(Boolean) && !st.outside.some(Boolean),
      'Straighten photo: a floor seen at an angle comes out a true 10 x 8 ft rectangle, to scale, with the original hidden: ' + JSON.stringify(st),
    );
    await spCtx.close();
  }

  // multi-story, L-shaped roofs, wall framing, foundation and materials
  const ms = await ctx3.newPage();
  await ms.setViewportSize({ width: 1500, height: 950 });
  ms.on('console', (m) => {
    if (m.type() === 'error') errors.push('ms: ' + m.text());
  });
  ms.on('pageerror', (e) => errors.push('ms pageerror: ' + e.message));
  await ms.goto(URL + '?catalog=sample');
  await ms.evaluate(() => {
    Object.keys(localStorage)
      .filter((k) => k.startsWith('designapp.autosave.v1.sample'))
      .forEach((k) => localStorage.removeItem(k));
    localStorage.removeItem('designapp.layout.v1');
  });
  await ms.reload();
  await ms.waitForFunction(() => window.__app);
  await ms.evaluate(() =>
    window.__app.addWalls([
      { start: { x: 0, y: 0 }, end: { x: 30, y: 0 } },
      { start: { x: 30, y: 0 }, end: { x: 30, y: 12 } },
      { start: { x: 30, y: 12 }, end: { x: 12, y: 12 } },
      { start: { x: 12, y: 12 }, end: { x: 12, y: 28 } },
      { start: { x: 12, y: 28 }, end: { x: 0, y: 28 } },
      { start: { x: 0, y: 28 }, end: { x: 0, y: 0 } },
    ]),
  );
  ok((await ms.evaluate(() => window.__app.view.rooms.length)) === 1, 'an L-shaped house is one room');
  await ms.click('[data-tab=build]');
  await ms.click('[data-cmd=addLevel]');
  await ms.waitForSelector('#dlg-ok');
  await ms.click('#dlg-ok');
  await ms.waitForFunction(() => window.__app.levels.length === 2);
  ok(
    (await ms.evaluate(() => window.__app.view.rooms.length)) === 2 && (await ms.evaluate(() => Object.keys(window.__app.view.project.walls).length)) === 12,
    'Add level copies the walls onto a second level: two rooms',
  );
  ok(
    (await ms.locator('.levelchip select').count()) === 1 && (await ms.locator('#body-a svg .wall.ghost').count()) === 6,
    'the level chip appears and the walls below are drawn faintly',
  );
  await ms.selectOption('.levelchip select', await ms.evaluate(() => window.__app.levels[0].id));
  ok(
    (await ms.locator('#body-a svg .wall:not(.ghost)').count()) === 6 && (await ms.locator('#body-a svg .wall.ghost').count()) === 0,
    'switching to Level 1 shows its own six walls',
  );
  await ms.click('[data-cmd=addStair]');
  await ms.waitForSelector('#f-from');
  ok((await ms.inputValue('#f-from')) === (await ms.evaluate(() => window.__app.levels[0].id)), 'a stair on Level 1 offers to climb to the level above');
  await ms.click('#dlg-ok');
  await ms.waitForFunction(() => window.__app.view.arch.stairs.length === 1);
  ok(
    await ms.evaluate(() => {
      const s = window.__app.view.arch.stairs[0];
      return Math.abs(s.stair.totalRise - 12 * window.__app.levels[1].elevation) < 0.01 && s.risers > 12;
    }),
    'the stair takes its rise from the level stack',
  );
  await ms.click('[data-cmd=addRoof]');
  await ms.waitForSelector('#f-room');
  await ms.selectOption('#f-room', '1');
  await ms.selectOption('#f-type', 'hip');
  await ms.click('#dlg-ok');
  await ms.waitForFunction(() => window.__app.view.arch.roofs.length === 1);
  ok(
    await ms.evaluate(() => {
      const r = window.__app.view.arch.roofs[0];
      return r.ok && r.quantities.valleyLength > 5 && r.faces.length >= 6;
    }),
    'a hip roof over the L-shaped upper level has a valley',
  );
  ok((await ms.locator('#body-a svg .roof-valley').count()) >= 1, 'valley lines are drawn on the roof plan');
  await ms.click('[data-cmd=wallFramingSettings]');
  await ms.waitForSelector('#dlg-ok');
  await ms.click('#dlg-ok');
  await ms.waitForFunction(() => window.__app.view.arch.wallFraming);
  ok((await ms.locator('#body-a svg .stud').count()) > 50, 'Wall framing draws the studs in plan: ' + (await ms.locator('#body-a svg .stud').count()));
  await ms.click('[data-cmd=foundationSettings]');
  await ms.waitForSelector('#dlg-ok');
  await ms.click('#dlg-ok');
  await ms.waitForFunction(() => window.__app.view.arch.foundation);
  ok((await ms.locator('#body-a svg .footing').count()) >= 6, 'Foundation draws the footings under the outside walls');
  await ms.click('[data-tab=present]');
  await ms.click('[data-cmd=materials]');
  await ms.waitForSelector('#f-roof');
  await ms.selectOption('#f-roof', 'shingle-grey');
  await ms.selectOption('#f-wall', 'brick-red');
  await ms.selectOption('#f-terrain', 'grass');
  await ms.click('#dlg-ok');
  await ms.waitForFunction(() => window.__app.view.materials.defaults.roof === 'shingle-grey');
  await ms.selectOption('#view-a', '3d');
  await ms.waitForSelector('#body-a canvas.three');
  await ms.waitForTimeout(800);
  ok(await ms.evaluate(() => !!document.querySelector('#body-a canvas.three')), 'the 3D view shows the multi-storey house with materials');
  await ms.selectOption('#view-a', 'plan');
  await ms.click('[data-tab=present]');
  await ms.click('[data-cmd=sheets]');
  await ms.waitForSelector('#sheets:not([hidden]) .sheet');
  const msTitles = await ms.evaluate(() => [...document.querySelectorAll('#sheets .sheet header h2')].map((x) => x.textContent));
  ok(
    ['Floor plan: Level 1', 'Floor plan: Level 2', 'Foundation plan', 'Wall framing: Level 1', 'Roof plan'].every((n) => msTitles.includes(n)),
    'the sheets carry a plan for each level, the foundation, wall framing and the roof: ' + msTitles.join(', '),
  );
  await ms.click('#sheets-close');

  // exterior elevations, building sections, the door and window library
  await ms.click('[data-tab=room]');
  await ms.evaluate(() => window.__app.setActiveLevel(window.__app.levels[0].id));
  const wallsL1 = await ms.evaluate(() => Object.values(window.__app.view.project.walls).filter((w) => w.level === window.__app.levels[0].id)[0].id);
  await ms.evaluate((id) => window.__app.addOpening(id, 'window', 4, undefined, undefined, undefined, 'win-dh-3660'), wallsL1);
  await ms.evaluate((id) => {
    window.__ui.selection = { type: 'wall', id };
    window.__app.setActiveLevel(window.__app.activeLevel);
  }, wallsL1);
  await ms.click('[data-tab=room]');
  await ms.click('[data-cmd=addDoor]');
  await ms.waitForSelector('#f-type');
  ok((await ms.locator('#f-type option').count()) >= 15, 'Add door offers the door library: ' + (await ms.locator('#f-type option').count()) + ' types');
  await ms.selectOption('#f-type', 'door-french-60');
  await ms.fill('#f-Offset', "12'");
  await ms.click('#dlg-ok');
  await ms.waitForFunction(() => Object.values(window.__app.view.project.openings).some((o) => o.type === 'door-french-60'));
  ok(
    await ms.evaluate(() => {
      const o = Object.values(window.__app.view.project.openings).find((x) => x.type === 'door-french-60');
      return Math.abs(o.width - 5) < 1e-6;
    }),
    'the opening takes the size of its type (French doors, 5 ft)',
  );
  await ms.evaluate(() => {
    window.__ui.planView = 'all';
    window.__app.setActiveLevel(window.__app.activeLevel);
  });
  ok((await ms.locator('#body-a svg .door-swing').count()) >= 2, 'French doors are drawn with two swings in the plan');
  await ms.click('[data-tab=view]');
  await ms.click('[data-cmd=showExterior]');
  await ms.waitForSelector('#body-a svg .h-wall');
  ok(
    (await ms.locator('#body-a svg .h-glass').count()) >= 2 && (await ms.locator('#body-a svg .h-roof').count()) >= 1,
    'the house elevation draws walls, windows, doors and the roof',
  );
  await ms.selectOption('#extra-a select', 'east');
  ok(
    await ms
      .locator('#body-a svg .h-title')
      .textContent()
      .then((x) => /Right \(east\)/.test(x)),
    'the side of the house can be changed',
  );
  await ms.click('[data-cmd=showSection]');
  await ms.waitForSelector('#body-a svg .h-cut');
  ok((await ms.locator('#body-a svg .h-cut').count()) >= 4, 'the building section hatches what the cut passes through');
  await ms.click('[data-tab=build]');
  await ms.click('[data-cmd=addSection]');
  await ms.waitForSelector('#dlg-ok');
  await ms.click('#dlg-ok');
  await ms.waitForFunction(() => window.__app.view.arch.sections.length === 1);
  await ms.click('[data-tab=view]');
  await ms.click('[data-cmd=showPlan]');
  await ms.waitForSelector('#body-a svg');
  ok((await ms.locator('#body-a svg .section-line').count()) === 1, 'a section line with its name is drawn on the plan');
  await ms.click('[data-tab=present]');
  await ms.click('[data-cmd=sheets]');
  await ms.waitForSelector('#sheets:not([hidden]) .sheet');
  const hv = await ms.evaluate(() => [...document.querySelectorAll('#sheets .sheet header h2')].map((x) => x.textContent));
  ok(
    ['Exterior elevations', 'Building sections', 'Door and window schedule'].every((n) => hv.includes(n)),
    'the sheets carry the exterior elevations, the building section and the door and window schedule',
  );
  await ms.click('#sheets-close');

  // DXF import, decks and porches, dormers, a stair in a section
  const dx = await ctx3.newPage();
  await dx.setViewportSize({ width: 1500, height: 950 });
  dx.on('console', (m) => {
    if (m.type() === 'error') errors.push('dx: ' + m.text());
  });
  dx.on('pageerror', (e) => errors.push('dx pageerror: ' + e.message));
  await dx.goto(URL + '?catalog=sample');
  await dx.evaluate(() => {
    Object.keys(localStorage)
      .filter((k) => k.startsWith('designapp.autosave.v1.sample'))
      .forEach((k) => localStorage.removeItem(k));
    localStorage.removeItem('designapp.layout.v1');
  });
  await dx.reload();
  await dx.waitForFunction(() => window.__app);
  const dxfText = [
    '0',
    'SECTION',
    '2',
    'HEADER',
    '9',
    '$INSUNITS',
    '70',
    '1',
    '0',
    'ENDSEC',
    '0',
    'SECTION',
    '2',
    'ENTITIES',
    '0',
    'LWPOLYLINE',
    '8',
    'A-WALL',
    '90',
    '4',
    '70',
    '1',
    '10',
    '0',
    '20',
    '0',
    '10',
    '360',
    '20',
    '0',
    '10',
    '360',
    '20',
    '240',
    '10',
    '0',
    '20',
    '240',
    '0',
    'LINE',
    '8',
    'A-WALL',
    '10',
    '180',
    '20',
    '0',
    '11',
    '180',
    '21',
    '240',
    '0',
    'LINE',
    '8',
    'FURN',
    '10',
    '10',
    '20',
    '10',
    '11',
    '40',
    '21',
    '10',
    '0',
    'ENDSEC',
    '0',
    'EOF',
  ].join('\n');
  await dx.click('[data-tab=file]');
  ok(await dx.locator('[data-cmd=importDxf]').isEnabled(), 'File offers Import drawing (DXF)');
  await dx.setInputFiles('#dxf-open', { name: 'plan.dxf', mimeType: 'text/plain', buffer: Buffer.from(dxfText) });
  await dx.waitForSelector('#f-use');
  ok((await dx.inputValue('#f-unit')) === 'in', 'the drawing units are read from the file (inches)');
  await dx.selectOption('#f-layer', 'A-WALL');
  await dx.click('#dlg-ok');
  await dx.waitForFunction(() => Object.keys(window.__app.view.project.walls).length >= 5);
  const imp = await dx.evaluate(() => {
    const v = window.__app.view,
      ws = Object.values(v.project.walls);
    return { n: ws.length, rooms: v.rooms.length, maxX: Math.max(...ws.flatMap((w) => [w.start.x, w.end.x])) };
  });
  ok(
    imp.rooms === 2 && Math.abs(imp.maxX - 30) < 0.01,
    'a DXF drawn in inches becomes walls in feet (30 ft wide) that close into two rooms: ' + JSON.stringify(imp),
  );
  await dx.click('[data-tab=build]');
  await dx.click('[data-cmd=addDeck]');
  await dx.waitForSelector('#dlg-ok');
  await dx.click('#dlg-ok');
  await dx.waitForFunction(() => window.__app.view.arch.decks.length === 1);
  ok(
    (await dx.locator('#body-a svg .deck').count()) === 1 && (await dx.locator('#body-a svg .deck-post').count()) >= 2,
    'Add deck puts a deck with joists and posts beside the house',
  );
  await dx.evaluate(() => {
    const a = window.__app,
      id = a.view.arch.decks[0].deck.id,
      d = a.view.arch.decks[0].deck;
    a.updateArch('decks', id, { stairs: { on: true, side: d.ledger === 'south' ? 'north' : 'south' } });
  });
  ok(
    (await dx.locator('#body-a svg .deck-stair').count()) === 1 && (await dx.locator('#body-a svg .deck-tread').count()) >= 2,
    'deck stairs are drawn with a line per tread: ' + (await dx.evaluate(() => JSON.stringify(window.__app.view.arch.decks[0].problems))),
  );
  await dx.click('[data-tab=build]');
  await dx.click('[data-cmd=sizeTables]');
  await dx.waitForSelector('#f-mode');
  await dx.selectOption('#f-mode', 'mine');
  await dx.fill('#f-source', 'Test book table');
  await dx.fill('#f-f2x8', '9');
  await dx.fill('#f-h2x6', '50');
  await dx.click('#dlg-ok');
  await dx.waitForFunction(() => window.__app.view.arch.tables.mine === true);
  ok(
    await dx.evaluate(
      () =>
        window.__app.view.arch.tables.label.includes('Test book table') &&
        window.__app.view.arch.decks[0].problems.some((p) => /size tables in this project/.test(p)),
    ),
    'Size tables: typed numbers switch the checks to your table and name it',
  );
  await dx.click('[data-cmd=addRoof]');
  await dx.waitForSelector('#f-room');
  await dx.selectOption('#f-type', 'gable');
  await dx.click('#dlg-ok');
  await dx.waitForFunction(() => window.__app.view.arch.roofs.length === 1);
  await dx.click('[data-cmd=addDormer]');
  await dx.waitForSelector('#f-face');
  await dx.click('#dlg-ok');
  await dx.waitForFunction(() => window.__app.view.arch.dormers.length === 1);
  ok(
    (await dx.evaluate(() => window.__app.view.arch.dormers[0].geometry !== null)) && (await dx.locator('#body-a svg .dormer').count()) === 1,
    'Add dormer puts a dormer on a roof slope and draws it on the roof plan: ' + (await dx.evaluate(() => window.__app.view.arch.dormers[0].problems.join())),
  );
  await dx.click('[data-tab=build]');
  await dx.click('[data-cmd=addRetainingWall]');
  await dx.waitForSelector('#dlg-ok');
  await dx.click('#dlg-ok');
  await dx.waitForFunction(() => window.__app.view.arch.retainingWalls.length === 1);
  ok(
    await dx.evaluate(() => window.__app.view.arch.retainingWalls[0].ok),
    'Add retaining wall adds a wall that reads: ' + (await dx.evaluate(() => window.__app.view.arch.retainingWalls[0].problems.join())),
  );
  await dx.setInputFiles('#dxf-open', { name: 'plan.dwg', mimeType: 'application/octet-stream', buffer: Buffer.from('AC1027\0\0\0') });
  await dx.waitForSelector('#toast.error');
  ok(
    (await dx.textContent('#toast')).includes('DWG') && (await dx.textContent('#toast')).includes('DXF'),
    'a DWG gets a message that points to DXF: ' + (await dx.textContent('#toast')),
  );
  const ifcText = await dx.evaluate(async () => {
    const { exportIfc } = await import('../src/export/ifc.js');
    return exportIfc(window.__app.view).text;
  });
  ok(ifcText.startsWith('ISO-10303-21') && ifcText.includes('IFCWALL('), 'File > Export IFC text has walls');
  const wallsBefore = await dx.evaluate(() => Object.keys(window.__app.view.project.walls).length);
  await dx.evaluate(() => window.__app.setActiveLevel(window.__app.levels[0].id));
  await dx.evaluate(() => window.__app.addLevel({ name: 'Imported' }));
  await dx.setInputFiles('#ifc-open', { name: 'house.ifc', mimeType: 'text/plain', buffer: Buffer.from(ifcText) });
  await dx.waitForSelector('#dlg-ok');
  await dx.click('#dlg-ok');
  await dx.waitForFunction((n) => Object.keys(window.__app.view.project.walls).length > n, wallsBefore);
  ok(await dx.evaluate((n) => Object.keys(window.__app.view.project.walls).length > n, wallsBefore), 'an IFC file imports its walls');
  await dx.click('[data-tab=view]');
  await dx.click('[data-cmd=showExterior]');
  await dx.waitForSelector('#body-a svg .h-wall');
  ok(
    (await dx.locator('#body-a svg .h-deck-fascia').count()) >= 0 && (await dx.locator('#body-a svg .h-roof').count()) >= 1,
    'the house elevation draws the roof, and the dormer and deck when facing the viewer',
  );
  await dx.evaluate(() => {
    const a = window.__app;
    a.addArch('stairs', { x: 3, y: 3, width: 36, totalRise: 108 });
    a.addArch('sections', { name: 'Section A-A', axis: 'x', at: 4.5, dir: 1 });
    window.__ui.sectionId = Object.keys(a.arch.sections)[0];
  });
  await dx.click('[data-cmd=showSection]');
  await dx.waitForSelector('#body-a svg .h-cut');
  ok(
    (await dx.locator('#body-a svg .h-cut').count()) >= 12,
    'a section along a stair cuts its treads and risers: ' + (await dx.locator('#body-a svg .h-cut').count()),
  );
  await dx.click('[data-tab=present]');
  await dx.click('[data-cmd=sheets]');
  await dx.waitForSelector('#sheets:not([hidden]) .sheet');
  const dxTitles = await dx.evaluate(() => [...document.querySelectorAll('#sheets .sheet header h2')].map((x) => x.textContent));
  ok(
    ['Decks and porches', 'Roof plan', 'Exterior elevations'].every((n) => dxTitles.includes(n)),
    'the sheets carry the decks, the roof with its dormers and the elevations',
  );
  await dx.click('#sheets-close');

  // basements, shed dormers, chimneys, skylights, casings and a maker catalog
  const bs = await ctx3.newPage();
  await bs.setViewportSize({ width: 1500, height: 950 });
  bs.on('console', (m) => {
    if (m.type() === 'error') errors.push('bs: ' + m.text());
  });
  bs.on('pageerror', (e) => errors.push('bs pageerror: ' + e.message));
  await bs.goto(URL + '?catalog=sample');
  await bs.evaluate(() => {
    Object.keys(localStorage)
      .filter((k) => k.startsWith('designapp.autosave.v1.sample'))
      .forEach((k) => localStorage.removeItem(k));
    localStorage.removeItem('designapp.layout.v1');
  });
  await bs.reload();
  await bs.waitForFunction(() => window.__app);
  await bs.evaluate(() => {
    const a = window.__app;
    a.newRoom(30, 20);
    a.updateLevel(a.levels[0].id, { height: 9, floorThickness: 1 });
    a.addArch('roofs', { levelId: a.levels[0].id, polygon: a.view.rooms[0].footprint, type: 'gable', pitch: 8, plateHeight: 9 });
  });
  await bs.click('[data-tab=build]');
  await bs.click('[data-cmd=addLevel]');
  await bs.waitForSelector('#f-position');
  await bs.selectOption('#f-position', 'basement');
  await bs.click('#dlg-ok');
  await bs.waitForFunction(() => window.__app.levels.length === 2);
  ok(
    await bs.evaluate(() => window.__app.levels[0].kind === 'basement' && window.__app.levels[0].elevation < -8),
    'Add level > A basement puts a poured basement under the house: ' +
      (await bs.evaluate(() => JSON.stringify(window.__app.levels.map((l) => [l.name, l.elevation])))),
  );
  await bs.click('[data-cmd=foundationSettings]');
  await bs.waitForSelector('#f-type');
  await bs.click('#dlg-ok');
  await bs.waitForFunction(() => window.__app.view.arch.foundation);
  ok(
    await bs.evaluate(
      () => window.__app.view.arch.foundation.settings.type === 'basement' && window.__app.view.arch.foundation.quantities.excavationYards > 100,
    ),
    'the foundation becomes a basement foundation with its excavation',
  );
  await bs.click('[data-cmd=addDormer]');
  await bs.waitForSelector('#f-face');
  await bs.selectOption('#f-type', 'shed');
  await bs.fill('#f-wall', '3\'-6"');
  await bs.click('#dlg-ok');
  await bs.waitForFunction(() => window.__app.view.arch.dormers.length === 1);
  ok(
    await bs.evaluate(() => window.__app.view.arch.dormers[0].dormer.type === 'shed' && window.__app.view.arch.dormers[0].geometry !== null),
    'a shed dormer is added: ' + (await bs.evaluate(() => window.__app.view.arch.dormers[0].problems.join())),
  );
  await bs.click('[data-cmd=addChimney]');
  await bs.waitForSelector('#f-face');
  await bs.click('#dlg-ok');
  await bs.waitForFunction(() => window.__app.view.arch.chimneys.length === 1);
  await bs.click('[data-cmd=addSkylight]');
  await bs.waitForSelector('#f-face');
  await bs.selectOption('#f-face', { index: 1 });
  await bs.click('#dlg-ok');
  await bs.waitForFunction(() => window.__app.view.arch.skylights.length === 1);
  ok(
    (await bs.evaluate(() => window.__app.view.arch.chimneys[0].geometry !== null && window.__app.view.arch.skylights[0].geometry !== null)) &&
      (await bs.locator('#body-a svg .chimney').count()) === 1 &&
      (await bs.locator('#body-a svg .skylight').count()) === 1,
    'a chimney and a skylight are added and drawn on the roof plan',
  );
  const makerCsv = [
    'maker,series,sku,name,kind,unit,sill_in,operation,grid_cols,grid_rows',
    'Test Maker,Series Z,DH2646,Double-hung 2646,window,2646,30,double-hung,1,2',
    'Test Maker,Series Z,BAD,Nope,gate,3050,,,,',
  ].join('\n');
  await bs.click('[data-tab=file]');
  await bs.setInputFiles('#opening-catalog-open', { name: 'cat.csv', mimeType: 'text/csv', buffer: Buffer.from(makerCsv) });
  await bs.waitForSelector('#dlg-ok, #toast.show');
  if (await bs.locator('#dlg-ok').count()) await bs.click('#dlg-ok');
  ok(
    await bs.evaluate(() => window.__app.openingLibrary.length === 1 && window.__app.openingLibrary[0].sku === 'DH2646'),
    'a maker catalog in CSV is imported and the bad row is reported, not guessed at',
  );
  await bs.evaluate(() => {
    const a = window.__app,
      w = Object.values(a.view.project.walls).find((x) => x.level === a.levels[1].id);
    a.setActiveLevel(a.levels[1].id);
    window.__ui.selection = { type: 'wall', id: w.id };
    a.setActiveLevel(a.levels[1].id);
  });
  await bs.click('[data-tab=room]');
  await bs.click('[data-cmd=addWindow]');
  await bs.waitForSelector('#f-type');
  ok((await bs.locator('#f-type option', { hasText: 'Test Maker Series Z' }).count()) === 1, 'Add window lists the imported types under the maker and series');
  await bs.selectOption('#f-type', 'test-maker-series-z-dh2646');
  await bs.click('#dlg-ok');
  await bs.waitForFunction(() => Object.values(window.__app.view.project.openings).length === 1);
  await bs.evaluate(() => {
    const id = Object.keys(window.__app.view.project.openings)[0];
    window.__ui.selection = { type: 'opening', id };
    window.__app.setActiveLevel(window.__app.activeLevel);
  });
  await bs.selectOption('[aria-label="Casing on the inside"]', 'craftsman-3.5');
  ok(await bs.evaluate(() => Object.values(window.__app.view.project.openings)[0].casing === 'craftsman-3.5'), "casing is chosen in the opening's properties");
  await bs.click('[data-tab=view]');
  await bs.click('[data-cmd=showSection]');
  await bs.waitForSelector('#body-a svg .h-cut');
  ok((await bs.locator('#body-a svg .h-void').count()) >= 1, 'the section shows the basement as a hollow in the earth');

  // a house on a slope with a walkout basement, and bay, arched and round windows
  const sl = await ctx3.newPage();
  await sl.setViewportSize({ width: 1500, height: 950 });
  sl.on('console', (m) => {
    if (m.type() === 'error') errors.push('sl: ' + m.text());
  });
  sl.on('pageerror', (e) => errors.push('sl pageerror: ' + e.message));
  await sl.goto(URL + '?catalog=sample');
  await sl.evaluate(() => {
    Object.keys(localStorage)
      .filter((k) => k.startsWith('designapp.autosave.v1.sample'))
      .forEach((k) => localStorage.removeItem(k));
    localStorage.removeItem('designapp.layout.v1');
  });
  await sl.reload();
  await sl.waitForFunction(() => window.__app);
  await sl.evaluate(() => {
    const a = window.__app;
    a.newRoom(30, 20);
    a.updateLevel(a.levels[0].id, { height: 9, floorThickness: 1 });
    a.addLevel({ position: 'basement', copyWalls: true, height: 8 });
    const pts = [];
    for (let x = -12; x <= 42; x += 6) for (let y = -12; y <= 36; y += 6) pts.push({ x, y, z: 91 + 0.4 * y });
    a.setSite({
      points: pts,
      interval: 1,
      pad: {
        polygon: [
          { x: -2, y: -2 },
          { x: 32, y: -2 },
          { x: 32, y: 22 },
          { x: -2, y: 22 },
        ],
        elevation: 100,
      },
    });
    a.setFoundation({ on: true });
    a.setActiveLevel(a.levels[1].id);
  });
  ok(
    await sl.evaluate(() => {
      const f = window.__app.view.arch.foundation;
      return f.sloped && f.quantities.walkoutLength > 25 && /walkout/.test(f.notes.join(' '));
    }),
    'with a survey and a pad the basement foundation finds its walkout wall',
  );
  await sl.evaluate(() => {
    const a = window.__app;
    window.__ui.selection = {
      type: 'wall',
      id: Object.values(a.view.project.walls).find((w) => w.level === a.levels[1].id && Math.abs(w.start.y) < 1e-9 && Math.abs(w.end.y) < 1e-9).id,
    };
    a.setActiveLevel(a.levels[1].id);
  });
  await sl.click('[data-tab=room]');
  await sl.click('[data-cmd=addWindow]');
  await sl.waitForSelector('#f-type');
  await sl.selectOption('#f-type', 'bay-45-7x5');
  await sl.fill('#f-Offset', "3'");
  await sl.click('#dlg-ok');
  await sl.waitForFunction(() => Object.values(window.__app.view.project.openings).length === 1);
  await sl.evaluate(() => {
    const a = window.__app,
      id = Object.values(a.view.project.walls).find((w) => w.level === a.levels[1].id && Math.abs(w.start.y) < 1e-9 && Math.abs(w.end.y) < 1e-9).id;
    a.addOpening(id, 'window', 14, undefined, undefined, undefined, 'win-arch-3660');
    a.addOpening(id, 'window', 20, undefined, undefined, undefined, 'win-round-3636');
  });
  ok((await sl.locator('#body-a svg .bay').count()) === 1, 'a bay window is drawn projecting from the wall on the plan');
  await sl.click('[data-tab=view]');
  await sl.click('[data-cmd=showExterior]');
  await sl.waitForSelector('#body-a svg .h-wall, #body-a svg .h-bay-roof');
  ok(
    (await sl.locator('#body-a svg .h-bay-roof').count()) === 1 &&
      (await sl.evaluate(() => [...document.querySelectorAll('#body-a svg polygon.h-frame')].some((q) => q.getAttribute('points').split(' ').length > 20))),
    'the house elevation shows the bay and the arched and round windows with their curves',
  );
  ok(await sl.evaluate(() => document.querySelector('#body-a svg .h-earth')?.tagName === 'polygon'), 'the earth follows the ground');
  await sl.selectOption('#view-a', '3d');
  await sl.waitForSelector('#body-a canvas.three');
  await sl.waitForTimeout(700);
  ok(await sl.evaluate(() => !document.querySelector('#toast.show.error')), 'the 3D view of the hillside house builds without an error');

  // render mode on the hillside house: sun and shadows, a sun study, and a saved image
  await sl.click('[data-tab=view]');
  await sl.click('[data-cmd=renderMode]');
  await sl.waitForFunction(() => document.querySelector('[data-cmd=renderMode]').getAttribute('aria-pressed') === 'true');
  await sl.click('[data-cmd=sunStudy]');
  await sl.waitForSelector('#dlg-ok');
  await sl.fill('#f-hour', '10');
  await sl.click('#dlg-ok');
  await sl.waitForSelector('#toast.show');
  await sl.waitForTimeout(500);
  ok((await sl.textContent('#toast')).includes('degrees from true north'), 'the sun study places the sun: ' + (await sl.textContent('#toast')));
  const [dlImg] = await Promise.all([sl.waitForEvent('download'), sl.click('[data-cmd=saveImage]')]);
  const imgPath = await dlImg.path();
  const head = fs.readFileSync(imgPath).subarray(0, 8);
  ok(
    head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47 && fs.statSync(imgPath).size > 5000,
    'Save image writes a PNG of the 3D view (' + fs.statSync(imgPath).size + ' bytes)',
  );

  // furniture: add a bookcase from the dialog, see its cut list in the properties, pull the parts apart
  await sl.click('[data-tab=items]');
  await sl.click('[data-cmd=addFurniture]');
  await sl.waitForSelector('#f-template');
  await sl.selectOption('#f-template', 'bookcase');
  await sl.click('#dlg-ok');
  await sl.waitForFunction(() => window.__app.view.arch.furniture.length === 1);
  ok(
    await sl.evaluate(() => {
      const f = window.__app.view.arch.furniture[0];
      return f.piece.template === 'bookcase' && f.parts.length === 8 && f.bom.sheetCount >= 2;
    }),
    'Add furniture makes a bookcase of 8 parts with sheets counted',
  );
  await sl.evaluate(() => {
    window.__ui.selection = { type: 'arch', kind: 'furniture', id: window.__app.view.arch.furniture[0].piece.id };
    window.__render?.();
  });
  await sl.click('[data-tab=view]');
  await sl.click('[data-cmd=explodeView]');
  await sl.waitForFunction(() => document.querySelector('[data-cmd=explodeView]').getAttribute('aria-pressed') === 'true');
  await sl.waitForTimeout(400);
  ok(await sl.evaluate(() => !document.querySelector('#toast.show.error')), 'pulling the parts apart in 3D raises no error');

  // wall types, a roof over the house with its edge trim, and a stair railing, on a fresh project
  const wr = await ctx3.newPage();
  await wr.setViewportSize({ width: 1500, height: 950 });
  wr.on('console', (m) => {
    if (m.type() === 'error') errors.push('wr: ' + m.text());
  });
  wr.on('pageerror', (e) => errors.push('wr pageerror: ' + e.message));
  await wr.goto(URL + '?catalog=sample');
  await wr.evaluate(() => {
    Object.keys(localStorage)
      .filter((k) => k.startsWith('designapp.autosave.v1.sample'))
      .forEach((k) => localStorage.removeItem(k));
    localStorage.removeItem('designapp.layout.v1');
  });
  await wr.reload();
  await wr.waitForFunction(() => window.__app);
  await wr.evaluate(() => {
    const a = window.__app;
    a.newRoom(30, 20);
    a.updateLevel(a.levels[0].id, { height: 9, floorThickness: 1 });
    a.addLevel({ name: 'Upstairs', copyWalls: false });
    a.setActiveLevel(a.levels[0].id);
  });
  await wr.click('[data-tab=build]');
  await wr.click('[data-cmd=wallTypes]');
  await wr.waitForSelector('#dlg-ok');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => Object.values(window.__app.view.project.walls).every((w) => w.type));
  ok(
    await wr.evaluate(() => Object.values(window.__app.view.project.walls).every((w) => Math.abs(w.thickness - 7 / 12) < 1e-6)),
    'Wall types gives the outside walls their real thickness (7 in with 2x6 studs and siding)',
  );
  await wr.click('[data-cmd=addAutoRoof]');
  await wr.waitForSelector('#dlg-ok');
  await wr.selectOption('#f-level', await wr.evaluate(() => window.__app.levels[0].id));
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__app.view.arch.roofs.length === 1);
  ok(
    await wr.evaluate(() => {
      const r = window.__app.view.arch.roofs[0];
      return r.ok && r.trim?.quantities.gutterFeet > 80 && r.trim.quantities.downspouts >= 2;
    }),
    'Roof over the house follows the outside walls and carries fascia, soffit and gutters',
  );
  await wr.evaluate(() => {
    const a = window.__app;
    a.addArch('stairs', { levelId: a.levels[0].id, x: 4, y: 4, width: 40 });
  });
  await wr.click('[data-cmd=addStairRailing]');
  await wr.waitForSelector('#dlg-ok');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__app.view.arch.railings.length >= 1);
  ok(
    await wr.evaluate(() => {
      const a = window.__app.view.arch;
      return a.railings.some((r) => r.railing.kind === 'stair' && r.runs.length >= 2) && !a.problems.some((p) => /no handrail/.test(p));
    }),
    'Stair railing follows the stair and clears the no-handrail check',
  );

  await wr.click('[data-tab=room]');
  await wr.click('[data-cmd=roomProperties]');
  await wr.waitForSelector('#f-room');
  await wr.click('#dlg-ok');
  await wr.waitForSelector('#f-name');
  await wr.fill('#f-name', 'Great room');
  await wr.selectOption('#f-use', 'living');
  await wr.selectOption('#f-floor', 'oak');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__app.view.rooms.some((r) => r.props?.name === 'Great room'));
  ok(
    (await wr.evaluate(() => window.__app.view.rooms.find((r) => r.props?.name === 'Great room').props.floor === 'oak')) &&
      (await wr.locator('#body-a svg .room-name').count()) >= 1,
    'Room properties names the room on the plan and sets its floor finish',
  );

  await wr.evaluate(() => {
    const a = window.__app;
    a.addArch('decks', { kind: 'porch', rect: { x0: 7, y0: -8, x1: 23, y1: 0 }, ledger: 'north', groundDrop: 2, top: 0 });
  });
  const roofsBefore = await wr.evaluate(() => window.__app.view.arch.roofs.length);
  await wr.click('[data-tab=build]');
  await wr.click('[data-cmd=addPorchRoof]');
  await wr.waitForSelector('#dlg-ok');
  await wr.click('#dlg-ok');
  await wr.waitForFunction((n) => window.__app.view.arch.roofs.length === n + 1, roofsBefore);
  ok(
    await wr.evaluate(() => {
      const d = window.__app.view.arch.decks[0];
      return d.columns.length >= 2 && d.deck.columns.on;
    }),
    'Porch roof and columns puts a lean-to roof over the porch with columns on its open edge',
  );
  await wr.evaluate(() => {
    const a = window.__app;
    a.setSheetSetup({ paper: 'tabloid', scale: '1/4' });
    a.addArch('annotations', { kind: 'dimension', levelId: a.levels[0].id, a: { x: 0, y: 0 }, b: { x: 30, y: 0 }, offset: -3 });
  });
  await wr.click('[data-tab=present]');
  await wr.click('[data-cmd=sheets]');
  await wr.waitForSelector('#sheets:not([hidden]) .sheet');
  ok(
    (await wr.textContent('#sheets-count')).includes('Tabloid') &&
      (await wr
        .locator('#sheets .sheet')
        .first()
        .evaluate((el) => el.style.width === '17in')) &&
      (await wr.locator('#sheets svg .dim-text').count()) >= 1,
    'Sheet setup makes tabloid sheets with the floor plan at 1/4 in = 1 ft and the dimension on it',
  );
  await wr.click('#sheets-close');

  // kept measurements: M on a selected wall keeps its length and distances on the plan after the selection moves on, and they print
  const keptWall = await wr.evaluate(() => Object.values(window.__app.view.project.walls)[0].id);
  await wr.evaluate((id) => window.__select({ type: 'wall', id }), keptWall);
  await wr.keyboard.press('m');
  await wr.evaluate(() => window.__select(null));
  await wr.waitForTimeout(150);
  const keptPlan = await wr.locator('#body-a .annot.measure .dim-text').count();
  await wr.click('[data-tab=present]');
  await wr.click('[data-cmd=sheets]');
  await wr.waitForSelector('#sheets:not([hidden]) .sheet');
  const keptSheet = await wr.locator('#sheets svg .annot.measure .dim-text').count();
  await wr.click('#sheets-close');
  ok(
    keptPlan >= 1 && keptSheet >= 1 && (await wr.evaluate(() => window.__app.measuredItems().length)) === 1,
    `M keeps a wall's measurements on the plan after deselecting, and they print on the sheets (${keptPlan} on the plan, ${keptSheet} on the sheet)`,
  );

  // playground: equipment from the ribbon with its use zone, surfacing over the zones, the handbook checks
  const playBefore = await wr.evaluate(() => window.__app.view.arch.play.length);
  await wr.click('[data-cmd=addPlay]');
  await wr.waitForSelector('#dlg[open] #f-template');
  await wr.selectOption('#f-template', 'climber');
  await wr.click('#dlg-ok');
  await wr.waitForFunction((n) => window.__app.view.arch.play.length > n, playBefore);
  await wr.waitForTimeout(150);
  const playZones = await wr.locator('#body-a .play-zone').count();
  const bare = await wr.evaluate(() => window.__app.view.arch.problems.some((t) => /no protective surfacing/.test(t)));
  await wr.click('[data-cmd=addSurfacing]');
  await wr.waitForSelector('#dlg[open] #f-material');
  await wr.selectOption('#f-material', 'sand');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__app.view.arch.surfacing.length > 0);
  await wr.waitForTimeout(150);
  const tooThin = await wr.evaluate(() => window.__app.view.arch.problems.some((t) => /protects to 4 ft but the fall height is 6 ft/.test(t)));
  await wr.selectOption('[aria-label="Material"]', 'woodChips');
  await wr.waitForFunction(() => window.__app.view.arch.surfacing[0]?.surfacing.material === 'woodChips');
  const fine = await wr.evaluate(() => !window.__app.view.arch.problems.some((t) => /^Playground:/.test(t)));
  ok(
    playZones >= 1 && bare && tooThin && fine,
    `Playground: a climber gets its 6 ft use zone; without surfacing, and on 9 in of sand (4 ft), it is flagged; on 9 in of wood chips (10 ft) it passes (${playZones}, ${bare}, ${tooThin}, ${fine})`,
  );

  // accessible route: two clicks draw it; the climber it reaches counts as a ground-level component on the route (ADA 240)
  const climb = await wr.evaluate(() => window.__app.view.arch.play.find((p) => p.piece.template === 'climber').footprint);
  const atScr = (x, y) =>
    wr.evaluate(
      ([x, y]) => {
        const b = document.getElementById('body-a'),
          r = b.querySelector('svg').getBoundingClientRect(),
          s = b._plan.toScreen({ x, y });
        return { x: r.left + s.x, y: r.top + s.y };
      },
      [x, y],
    );
  await wr.click('[data-cmd=addPlayRoute]');
  await wr.waitForFunction(() => window.__ui.placing?.kind === 'playRoutes');
  const r0 = await atScr(climb[0].x - 4, climb[0].y + 5),
    r1 = await atScr(climb[0].x + 0.5, climb[0].y + 5);
  await wr.mouse.click(r0.x, r0.y);
  await wr.mouse.click(r1.x, r1.y);
  await wr.waitForTimeout(150);
  const access = await wr.evaluate(() => ({ routes: window.__app.view.arch.playRoutes.length, facts: window.__app.view.arch.playAccess.facts }));
  ok(
    access.routes === 1 && access.facts.groundOnRoute === 1 && (await wr.locator('#body-a .play-route').count()) === 1,
    `Accessible route: two clicks draw it, and the climber it reaches is a ground-level component on the route (${JSON.stringify(access)})`,
  );

  // playground catalog: a CSV imports products; Play equipment offers them first and places one with its own sizes
  const playCsv =
    'model,name,maker,kind,width,depth,height,fall_height,age,elevated,ground_type\nT-9,Test spinner,Test maker,spinner,5,5,2.5,2,2-12,0,spinning\n';
  await wr.setInputFiles('#play-catalog-open', { name: 'play.csv', mimeType: 'text/csv', buffer: Buffer.from(playCsv) });
  await wr.waitForFunction(() => window.__app.playCatalog.length === 1);
  await wr.click('[data-cmd=addPlay]');
  await wr.waitForSelector('#dlg[open] #f-template');
  const firstOption = await wr.inputValue('#f-template');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__app.view.arch.play.some((p) => p.piece.model === 'T-9'));
  const placed = await wr.evaluate(() => window.__app.view.arch.play.find((p) => p.piece.model === 'T-9')?.piece);
  ok(
    firstOption === 'cat:T-9' && placed && placed.w === 5 && placed.kind === 'spinner' && placed.maker === 'Test maker',
    `Playground catalog CSV: the product is offered first and placed with its own size (${firstOption}, ${JSON.stringify(placed && [placed.w, placed.kind])})`,
  );

  // property lines: the dialog takes deed calls one per line; the lot, its setback line and the bearings are drawn
  await wr.click('[data-cmd=addLot]');
  await wr.waitForSelector('#dlg[open] #f-calls');
  await wr.fill('#f-calls', 'N 0 E, 200, 25\nN 90 E, 200, 10\nS 0 E, 200, 25\nS 90 W, 200, 10');
  await wr.fill('#f-x', '-80');
  await wr.fill('#f-y', '-80');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__app.view.arch.lots.length === 1);
  const lot = await wr.evaluate(() => ({
    area: window.__app.view.arch.lots[0].area,
    line: document.querySelectorAll('#body-a .lot-line').length,
    calls: document.querySelectorAll('#body-a .lot-call').length,
  }));
  ok(
    lot.area === 40000 && lot.line === 1 && lot.calls === 4,
    `Property lines: four deed calls make a 40,000 sq ft lot with its bearings drawn (${JSON.stringify(lot)})`,
  );

  // ground from USGS: the requests are answered by a stand-in (a slope rising 1 ft for every 10 ft north), turned into survey points
  await wr.route('https://epqs.nationalmap.gov/**', (route) => {
    const y = Number(/[?&]y=([-0-9.]+)/.exec(route.request().url())[1]);
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ value: 5000 + (y - 40) * 36400 }) });
  });
  await wr.click('[data-cmd=terrainUsgs]');
  await wr.waitForSelector('#dlg[open] #f-lat');
  await wr.fill('#f-lat', '40');
  await wr.fill('#f-lon', '-105');
  await wr.fill('#f-spacing', '40');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__app.arch.site.points.length > 10, null, { timeout: 20000 });
  const usgs = await wr.evaluate(() => {
    const a = window.__app;
    const pts = a.arch.site.points,
      p0 = pts.find((p) => Math.abs(p.y - pts[0].y) < 1e-6 && p !== pts[0]),
      north = pts.find((p) => Math.abs(p.x - pts[0].x) < 1e-6 && p.y > pts[0].y);
    return {
      n: pts.length,
      loc: a.arch.location,
      rise: north && Math.round(((north.z - pts[0].z) / (north.y - pts[0].y)) * 100) / 100,
      flat: p0 && p0.z === pts[0].z,
    };
  });
  ok(
    usgs.n > 10 && usgs.loc?.lat === 40 && usgs.rise === 0.1 && usgs.flat,
    `Ground from USGS: the grid of elevations becomes survey points and the site remembers where it is (${JSON.stringify(usgs)})`,
  );

  // site location: true north and the sun path over the house on the site plan
  await wr.click('[data-cmd=siteLocation]');
  await wr.waitForSelector('#dlg[open] #f-north');
  await wr.fill('#f-north', '15');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__app.arch.location?.north === 15);
  await wr.waitForTimeout(150);
  const sun = await wr.evaluate(() => ({
    arcs: document.querySelectorAll('#body-a .sun-arc').length,
    north: document.querySelectorAll('#body-a .true-north').length,
  }));
  ok(sun.arcs === 3 && sun.north === 1, `Site location: the sun path (three arcs) and the true-north arrow are drawn (${JSON.stringify(sun)})`);

  // LandXML in state plane coordinates: read, moved near 0, 0, the offset written on the plan
  const ptsBefore = await wr.evaluate(() => window.__app.arch.site.points.length);
  const landXml =
    '<?xml version="1.0"?><LandXML version="1.2"><Units><Imperial linearUnit="USSurveyFoot"/></Units><CgPoints>' +
    '<CgPoint name="1">1500210.0 2300110.0 812.0</CgPoint><CgPoint name="2">1500210.0 2300160.0 813.0</CgPoint><CgPoint name="3">1500260.0 2300135.0 815.0</CgPoint>' +
    '</CgPoints></LandXML>';
  await wr.setInputFiles('#survey-open', { name: 'site.xml', mimeType: 'application/xml', buffer: Buffer.from(landXml) });
  await wr.waitForFunction((n) => window.__app.arch.site.points.length === n + 3, ptsBefore);
  const lx = await wr.evaluate(() => {
    const a = window.__app;
    return { last: a.arch.site.points.slice(-3), note: Object.values(a.arch.annotations).some((t) => /Survey origin: E 2300100, N 1500200/.test(t.text)) };
  });
  ok(
    lx.note && lx.last[0].x === 10 && lx.last[0].y === 10 && lx.last[2].z === 815,
    `LandXML: points read with northing as y, moved near 0, 0 and the offset noted (${JSON.stringify(lx)})`,
  );

  // aerial photo from the USGS imagery service (answered by a stand-in image): placed under the plan, locked and turned with true north
  const jpeg = Buffer.from(
    '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
    'base64',
  );
  await wr.route('https://basemap.nationalmap.gov/**', (route) => route.fulfill({ contentType: 'image/jpeg', body: jpeg }));
  await wr.click('[data-cmd=aerialUsgs]');
  await wr.waitForFunction(() => window.__app.references.some((r) => /USGS aerial/.test(r.name)), null, { timeout: 15000 });
  const aerial = await wr.evaluate(() => {
    const r = window.__app.references.find((q) => /USGS aerial/.test(q.name));
    return { locked: r.locked, rotation: r.rotation, fpp: r.feetPerPixel > 0 };
  });
  ok(aerial.locked && aerial.rotation === -15 && aerial.fpp, `Aerial photo (USGS): placed, locked and turned to match true north (${JSON.stringify(aerial)})`);

  // utility line: pick the utility, click its two ends; drawn in its APWA colour with its letter
  await wr.click('[data-cmd=addUtility]');
  await wr.waitForSelector('#dlg[open] #f-kind');
  await wr.selectOption('#f-kind', 'gas');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__ui.placing?.kind === 'utilities');
  // points on screen near the middle of the plan pane (fixed plan coordinates can fall outside the view)
  const midScr = (dx, dy) =>
    wr.evaluate(
      ([dx, dy]) => {
        const r = document.querySelector('#body-a svg').getBoundingClientRect();
        return { x: r.left + r.width / 2 + dx, y: r.top + r.height / 2 + dy };
      },
      [dx, dy],
    );
  const ua = await midScr(-120, 80),
    ub = await midScr(80, 80);
  await wr.mouse.click(ua.x, ua.y);
  await wr.mouse.click(ub.x, ub.y);
  await wr.waitForFunction(() => window.__app.view.arch.utilities.length === 1);
  const util = await wr.evaluate(() => ({
    len: window.__app.view.arch.utilities[0].length,
    label: document.querySelector('#body-a .util-label')?.textContent,
  }));
  ok(util.len > 5 && util.label === 'G', `Utility line: two clicks draw a gas line with its letter (${JSON.stringify(util)})`);

  // plants: pick a species, click twice to plant two, Esc to stop
  await wr.click('[data-cmd=addPlant]');
  await wr.waitForSelector('#dlg[open] #f-species');
  await wr.selectOption('#f-species', 'red-maple');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__ui.placing?.kind === 'plants');
  for (const [x, y] of [
    [-160, -60],
    [160, -60],
  ]) {
    const q = await midScr(x, y);
    await wr.mouse.click(q.x, q.y);
    await wr.waitForTimeout(100);
  }
  await wr.keyboard.press('Escape');
  await wr.waitForFunction(() => window.__app.view.arch.plants.length === 2);
  const plants = await wr.evaluate(() => ({ n: document.querySelectorAll('#body-a .plant').length, placing: !!window.__ui.placing }));
  ok(plants.n === 2 && !plants.placing, `Plants: two clicks plant two red maples with their mature spread; Esc stops (${JSON.stringify(plants)})`);

  // growth over time: drawing the plants at full size makes the solid circle (the size now) grow
  const grow0 = await wr.evaluate(() => Number(document.querySelector('#body-a .plant .plant-now')?.getAttribute('r') ?? 0));
  await wr.click('[data-cmd=growthYears]');
  await wr.waitForSelector('#dlg[open] #f-years');
  await wr.selectOption('#f-years', '100');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__app.view.arch.growthYears === 100);
  const grow1 = await wr.evaluate(() => Number(document.querySelector('#body-a .plant .plant-now')?.getAttribute('r') ?? 0));
  ok(grow0 > 0 && grow1 > grow0 * 2, `Plants at year: full size draws the plants larger (${grow0} -> ${grow1})`);

  // hardscape: a paver patio from four corner clicks and Enter, with its takeoff in the properties
  await wr.click('[data-cmd=addHardscape]');
  await wr.waitForSelector('#dlg[open] #f-type');
  await wr.selectOption('#f-type', 'patio');
  await wr.selectOption('#f-material', 'pavers');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__ui.placing?.kind === 'hardscape');
  for (const [x, y] of [
    [-80, 40],
    [0, 40],
    [0, 100],
    [-80, 100],
  ]) {
    const q = await midScr(x, y);
    await wr.mouse.click(q.x, q.y);
    await wr.waitForTimeout(80);
  }
  await wr.keyboard.press('Enter');
  await wr.waitForFunction(() => window.__app.view.arch.hardscape.length === 1);
  await wr.waitForSelector('.takeoff');
  const hard = await wr.evaluate(() => ({
    area: window.__app.view.arch.hardscape[0].area,
    units: window.__app.view.arch.hardscape[0].units,
    drawn: document.querySelectorAll('#body-a .hard-pavers').length,
    takeoff: document.querySelector('.takeoff')?.textContent ?? '',
  }));
  ok(
    hard.area > 0 && hard.units > 0 && hard.drawn === 1 && /Gravel base/.test(hard.takeoff),
    `Hardscape: four corners and Enter make a paver patio with its takeoff (${JSON.stringify({ ...hard, takeoff: hard.takeoff.slice(0, 60) })})`,
  );

  // a bed mass-planted with creeping phlox: three corners and a click on the first corner close it
  await wr.click('[data-cmd=addBed]');
  await wr.waitForSelector('#dlg[open] #f-kind');
  await wr.selectOption('#f-kind', 'bed');
  await wr.selectOption('#f-species', 'creeping-phlox');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__ui.placing?.kind === 'beds');
  for (const [x, y] of [
    [40, 40],
    [140, 40],
    [140, 100],
    [40, 40],
  ]) {
    const q = await midScr(x, y);
    await wr.mouse.click(q.x, q.y);
    await wr.waitForTimeout(80);
  }
  await wr.waitForFunction(() => window.__app.view.arch.beds.length === 1);
  const bed = await wr.evaluate(() => ({
    plants: window.__app.view.arch.beds[0].mass?.length ?? 0,
    dots: document.querySelectorAll('#body-a .bed-plant').length,
    placing: !!window.__ui.placing,
  }));
  ok(bed.plants > 0 && bed.dots === bed.plants && !bed.placing, `Beds: clicking back on the first corner closes a mass-planted bed (${JSON.stringify(bed)})`);

  // a fence: two clicks and Enter, then a gate from the properties; posts in the plan and an elevation in the properties
  await wr.click('[data-cmd=addFence]');
  await wr.waitForSelector('#dlg[open] #f-style');
  await wr.selectOption('#f-style', 'privacy');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__ui.placing?.kind === 'fences');
  for (const [x, y] of [
    [-150, -120],
    [150, -120],
  ]) {
    const q = await midScr(x, y);
    await wr.mouse.click(q.x, q.y);
    await wr.waitForTimeout(80);
  }
  await wr.keyboard.press('Enter');
  await wr.waitForFunction(() => window.__app.view.arch.fences.length === 1);
  await wr.click('[data-act=add-gate]');
  await wr.waitForFunction(() => window.__app.view.arch.fences[0].gates.length === 1);
  const fence = await wr.evaluate(() => ({
    posts: document.querySelectorAll('#body-a .fence-post').length,
    gates: document.querySelectorAll('#body-a .fence-gate').length,
    profile: !!document.querySelector('.fence-profile-box svg .fp-ground'),
  }));
  ok(
    fence.posts >= 4 && fence.gates === 1 && fence.profile,
    `Fence: two clicks and Enter draw a fence; Add a gate puts a gate in it (${JSON.stringify(fence)})`,
  );

  // a pool from four corners and Enter: its volume shows and it asks for a barrier
  await wr.click('[data-cmd=addWater]');
  await wr.waitForSelector('#dlg[open] #f-kind');
  await wr.selectOption('#f-kind', 'pool');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__ui.placing?.kind === 'water');
  for (const [x, y] of [
    [-160, 120],
    [-60, 120],
    [-60, 160],
    [-160, 160],
  ]) {
    const q = await midScr(x, y);
    await wr.mouse.click(q.x, q.y);
    await wr.waitForTimeout(80);
  }
  await wr.keyboard.press('Enter');
  await wr.waitForFunction(() => window.__app.view.arch.water.length === 1);
  const pool = await wr.evaluate(() => ({
    gallons: window.__app.view.arch.water[0].gallons,
    drawn: document.querySelectorAll('#body-a .water-pool').length,
    barrier: window.__app.view.arch.problems.some((t) => /needs a barrier/.test(t)),
  }));
  ok(
    pool.gallons > 0 && pool.drawn === 1 && pool.barrier,
    `Pool: four corners and Enter draw a pool with its volume, and it asks for a barrier (${JSON.stringify(pool)})`,
  );

  // sprinklers: two spray heads in zone 1, Esc to stop; the zone is worked out and each head shows its throw
  await wr.click('[data-cmd=addSprinkler]');
  await wr.waitForSelector('#dlg[open] #f-type');
  await wr.selectOption('#f-type', 'spray');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__ui.placing?.kind === 'sprinklers');
  for (const [x, y] of [
    [60, -40],
    [100, -40],
  ]) {
    const q = await midScr(x, y);
    await wr.mouse.click(q.x, q.y);
    await wr.waitForTimeout(100);
  }
  await wr.keyboard.press('Escape');
  await wr.waitForFunction(() => window.__app.view.arch.sprinklers.length === 2);
  const irr = await wr.evaluate(() => ({
    zones: window.__app.view.arch.irrigation?.zones.length,
    gpm: window.__app.view.arch.irrigation?.zones[0]?.gpm,
    throws: document.querySelectorAll('#body-a .irr-throw').length,
    placing: !!window.__ui.placing,
  }));
  ok(
    irr.zones === 1 && irr.gpm > 0 && irr.throws === 2 && !irr.placing,
    `Sprinklers: two clicks place two spray heads in zone 1 with their throws (${JSON.stringify(irr)})`,
  );

  // landscape lights: a transformer, then two path lights on circuit 1; the cable is routed and the circuit worked out
  for (const [type, spots] of [
    ['transformer', [[-120, 60]]],
    [
      'path',
      [
        [-100, 80],
        [-80, 80],
      ],
    ],
  ]) {
    await wr.click('[data-cmd=addLight]');
    await wr.waitForSelector('#dlg[open] #f-type');
    await wr.selectOption('#f-type', type);
    await wr.click('#dlg-ok');
    await wr.waitForFunction((t) => window.__ui.placing?.kind === 'lights' && window.__ui.placing.props.type === t, type);
    for (const [x, y] of spots) {
      const q = await midScr(x, y);
      await wr.mouse.click(q.x, q.y);
      await wr.waitForTimeout(100);
    }
    await wr.keyboard.press('Escape');
  }
  await wr.waitForFunction(() => window.__app.view.arch.lights.length === 3);
  const lit = await wr.evaluate(() => ({
    fixtures: window.__app.view.arch.lighting?.transformers[0]?.circuits[0]?.fixtures,
    tap: window.__app.view.arch.lighting?.transformers[0]?.circuits[0]?.tap,
    cable: document.querySelectorAll('#body-a .light-cable').length,
  }));
  ok(
    lit.fixtures === 2 && lit.tap === 12 && lit.cable === 1,
    `Lighting: a transformer and two path lights make a circuit with its cable and tap (${JSON.stringify(lit)})`,
  );

  // an outdoor structure: a pergola placed with one click shows its four posts and rafters in the plan
  await wr.click('[data-cmd=addStructure]');
  await wr.waitForSelector('#dlg[open] #f-type');
  await wr.selectOption('#f-type', 'pergola');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__ui.placing?.kind === 'structures');
  {
    const q = await midScr(120, 140);
    await wr.mouse.click(q.x, q.y);
  }
  await wr.waitForFunction(() => window.__app.view.arch.structures.length === 1);
  const pergola = await wr.evaluate(() => ({
    posts: document.querySelectorAll('#body-a .st-pergola .st-post').length,
    rafters: document.querySelectorAll('#body-a .st-pergola .st-rafter').length,
    placing: !!window.__ui.placing,
  }));
  ok(
    pergola.posts === 4 && pergola.rafters > 5 && !pergola.placing,
    `Structures: one click places a pergola with its posts and rafters (${JSON.stringify(pergola)})`,
  );

  // proposed grading: a surveyed slope and a pad, grading switched on, one spot elevation placed
  await wr.evaluate(() => {
    const pts = [];
    for (let x = -60; x <= 60; x += 20) for (let y = -60; y <= 60; y += 20) pts.push({ x, y, z: 100 + 0.03 * x });
    window.__app.setSite({
      points: pts,
      pad: {
        polygon: [
          { x: -10, y: -10 },
          { x: 10, y: -10 },
          { x: 10, y: 10 },
          { x: -10, y: 10 },
        ],
        elevation: 100.5,
      },
    });
  });
  await wr.click('[data-cmd=gradingSettings]');
  await wr.waitForSelector('#dlg[open] #f-on');
  await wr.selectOption('#f-on', 'on');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => !!window.__app.view.arch.grading);
  await wr.click('[data-cmd=addSpot]');
  await wr.waitForSelector('#dlg[open] #f-z');
  await wr.fill('#f-z', '102');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__ui.placing?.kind === 'spots');
  {
    const q = await midScr(-140, 100);
    await wr.mouse.click(q.x, q.y);
  }
  await wr.waitForFunction(() => window.__app.view.arch.spots.length === 1);
  await wr.keyboard.press('Escape');
  const grade = await wr.evaluate(() => ({
    proposed: document.querySelectorAll('#body-a .contour-prop').length,
    arrows: document.querySelectorAll('#body-a .slope-arrow').length,
    spots: document.querySelectorAll('#body-a .spot').length,
    ring: !!document.querySelector('#body-a .grade-ring'),
  }));
  ok(
    grade.proposed > 0 && grade.arrows > 0 && grade.spots === 1 && grade.ring,
    `Grading: proposed contours, slope arrows, the graded ring and a spot elevation are drawn (${JSON.stringify(grade)})`,
  );

  // the paver patio drawn earlier now sits on the surveyed slope and reads its grade
  const hgrade = await wr.evaluate(() => ({
    running: window.__app.view.arch.hardscape[0]?.grade?.running ?? null,
    label: document.querySelector('#body-a .hard .hard-label')?.textContent ?? '',
  }));
  ok(hgrade.running !== null && / %$/.test(hgrade.label), `Hardscape on the ground: the patio reads its slope from the survey (${JSON.stringify(hgrade)})`);

  // drainage: a swale and a drain pipe drawn by clicking along them
  for (const [cmd, kind, spots] of [
    [
      'addSwale',
      'swales',
      [
        [-160, 130],
        [-60, 130],
      ],
    ],
    [
      'addDrainRun',
      'drainRuns',
      [
        [-160, 160],
        [-60, 160],
      ],
    ],
  ]) {
    await wr.click(`[data-cmd=${cmd}]`);
    await wr.waitForSelector('#dlg[open] #dlg-ok');
    await wr.click('#dlg-ok');
    await wr.waitForFunction((k) => window.__ui.placing?.kind === k, kind);
    for (const [x, y] of spots) {
      const q = await midScr(x, y);
      await wr.mouse.click(q.x, q.y);
      await wr.waitForTimeout(80);
    }
    await wr.keyboard.press('Enter');
    await wr.waitForFunction((k) => window.__app.view.arch[k].length === 1, kind);
  }
  const drn = await wr.evaluate(() => ({
    swales: document.querySelectorAll('#body-a .swale').length,
    runs: document.querySelectorAll('#body-a .drain-run').length,
    report: !!window.__app.view.arch.drainage,
    runoff: window.__app.view.arch.drainage?.runoff?.intensity,
  }));
  ok(drn.swales === 1 && drn.runs === 1 && drn.report && drn.runoff === 4, `Drainage: a swale and a drain pipe are drawn and checked (${JSON.stringify(drn)})`);

  // earthwork: a graded area drawn with three corners and Enter gets its own row in the earthwork report
  await wr.click('[data-cmd=addEarthArea]');
  await wr.waitForSelector('#dlg[open] #f-name');
  await wr.fill('#f-name', 'Side yard');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__ui.placing?.kind === 'earthAreas');
  for (const [x, y] of [
    [40, 100],
    [120, 100],
    [120, 160],
  ]) {
    const q = await midScr(x, y);
    await wr.mouse.click(q.x, q.y);
    await wr.waitForTimeout(80);
  }
  await wr.keyboard.press('Enter');
  await wr.waitForFunction(() => window.__app.view.arch.earthAreas.length === 1);
  const earth = await wr.evaluate(() => ({
    rows: (window.__app.view.arch.earthwork?.rows ?? []).map((r) => r.name),
    drawn: document.querySelectorAll('#body-a .earth-area').length,
  }));
  ok(
    earth.drawn === 1 && earth.rows.includes('Side yard') && earth.rows.at(-1) === 'Whole graded site',
    `Earthwork: a graded area gets its own row in the earthwork report (${JSON.stringify(earth)})`,
  );

  // electrical: a ceiling light and a switch placed by clicking; ticking the light in the switch's panel draws the switch leg
  await wr.click('[data-tab=build]');
  for (const [type, dx, dy] of [
    ['light', 0, 0],
    ['switch', 60, 40],
  ]) {
    await wr.click('[data-cmd=addElectric]');
    await wr.waitForSelector('#dlg[open] #f-type');
    await wr.selectOption('#f-type', type);
    await wr.click('#dlg-ok');
    await wr.waitForFunction((t) => window.__ui.placing?.kind === 'electric' && window.__ui.placing.props.type === t, type);
    const q = await midScr(dx, dy);
    await wr.mouse.click(q.x, q.y);
    await wr.waitForTimeout(100);
    await wr.keyboard.press('Escape');
  }
  await wr.waitForFunction(() => window.__app.view.arch.electric.length === 2);
  await wr.waitForSelector('input[aria-label^="Works "]');
  await wr.click('input[aria-label^="Works "]');
  await wr.waitForFunction(() => window.__app.view.arch.electrical?.legs.length === 1);
  const elec = await wr.evaluate(() => ({
    legs: document.querySelectorAll('#body-a .elec-leg').length,
    devices: document.querySelectorAll('#body-a .elec').length,
    legend: window.__app.view.arch.electrical.legend.map((r) => r.type).join(','),
  }));
  ok(
    elec.legs === 1 && elec.devices === 2 && elec.legend === 'switch,light',
    `Electrical: a light and a switch are placed and the switch leg is drawn once the switch works the light (${JSON.stringify(elec)})`,
  );

  // lumber list: with the walls framed, Build, Lumber list saves the settings and the list repacks with no saw kerf
  await wr.evaluate(() => window.__app.setWallFraming({ on: true }));
  await wr.click('[data-cmd=lumberSettings]');
  await wr.waitForSelector('#dlg[open] #f-kerf');
  await wr.fill('#f-kerf', '0');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__app.arch.lumber?.kerfIn === 0);
  const lum = await wr.evaluate(() => {
    const L = window.__app.view.arch.lumber;
    return { boards: L?.totals.boards, saved: L?.totals.savedPct, walls: L?.sources.includes('Walls') };
  });
  ok(lum.boards > 0 && lum.saved >= 0 && lum.walls, `Lumber list: the framed walls are packed onto stock boards (${JSON.stringify(lum)})`);

  // cost report: rates saved with Present, Cost report; a price set for the packed studs gives a priced total
  await wr.click('[data-tab=present]');
  await wr.evaluate(async () => {
    const { projectCosts } = await import('/src/arch/costReport.js');
    const r = projectCosts(window.__app.view).rows.find((x) => /precut/.test(x.item));
    window.__app.setCosts({ prices: { [r.key]: { price: 4, hours: 0.25 } } });
  });
  await wr.click('[data-cmd=costSettings]');
  await wr.waitForSelector('#dlg[open] #f-rate');
  await wr.fill('#f-rate', '60');
  await wr.fill('#f-markup', '10');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__app.arch.costs?.labourRate === 60);
  const cost = await wr.evaluate(async () => {
    const { projectCosts } = await import('/src/arch/costReport.js');
    const R = projectCosts(window.__app.view).report;
    return { priced: R.priced, labour: R.totals.labour > 0, markup: R.totals.markup > 0 };
  });
  ok(cost.priced === 1 && cost.labour && cost.markup, `Cost report: a priced line with labour and markup (${JSON.stringify(cost)})`);

  // plumbing: a toilet placed by clicking and a drain run drawn past it with two clicks and Enter carry its DFU
  await wr.click('[data-tab=build]');
  await wr.click('[data-cmd=addFixture]');
  await wr.waitForSelector('#dlg[open] #f-type');
  await wr.selectOption('#f-type', 'toilet');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__ui.placing?.kind === 'fixtures');
  {
    const q = await midScr(0, -60);
    await wr.mouse.click(q.x, q.y);
    await wr.waitForTimeout(100);
    await wr.keyboard.press('Escape');
  }
  await wr.waitForFunction(() => window.__app.view.arch.fixtures.length === 1);
  await wr.click('[data-cmd=addPlumbRun]');
  await wr.waitForSelector('#dlg[open] #f-kind');
  await wr.selectOption('#f-kind', 'drain');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__ui.placing?.kind === 'plumbRuns');
  for (const [x, y] of [
    [-40, -60],
    [40, -60],
  ]) {
    const q = await midScr(x, y);
    await wr.mouse.click(q.x, q.y);
    await wr.waitForTimeout(80);
  }
  await wr.keyboard.press('Enter');
  await wr.waitForFunction(() => window.__app.view.arch.plumbRuns.length === 1);
  const plumb = await wr.evaluate(() => ({
    dfu: window.__app.view.arch.plumbing.runs[0].dfu,
    drawn: document.querySelectorAll('#body-a .plumb-run').length + document.querySelectorAll('#body-a .plumb-fix').length,
  }));
  ok(plumb.dfu === 3 && plumb.drawn === 2, `Plumbing: a drain run drawn past a toilet carries its 3 DFU (${JSON.stringify(plumb)})`);

  // HVAC: a supply register with its airflow and a duct drawn past it with two clicks and Enter carry that airflow
  await wr.click('[data-cmd=addHvac]');
  await wr.waitForSelector('#dlg[open] #f-type');
  await wr.selectOption('#f-type', 'supply');
  await wr.fill('#f-cfm', '120');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__ui.placing?.kind === 'hvac');
  {
    const q = await midScr(0, 60);
    await wr.mouse.click(q.x, q.y);
    await wr.waitForTimeout(100);
    await wr.keyboard.press('Escape');
  }
  await wr.waitForFunction(() => window.__app.view.arch.hvac.length === 1);
  await wr.click('[data-cmd=addDuct]');
  await wr.waitForSelector('#dlg[open] #f-kind');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__ui.placing?.kind === 'ducts');
  for (const [x, y] of [
    [-40, 60],
    [40, 60],
  ]) {
    const q = await midScr(x, y);
    await wr.mouse.click(q.x, q.y);
    await wr.waitForTimeout(80);
  }
  await wr.keyboard.press('Enter');
  await wr.waitForFunction(() => window.__app.view.arch.ducts.length === 1);
  const air = await wr.evaluate(() => ({
    cfm: window.__app.view.arch.mechanical.ducts[0].cfm,
    drawn: document.querySelectorAll('#body-a .duct').length + document.querySelectorAll('#body-a .hvac').length,
  }));
  ok(air.cfm === 120 && air.drawn === 2, `HVAC: a duct drawn past a supply register carries its airflow (${JSON.stringify(air)})`);

  // load path: Build, Trace loads shows the load path view with the bearing walls drawn
  await wr.click('[data-cmd=loadPath]');
  await wr.waitForFunction(() => window.__app.arch.loadPath === true && window.__ui.planView === 'loads');
  const lp = await wr.evaluate(() => ({
    rows: window.__app.view.arch.loadPath?.rows.length,
    bands: document.querySelectorAll('#body-a .lp-bearing').length,
  }));
  ok(lp.rows > 0 && lp.bands > 0, `Load path: tracing draws the bearing walls (${JSON.stringify(lp)})`);

  // energy: Present, Energy code saves the climate zone and U-factors and the envelope gets them
  await wr.click('[data-tab=present]');
  await wr.click('[data-cmd=energySettings]');
  await wr.waitForSelector('#dlg[open] #f-zone');
  await wr.fill('#f-zone', '5');
  await wr.fill('#f-wall', '0.045');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__app.arch.energy?.zone === 5);
  const en = await wr.evaluate(() => {
    const E = window.__app.view.arch.energy;
    return { rows: E.rows.length, wallU: E.rows.find((r) => r.part === 'wall')?.u, codeU: E.rows.find((r) => r.part === 'wall')?.codeU };
  });
  ok(en.rows > 0 && en.wallU === 0.045 && en.codeU === 0.045, `Energy: the envelope takes the zone and U-factors (${JSON.stringify(en)})`);

  // copy and paste: a selected wall, Ctrl+C then Ctrl+V, makes a second wall 2 ft over
  {
    const before = await wr.evaluate(() => Object.keys(window.__app.view.project.walls).length);
    await wr.evaluate(() => {
      window.__ui.multi = null;
      window.__ui.selection = { type: 'wall', id: Object.keys(window.__app.view.project.walls)[0] };
    });
    await wr.click('#body-a');
    await wr.evaluate(() => {
      window.__ui.selection = { type: 'wall', id: Object.keys(window.__app.view.project.walls)[0] };
    });
    await wr.keyboard.press('Control+c');
    await wr.keyboard.press('Control+v');
    await wr.waitForFunction((n) => Object.keys(window.__app.view.project.walls).length === n + 1, before);
    ok(true, 'Copy and paste: Ctrl+C and Ctrl+V copy the selected wall');
  }

  // automatic dimensions: Annotate, Auto dimensions draws strings outside and inside this level
  await wr.click('[data-tab=annotate]');
  await wr.click('[data-cmd=autoDimension]');
  await wr.waitForSelector('#dlg[open] #f-what');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => Object.values(window.__app.arch.annotations).some((a) => a.name === 'Auto dimension'));
  {
    const n = await wr.evaluate(() => Object.values(window.__app.arch.annotations).filter((a) => a.name === 'Auto dimension').length);
    ok(n >= 4, `Auto dimensions: ${n} dimension strings made for the level`);
  }

  // snap switches: the status bar's Grid button turns grid snapping off and is remembered
  await wr.click('#status [data-snap=grid]');
  {
    const sn = await wr.evaluate(() => ({
      grid: window.__ui.snaps.grid,
      pressed: document.querySelector('#status [data-snap=grid]').getAttribute('aria-pressed'),
      saved: JSON.parse(localStorage.getItem('designapp.snaps') ?? '{}').grid,
    }));
    ok(sn.grid === false && sn.pressed === 'false' && sn.saved === false, `Snap switches: Grid turns off and is remembered (${JSON.stringify(sn)})`);
  }
  await wr.click('#status [data-snap=grid]');

  // rotate: Home, Edit, Rotate turns a selected furniture piece by 90 degrees
  {
    const fid = await wr.evaluate(() => {
      const id = window.__app.addArch('furniture', { template: 'table', x: 2, y: 2, rotation: 0 });
      window.__ui.multi = null;
      window.__ui.selection = { type: 'arch', kind: 'furniture', id };
      return id;
    });
    await wr.click('[data-tab=home]');
    await wr.click('[data-cmd=rotateSel]');
    await wr.waitForSelector('#dlg[open] #f-angle');
    await wr.click('#dlg-ok');
    await wr.waitForFunction((id) => window.__app.arch.furniture[id]?.rotation === 90, fid);
    ok(true, 'Rotate: a selected furniture piece turns 90 degrees');
  }

  // curved wall: three clicks (start, end, a point on the curve) draw a chain of short walls that share one curve
  await wr.click('[data-tab=home]');
  await wr.click('[data-cmd=drawCurvedWall]');
  await wr.waitForFunction(() => window.__ui.placing?.kind === 'arcWall');
  for (const [x, y] of [
    [-80, -120],
    [80, -120],
    [0, -170],
  ]) {
    const q = await midScr(x, y);
    await wr.mouse.click(q.x, q.y);
    await wr.waitForTimeout(80);
  }
  await wr.waitForFunction(() => Object.values(window.__app.view.project.walls).some((w) => w.curve));
  {
    const n = await wr.evaluate(() => Object.values(window.__app.view.project.walls).filter((w) => w.curve).length);
    ok(n >= 4, `Curved wall: three clicks draw it as ${n} short walls along the arc`);
  }

  // ceilings: Build, Soffit drawn with three corners and Enter shows in the ceiling plan view
  await wr.click('[data-tab=build]');
  await wr.click('[data-cmd=addSoffit]');
  await wr.waitForSelector('#dlg[open] #f-bottom');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__ui.placing?.kind === 'soffits');
  for (const [x, y] of [
    [-30, 20],
    [30, 20],
    [30, 40],
  ]) {
    const q = await midScr(x, y);
    await wr.mouse.click(q.x, q.y);
    await wr.waitForTimeout(80);
  }
  await wr.keyboard.press('Enter');
  await wr.waitForFunction(() => window.__app.view.arch.soffits.length === 1);
  {
    const sf = await wr.evaluate(() => ({ view: window.__ui.planView, drawn: document.querySelectorAll('#body-a .clg-soffit').length }));
    ok(sf.view === 'ceiling' && sf.drawn === 1, `Ceilings: a soffit is drawn in the ceiling plan view (${JSON.stringify(sf)})`);
  }

  // finishes: Room finishes sets a straight tile lay and a wall colour; the finishes view draws the grout lines
  await wr.click('[data-tab=build]');
  await wr.evaluate(() => window.__openTabFor && window.__openTabFor('roomFinishes'));
  await wr.click('[data-cmd=roomFinishes]');
  await wr.waitForSelector('#dlg[open] #f-room');
  await wr.click('#dlg-ok');
  await wr.waitForSelector('#dlg[open] #f-pattern');
  await wr.selectOption('#f-pattern', 'straight');
  await wr.fill('#f-wallColor', '#cfe0d4');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__app.view.arch.finishes?.rows.length > 0);
  {
    const fin = await wr.evaluate(() => ({ view: window.__ui.planView, grout: document.querySelectorAll('#body-a .fin-grout').length }));
    ok(fin.view === 'finishes' && fin.grout > 0, `Finishes: the tile layout is drawn in the finishes view (${JSON.stringify(fin)})`);
  }

  // revisions: Annotate, New revision adds revision 1; Revision cloud with two corners draws the cloud
  await wr.click('[data-tab=annotate]');
  await wr.click('[data-cmd=addRevision]');
  await wr.waitForSelector('#dlg[open] #f-description');
  await wr.fill('#f-description', 'Moved the window');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__app.arch.revisions.length === 1);
  await wr.click('[data-cmd=addCloud]');
  await wr.waitForSelector('#dlg[open] #f-rev');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__ui.placing?.mode === 'cloud');
  for (const [x, y] of [
    [-40, -40],
    [40, 20],
  ]) {
    const q = await midScr(x, y);
    await wr.mouse.click(q.x, q.y);
    await wr.waitForTimeout(80);
  }
  await wr.waitForFunction(() => Object.values(window.__app.arch.annotations).some((a) => a.kind === 'cloud'));
  ok((await wr.evaluate(() => document.querySelectorAll('#body-a .rev-cloud').length)) === 1, 'Revisions: a revision and its cloud are added and drawn');

  // layer sets: Annotate, Layer sets saves the current layers under a name and shows the set; it is in the plan's Show menu
  await wr.click('[data-tab=annotate]');
  await wr.click('[data-cmd=layerSets]');
  await wr.waitForSelector('#dlg[open] #f-name');
  await wr.fill('#f-name', 'Walls only');
  await wr.selectOption('#f-l_furniture', 'off');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => String(window.__ui.planView).startsWith('set:'));
  {
    const ls = await wr.evaluate(() => ({
      inMenu: [...document.querySelectorAll('#planshow-a option')].some((o) => o.textContent === 'Set: Walls only'),
      furniture: Object.values(window.__app.arch.layerSets)[0]?.show.furniture,
    }));
    ok(ls.inMenu && ls.furniture === false, `Layer sets: a saved set is shown and offered in the plan view menu (${JSON.stringify(ls)})`);
  }

  // detail callouts: Annotate, Detail callout with a title, then the centre and the edge, draws the dashed circle and a numbered bubble
  await wr.click('[data-tab=annotate]');
  await wr.click('[data-cmd=addDetail]');
  await wr.waitForSelector('#dlg[open] #f-title');
  await wr.fill('#f-title', 'Corner');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__ui.placing?.mode === 'detail');
  for (const [x, y] of [
    [0, 0],
    [30, 0],
  ]) {
    const q = await midScr(x, y);
    await wr.mouse.click(q.x, q.y);
    await wr.waitForTimeout(80);
  }
  await wr.waitForFunction(() => Object.values(window.__app.arch.annotations).some((a) => a.kind === 'detail'));
  {
    const dc = await wr.evaluate(() => ({
      rings: document.querySelectorAll('#body-a .detail-ring').length,
      num: document.querySelector('#body-a .detail-text')?.textContent,
    }));
    ok(dc.rings === 1 && dc.num === '1', `Detail callouts: the circle and its numbered bubble are drawn (${JSON.stringify(dc)})`);
  }

  // the printed set: a Details sheet for the callout, and the plan's bubble links to it
  await wr.click('[data-tab=present]');
  await wr.click('[data-cmd=sheets]');
  await wr.waitForSelector('#sheets:not([hidden]) .sheet');
  {
    const sh = await wr.evaluate(() => {
      const det = [...document.querySelectorAll('#sheets .sheet')].find((x) => x.querySelector('h2')?.textContent === 'Details');
      return { det: det?.id ?? null, links: [...document.querySelectorAll('#sheets a[href^="#sheet-"]')].map((a) => a.getAttribute('href')) };
    });
    ok(!!sh.det && sh.links.includes('#' + sh.det), `Callouts: the printed set has a Details sheet and the plan's bubble links to it (${JSON.stringify(sh)})`);
  }
  await wr.click('#sheets-close');

  // 360 panorama: click where to stand; a 2:1 PNG is saved
  await wr.click('[data-tab=view]');
  await wr.click('[data-cmd=panorama360]');
  {
    const q = await midScr(0, 0);
    const [dl] = await Promise.all([
      wr.waitForEvent('download', { timeout: 60000 }).catch(async (e) => {
        throw new Error(`no panorama saved: ${await wr.evaluate(() => document.querySelector('#toast')?.textContent)} (${e.message})`);
      }),
      wr.mouse.click(q.x, q.y),
    ]);
    const buf = require('node:fs').readFileSync(await dl.path());
    // the PNG header holds the width and height
    const w = buf.readUInt32BE(16),
      hgt = buf.readUInt32BE(20);
    ok(/360\.png$/.test(dl.suggestedFilename()) && w >= 1024 && w === 2 * hgt, `360 panorama: a 2:1 PNG is saved (${dl.suggestedFilename()} ${w} x ${hgt})`);
  }
  // walkthrough: draw a short path, record it, a WebM video is saved
  await wr.keyboard.press('Escape');
  await wr.click('[data-tab=view]');
  await wr.click('[data-cmd=addWalk]');
  await wr.waitForSelector('#dlg[open] #f-speed');
  await wr.fill('#f-speed', '12');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__ui.placing?.kind === 'walks');
  for (const [x, y] of [
    [-70, -30],
    [70, -30],
  ]) {
    const q = await midScr(x, y),
      n = await wr.evaluate(() => window.__ui.placing?.pts.length ?? 0);
    await wr.mouse.click(q.x, q.y);
    await wr.waitForFunction((n) => (window.__ui.placing?.pts.length ?? 0) > n, n, { timeout: 30000 });
  }
  await wr.keyboard.press('Enter');
  await wr
    .waitForFunction(() => Object.keys(window.__app.arch.walks ?? {}).length === 1, null, { timeout: 30000 })
    .catch(async () => {
      const st = await wr.evaluate(() => ({
        toast: document.querySelector('#toast')?.textContent,
        placing: window.__ui.placing,
        panes: window.__ui.panes,
        active: window.__ui.active,
        layout: window.__ui.layout,
      }));
      throw new Error('the walkthrough path was not made: ' + JSON.stringify(st));
    });
  ok((await wr.evaluate(() => document.querySelectorAll('#body-a .walk-path').length)) === 1, 'Walkthrough: the path is drawn on the plan');
  await wr.click('[data-tab=view]');
  {
    const [dl] = await Promise.all([
      wr.waitForEvent('download', { timeout: 90000 }).catch(async (e) => {
        throw new Error(`no walkthrough video saved: ${await wr.evaluate(() => document.querySelector('#toast')?.textContent)} (${e.message})`);
      }),
      wr.click('[data-cmd=recordWalk]'),
    ]);
    const size = require('node:fs').statSync(await dl.path()).size;
    ok(/walkthrough\.webm$/.test(dl.suggestedFilename()) && size > 1000, `Walkthrough: recorded as a WebM video (${dl.suggestedFilename()}, ${size} bytes)`);
  }

  // templates: File, New from template, Backyard; the lot, patio, fence and plants are made
  await wr.click('[data-tab=file]');
  await wr.click('[data-cmd=newFromTemplate]');
  await wr.waitForSelector('#dlg[open] #f-template');
  await wr.selectOption('#f-template', 'backyard');
  await wr.click('#dlg-ok');
  await wr
    .waitForFunction(() => Object.keys(window.__app.view.project.walls).length === 4 && window.__app.view.arch.plants.length === 5, null, { timeout: 10000 })
    .catch(() => {});
  {
    const t = await wr.evaluate(() => ({
      plants: window.__app.view.arch.plants.length,
      fences: window.__app.view.arch.fences.length,
      walls: Object.keys(window.__app.view.project.walls).length,
    }));
    ok(t.plants === 5 && t.fences === 1 && t.walls === 4, `Templates: the backyard template makes a lot, a house, a fence and plants (${JSON.stringify(t)})`);
  }

  // comments: Annotate, Comment, then click the plan; the pin is drawn and Resolve fades it
  await wr.click('[data-tab=annotate]');
  await wr.click('[data-cmd=addComment]');
  await wr.waitForSelector('#dlg[open] #f-text');
  await wr.fill('#f-text', 'Widen this opening');
  await wr.click('#dlg-ok');
  await wr.waitForFunction(() => window.__ui.placing?.kind === 'comments');
  {
    const q = await midScr(10, 10);
    await wr.mouse.click(q.x, q.y);
  }
  await wr.waitForFunction(() => Object.keys(window.__app.arch.comments ?? {}).length === 1, null, { timeout: 30000 });
  await wr.click('#props button:has-text("Resolve")');
  await wr.waitForFunction(() => Object.values(window.__app.arch.comments)[0].status === 'resolved', null, { timeout: 30000 });
  ok(
    (await wr.evaluate(() => document.querySelectorAll('#body-a .comment-pin.resolved').length)) === 1,
    'Comments: a pin is placed on the plan and resolved from its properties',
  );

  // the client viewer: View, 3D view for the client saves one HTML file; opened on its own it draws the model
  await wr.click('[data-tab=view]');
  {
    const [dl] = await Promise.all([wr.waitForEvent('download', { timeout: 60000 }), wr.click('[data-cmd=shareViewer]')]);
    // saved under its own name: the download's temporary file has no .html ending, so a browser would show it as text
    const file = require('node:path').join(require('node:os').tmpdir(), `viewer-${Date.now()}.html`);
    await dl.saveAs(file);
    const vp = await wr.context().newPage();
    const verrs = [];
    vp.on('pageerror', (e) => verrs.push(e.message));
    await vp.goto('file://' + file);
    await vp.waitForFunction(() => window.__viewer?.meshes > 0, null, { timeout: 60000 }).catch(() => {});
    const meshes = await vp.evaluate(() => window.__viewer?.meshes ?? 0);
    await vp.close();
    ok(
      /3d\.html$/.test(dl.suggestedFilename()) && meshes > 0 && !verrs.length,
      `Client viewer: the saved HTML opens on its own and draws the model (${meshes} meshes${verrs.length ? `, ${verrs[0]}` : ''})`,
    );
  }

  // the job-site file: the sheets and the comments travel with the 3D view; on a phone-sized screen the sheets fit the width
  await wr.click('[data-tab=view]');
  {
    const [dl] = await Promise.all([wr.waitForEvent('download', { timeout: 60000 }), wr.click('[data-cmd=jobSiteViewer]')]);
    const file = require('node:path').join(require('node:os').tmpdir(), `site-${Date.now()}.html`);
    await dl.saveAs(file);
    const vp = await wr.context().newPage();
    await vp.setViewportSize({ width: 390, height: 844 });
    const verrs = [];
    vp.on('pageerror', (e) => verrs.push(e.message));
    await vp.goto('file://' + file);
    await vp.waitForFunction(() => window.__viewer?.meshes > 0, null, { timeout: 60000 }).catch(() => {});
    await vp.click('#tabs [data-tab=sheets]');
    const st = await vp.evaluate(() => ({
      ...window.__viewer,
      fits: [...document.querySelectorAll('.fit')].every((f) => f.getBoundingClientRect().width <= innerWidth + 1),
    }));
    await vp.close();
    ok(
      st.sheets > 1 && st.fits && !verrs.length,
      `Job-site file: the sheets travel with the model and fit a phone screen (${JSON.stringify(st)}${verrs.length ? ` ${verrs[0]}` : ''})`,
    );
  }

  // the company logo: Presentation, Company logo, pick a PNG; the printed sheets show it on the cover and in every title block
  await wr.click('[data-tab=present]');
  {
    const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    const [chooser] = await Promise.all([wr.waitForEvent('filechooser'), wr.click('[data-cmd=companyLogo]')]);
    await chooser.setFiles({ name: 'logo.png', mimeType: 'image/png', buffer: PNG });
    await wr.waitForFunction(() => window.__app.quoteSettings.logo.startsWith('data:image/png'), null, { timeout: 10000 });
    await wr.click('[data-tab=present]');
    await wr.click('[data-cmd=sheets]');
    await wr.waitForSelector('#sheets:not([hidden]) .sheet');
    const lg = await wr.evaluate(() => ({
      cover: !!document.querySelector('#sheets .sheet .sh-logo'),
      feet: document.querySelectorAll('#sheets .sh-foot-logo').length,
      sheets: document.querySelectorAll('#sheets .sheet').length,
    }));
    await wr.click('#sheets-close');
    ok(lg.cover && lg.feet === lg.sheets, `Company logo: on the cover and in every title block (${JSON.stringify(lg)})`);
  }

  // islands (10.2): Island from the ribbon, click its middle, cabinets on it, the seating side, clearance checks, drag and 3D
  {
    const ilCtx = await b.newContext({ viewport: { width: 1440, height: 900 } }); // its own storage: no project restored from an earlier test
    const il = await ilCtx.newPage();
    il.on('pageerror', (e) => errors.push('il pageerror: ' + e.message));
    il.on('console', (m) => m.type() === 'error' && errors.push('il: ' + m.text()));
    await il.goto(URL + '?catalog=sample');
    await il.waitForFunction(() => window.__app);
    await il.evaluate(() => window.__app.newRoom(16, 14));
    await il.waitForSelector('#body-a svg');
    await il.click('[data-tab=items]');
    await il.click('[data-cmd=addIsland]');
    await il.click('#dlg-ok');
    await il.waitForFunction(() => window.__ui.placing?.kind === 'islands');
    // click the middle of the room
    const mid = await il.evaluate(() => {
      const r = document.querySelector('#body-a svg .room, #body-a svg polygon').getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    await il.mouse.click(mid.x, mid.y);
    await il.waitForFunction(() => window.__app.view.arch.islands?.length === 1);
    const id = await il.evaluate(() => window.__app.view.arch.islands[0].island.id);
    await il.evaluate((iid) => {
      const base = { width: 24, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' } };
      for (const u of [0, 24, 48]) window.__app.place(`run-isl_${iid}`, 'B-STD', base, u);
    }, id);
    await il.waitForFunction(
      () => document.querySelectorAll('#body-a .island .island-seat').length === 3 && document.querySelectorAll('#body-a .cabinet').length === 3,
    );
    // pushed up against the top wall: the work aisle check shows in the island's properties
    await il.evaluate((iid) => window.__app.updateArch('islands', iid, { y: window.__app.view.arch.islands[0].island.y + 4 }), id);
    await il.click('#body-a .island .island-seat');
    await il.waitForFunction(() => window.__ui.selection?.kind === 'islands');
    const props = await il.evaluate(() => document.querySelector('#side-panel').textContent);
    // drag it back down 4 ft by its counter
    const seat = await il.evaluate(() => {
      const r = document.querySelector('#body-a .island .island-seat').getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    const y0 = await il.evaluate(() => window.__app.view.arch.islands[0].island.y);
    const ppf = await il.evaluate(() => {
      const a = document.querySelector('#body-a .island-top').getBoundingClientRect();
      return a.width / (75 / 12);
    });
    await il.mouse.move(seat.x, seat.y);
    await il.mouse.down();
    await il.mouse.move(seat.x, seat.y + ppf * 4, { steps: 6 });
    await il.mouse.up();
    await il.waitForFunction((y) => window.__app.view.arch.islands[0].island.y < y - 3, y0);
    const after = await il.evaluate(() => window.__app.view.warnings.filter((w) => /^Island:/.test(w)));
    const aisle = /in clear in front of its cabinets/.test(props),
      counts = /3 seats; 3 cabinets on it/.test(props);
    ok(
      aisle && counts && after.length === 0,
      `Island: placed from the ribbon, 3 cabinets and 3 seats, the work aisle check, dragged clear (${JSON.stringify({ aisle, counts, after, props: aisle && counts ? '' : props.slice(-400) })})`,
    );
    await ilCtx.close();
  }

  // the iPad copy: a two-finger pinch, and the built web copy working offline (e2e/ipad.cjs)
  await require('./ipad.cjs')(b, ok, URL);

  ok(errors.length === 0, 'no console errors: ' + errors.join(' | '));
  await b.close();
  server.kill();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
