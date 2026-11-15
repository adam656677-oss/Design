// Anchored dimensions, text and dimension style, saved 3D views, and the order form.
import test from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeAnnotation, resolveAnchors, planAnnotation, normalizeTextStyle, formatDim, normalizeCameras } from '../src/arch/annotations.js';
import { formatLength } from '../src/core/units.js';
import { createApp } from '../app/store.js';
import { defaultConfig } from '../app/catalogUi.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { composeCatalogs } from '../src/catalog/compose.js';
import { buildSheets, orderForm } from '../app/sheets.js';
import { planView } from '../app/planView.js';

const load = (f) => importCatalog(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
const mixed = composeCatalogs(load('kraftmaid-2022-23-slice.json'), load('shop-catalog.json'));

test('a dimension anchored to wall corners follows the wall when it is resized', () => {
  const app = createApp({ catalog: mixed }); app.newRoom(20, 14);
  const bottom = Object.values(app.view.project.walls).find((w) => w.start.y === 0 && w.end.y === 0);
  const id = app.addArch('annotations', { kind: 'dimension', a: { ...bottom.start }, b: { ...bottom.end }, aRef: { wallId: bottom.id, end: 'start' }, bRef: { wallId: bottom.id, end: 'end' }, offset: 2 });
  assert.equal(app.view.arch.annotations.find((p) => p.annotation.id === id).length, 20);
  app.resizeWall(bottom.id, 24);
  assert.equal(app.view.arch.annotations.find((p) => p.annotation.id === id).length, 24, 'the dimension reads the new wall length');
  // the anchors survive a save and load, and a bad anchor is dropped
  const again = createApp({ catalog: mixed }); again.load(app.save());
  assert.deepEqual(again.arch.annotations[id].bRef, { wallId: bottom.id, end: 'end' });
  assert.equal(normalizeAnnotation({ kind: 'dimension', aRef: { wallId: 'w', end: 'middle' } }).aRef, undefined);
  // a point whose wall is gone keeps its last place
  const a = normalizeAnnotation({ kind: 'dimension', a: { x: 1, y: 2 }, b: { x: 5, y: 2 }, aRef: { wallId: 'gone', end: 'start' } });
  assert.deepEqual(resolveAnchors(a, {}).a, { x: 1, y: 2 });
  assert.equal(planAnnotation(resolveAnchors(a, {})).length, 4);
});

test('text style: sizes, dimension ends and length formats are normalized and written', () => {
  assert.deepEqual(normalizeTextStyle({}), { size: 'M', ticks: 'dot', format: 'ftin' });
  assert.deepEqual(normalizeTextStyle({ size: 'L', ticks: 'arrow', format: 'in' }), { size: 'L', ticks: 'arrow', format: 'in' });
  assert.deepEqual(normalizeTextStyle({ size: 'XL', ticks: 'star', format: 'cubits' }), { size: 'M', ticks: 'dot', format: 'ftin' });
  assert.equal(formatDim(12.5, 'imperial', { format: 'in' }, formatLength), '150"');
  assert.equal(formatDim(2 + 3 / 8 / 12, 'imperial', { format: 'in' }, formatLength), '24 3/8"');
  assert.equal(formatDim(12.5, 'imperial', { format: 'decimal' }, formatLength), '12.50 ft');
  assert.equal(formatDim(12.5, 'imperial', { format: 'ftin' }, formatLength), formatLength(12.5, 'imperial'));
  assert.equal(formatDim(12.5, 'metric', { format: 'in' }, formatLength), formatLength(12.5, 'metric'), 'metric display ignores the format');
  // the plan and the sheets take the project's style
  const app = createApp({ catalog: mixed }); app.newRoom(14, 10);
  app.setTextStyle({ size: 'L', format: 'in' });
  const svg = planView(app.view, { fit: { width: 800, height: 600 } }).svg;
  assert.match(svg, /font-size="13\.8"/, 'large text scales the plan text');
  assert.match(svg, /168&quot;/, "wall dimensions are written in inches");
  assert.match(buildSheets(app.view, { catalog: mixed }).find((p) => p.title === "Floor plan").html, /168&quot;/);
  assert.equal(app.history.labels.at(-1), 'Text style');
});

test('saved 3D views are kept in the project, named, and can be forgotten', () => {
  const app = createApp({ catalog: mixed }); app.newRoom(14, 10);
  const id = app.addCamera({ name: 'From the door', position: [3, 2, 5], target: [0, 1, 0] });
  assert.deepEqual(app.view.arch.cameras, [{ id, name: 'From the door', position: [3, 2, 5], target: [0, 1, 0] }]);
  assert.throws(() => app.addCamera({ name: 'Nowhere', position: [1, 2] }), /position and a target/);
  assert.throws(() => app.addCamera({ name: ' ', position: [1, 2, 3], target: [0, 0, 0] }), /name/);
  const again = createApp({ catalog: mixed }); again.load(app.save()); assert.equal(again.view.arch.cameras[0].name, 'From the door');
  assert.deepEqual(normalizeCameras([{ name: 'bad', position: ['x', 1, 2], target: [0, 0, 0] }, 7]), []);
  app.removeCamera(id); assert.equal(app.view.arch.cameras.length, 0);
  assert.throws(() => app.removeCamera(id), /No saved view/);
  // the sheets print the pictures they are given
  const pages = buildSheets(app.view, { catalog: mixed, images: [{ name: 'From the door', dataUrl: 'data:image/png;base64,AAAA' }] });
  const p = pages.find((x) => x.title === '3D views'); assert.ok(p); assert.match(p.html, /<img src="data:image\/png;base64,AAAA" alt="From the door">/);
  assert.ok(pages.find((x) => x.title === 'Cover').html.includes('3D views'), 'the cover lists the sheet');
});

test('the order form groups cabinets by line, counts identical ones together and names their marks', () => {
  const app = createApp({ catalog: mixed, name: 'Order' }); app.newRoom(16, 12);
  const run = app.view.runs[0].id;
  app.place(run, 'B1D', defaultConfig(mixed, 'B1D'), 0); app.place(run, 'B1D', defaultConfig(mixed, 'B1D'), 24); app.place(run, 'SB-BASE', defaultConfig(mixed, 'SB-BASE'), 60);
  const groups = orderForm(app.view, mixed);
  assert.deepEqual(groups.map((g) => [g.line, g.count]), [['KraftMaid', 2], ['Shop-built', 1]]);
  const b1d = groups[0].rows.find((r) => r.code.startsWith('B'));
  assert.equal(b1d.qty, 2); assert.match(b1d.size, /^24" x 34 1\/2" x 24"$/); assert.ok(b1d.marks.split(', ').length === 2 || b1d.marks.length > 0, `marks: ${b1d.marks}`);
  const pages = buildSheets(app.view, { catalog: mixed, date: '2026-11-15' });
  const titles = pages.map((p) => p.title);
  assert.ok(titles.includes('Order form: KraftMaid') && titles.includes('Order form: Shop-built'), titles.join(', '));
  assert.ok(titles.indexOf('Order form: KraftMaid') > titles.indexOf('Item list'), 'the order form follows the item list');
  assert.match(pages.find((p) => p.title === 'Order form: KraftMaid').html, /Door style \/ finish/);
  assert.deepEqual(orderForm(createApp({ catalog: mixed }).view, mixed), [], 'nothing placed, no order form');
});
