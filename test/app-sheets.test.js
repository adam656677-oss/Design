import test from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { defaultConfig } from '../app/catalogUi.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { composeCatalogs } from '../src/catalog/compose.js';
import { buildSheets } from '../app/sheets.js';

const load = (f) => importCatalog(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
const mixed = composeCatalogs(load('kraftmaid-2022-23-slice.json'), load('shop-catalog.json'));
const titles = (pages) => pages.map((p) => p.title);
const built = (extra = () => {}) => {
  const app = createApp({ catalog: mixed, name: 'Kitchen <&> "Lee"' }); app.newRoom(14, 10);
  const run = app.view.runs[0].id;
  app.place(run, 'B1D', defaultConfig(mixed, 'B1D'), 0); app.place(run, 'SB-BASE', defaultConfig(mixed, 'SB-BASE'), 24);
  extra(app);
  return app;
};

test('an empty room is a cover and a floor plan', () => {
  const app = createApp({ catalog: mixed }); app.newRoom(12, 10);
  const pages = buildSheets(app.view, { catalog: mixed, date: '2026-11-12' });
  assert.deepEqual(titles(pages), ['Cover', 'Floor plan']);
  assert.match(pages[1].html, /<svg/);
});

test('cabinets add elevations, an item list and (for shop-built ones) a cut list', () => {
  const app = built();
  const pages = buildSheets(app.view, { catalog: mixed, date: '2026-11-12' });
  assert.deepEqual(titles(pages), ['Cover', 'Floor plan', 'Elevations', 'Item list', 'Cut list summary', 'Cut list parts']);
  assert.match(pages[2].html, /Wall 1/); assert.match(pages[3].html, /CB24/); assert.match(pages[5].html, /Side/);
  pages.forEach((p, i) => { assert.equal(p.number, i + 1); assert.equal(p.count, pages.length); assert.match(p.html, new RegExp(`Sheet ${i + 1} of ${pages.length}`)); assert.match(p.html, /2026-11-12/); });
});

test('countertops, trim and checks get their own sheets only when there is something to say', () => {
  const app = built((a) => { a.setSurfaces({ on: true }); a.setTrim({ on: true }); });
  const t = titles(buildSheets(app.view, { catalog: mixed }));
  assert.ok(t.includes('Countertops and trim'));
  assert.ok(!t.includes('Checks'));
  const bad = built((a) => a.place(a.view.runs[0].id, 'SB-BASE', { ...defaultConfig(mixed, 'SB-BASE'), options: { construction: 'face-frame', doors: '2', drawers: '4', shelves: '0' } }, 72));
  assert.ok(titles(buildSheets(bad.view, { catalog: mixed })).includes('Checks'));
});

test('long lists run onto more pages and every page says which it is', () => {
  const app = createApp({ catalog: mixed }); app.newRoom(60, 20);
  const run = app.view.runs[0].id;
  for (let i = 0; i < 28; i++) app.place(run, 'SB-BASE', { ...defaultConfig(mixed, 'SB-BASE'), width: 9 + i }, undefined);      // 28 different widths: 28 item-list lines
  const pages = buildSheets(app.view, { catalog: mixed });
  const lists = pages.filter((p) => /^Item list/.test(p.title)), parts = pages.filter((p) => /^Cut list parts/.test(p.title));
  assert.ok(lists.length >= 2 && parts.length >= 2, titles(pages).join(', '));
  assert.ok(lists.every((p) => /Item list \d/.test(p.title)));
});

test('names are escaped: no markup from the project or a cabinet gets through', () => {
  const app = built();
  const pages = buildSheets(app.view, { catalog: mixed, projectName: 'Kitchen <img src=x onerror=alert(1)> & "Lee"' });
  for (const p of pages) { assert.ok(!/<img/i.test(p.html), p.title); assert.ok(!/onerror=alert/.test(p.html.replace(/&lt;img src=x onerror=alert\(1\)&gt;/g, ''))); }
  assert.match(pages[0].html, /Kitchen &lt;img src=x onerror=alert\(1\)&gt; &amp; &quot;Lee&quot;/);
});

test('an unpriced catalog shows no prices in the item list; a priced one does', () => {
  const app = built();
  assert.ok(!/\$\d/.test(buildSheets(app.view, { catalog: mixed }).find((p) => p.title === 'Item list').html));
  const priced = JSON.parse(JSON.stringify(load('sample-catalog.json')));
  const a = createApp({ catalog: importCatalog(JSON.stringify(priced)) }); a.newRoom(12, 10);
  a.place(a.view.runs[0].id, 'B-STD', { width: 24, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' } });
  assert.match(buildSheets(a.view, { catalog: importCatalog(JSON.stringify(priced)) }).find((p) => p.title === 'Item list').html, /\$\d/);
});
