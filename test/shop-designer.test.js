import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { defaultConfig } from '../app/catalogUi.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { effectiveDesign, normalizeDesign, shopInput, frontLayout, describeDesign } from '../src/cabinets/shopCutList.js';

const shop = importCatalog(readFileSync(new URL('../data/shop-catalog.json', import.meta.url), 'utf8'));
const room = () => {
  const app = createApp({ catalog: shop });
  app.newRoom(14, 10);
  return app;
};
const put = (app, sku, width, options = {}, u) => {
  const cfg = defaultConfig(shop, sku);
  cfg.width = width ?? cfg.width;
  cfg.options = { ...cfg.options, ...options };
  app.place(app.view.runs[0].id, sku, cfg, u);
  return app.view.runs[0].items.at(-1).id;
};
const full = (o = {}) => ({
  construction: 'frameless',
  doorStyle: 'overlay',
  doors: 2,
  shelves: 1,
  drawers: [],
  falseFronts: [],
  mullions: { vertical: 0, horizontal: 0 },
  ...o,
});
const part = (app, name) => app.view.cutList.cutList.filter((r) => r.name === name);

test('a cabinet with no design is described by its catalog options', () => {
  const app = room();
  put(app, 'SB-BASE', 24, { doors: '2', drawers: '2', shelves: '0' });
  const d = effectiveDesign(app.view.runs[0].items[0]);
  assert.equal(d.custom, false);
  assert.deepEqual(d.drawers, [6, 6]);
  assert.equal(d.doors, 2);
  assert.equal(d.shelves, 0);
});

test('mixed drawer heights, a false front and mullions reach the parts', () => {
  const app = room();
  const id = put(app, 'SB-BASE', 30, { doors: '2', drawers: '0', shelves: '0' });
  app.setDesign(app.view.runs[0].id, id, full({ drawers: [4, 6, 9], falseFronts: [3], mullions: { vertical: 1, horizontal: 1 } }));
  assert.equal(app.history.labels.at(-1), 'Design cabinet');
  const fronts = part(app, 'Drawer front 1').concat(part(app, 'Drawer front 2'), part(app, 'Drawer front 3'));
  assert.deepEqual(
    fronts.map((r) => (r.width < r.length ? r.width : r.length)).sort((a, b) => a - b),
    [4, 6, 9],
  ); // three different heights
  assert.equal(part(app, 'False front 1').length, 1);
  assert.ok(part(app, 'Mullion (vertical)').length > 0 && part(app, 'Mullion (horizontal)').length > 0);
  assert.equal(part(app, 'Door')[0].length < 30 - 3 - 6 - 9 - 4 + 1, true); // the doors shrank to what is left
  assert.equal(app.view.warnings.length, 0);
});

test('face-frame designs take the door style', () => {
  const app = room();
  const id = put(app, 'SB-BASE', 30, { construction: 'face-frame', doors: '2', drawers: '0' });
  const run = app.view.runs[0].id;
  app.setDesign(run, id, full({ construction: 'face-frame', doorStyle: 'inset' }));
  const inset = part(app, 'Door')[0].width;
  app.setDesign(run, id, full({ construction: 'face-frame', doorStyle: 'overlay' }));
  assert.notEqual(part(app, 'Door')[0].width, inset);
});

test('a design the cabinet cannot be built with is refused and adds no step', () => {
  const app = room();
  const id = put(app, 'SB-BASE', 24);
  const n = app.history.labels.length;
  assert.throws(() => app.setDesign(app.view.runs[0].id, id, full({ construction: 'face-frame', drawers: [9, 9, 9, 9], doors: 2 })), /no room for doors/);
  assert.throws(() => app.setDesign(app.view.runs[0].id, id, full({ doors: 0, mullions: { vertical: 1, horizontal: 0 } })), /Mullions need doors/);
  assert.throws(() => app.setDesign(app.view.runs[0].id, id, full({ drawers: [0] })), /Drawers: every height/);
  assert.throws(() => app.setDesign(app.view.runs[0].id, id, full({ doors: 9 })), /Doors must be/);
  assert.equal(app.history.labels.length, n);
  assert.equal(app.view.runs[0].items[0].design, undefined);
});

test('only shop-built cabinets can be designed; a wall cabinet has no drawers', () => {
  const app = room();
  const w = put(app, 'SB-WALL', 30, {}, 0);
  assert.throws(() => app.setDesign(app.view.runs[0].id, w, full({ drawers: [6] })), /no drawers/);
  assert.throws(() => app.setDesign(app.view.runs[0].id, 'nope', full()), /No cabinet/);
});

test('going back to the catalog options drops the design; undo restores it', () => {
  const app = room();
  const id = put(app, 'SB-BASE', 24, { doors: '2', drawers: '0', shelves: '1' });
  const run = app.view.runs[0].id;
  app.setDesign(run, id, full({ doors: 1, shelves: 3 }));
  assert.equal(part(app, 'Shelf')[0].qty, 3);
  app.setDesign(run, id, null);
  assert.equal(app.history.labels.at(-1), 'Reset cabinet design');
  assert.equal(app.view.runs[0].items[0].design, undefined);
  assert.equal(part(app, 'Shelf')[0].qty, 1);
  app.undo();
  assert.equal(app.view.runs[0].items[0].design.shelves, 3);
});

test('a designed cabinet is its own line in the item list and keeps its design through resize, move and save', () => {
  const app = room();
  const a = put(app, 'SB-BASE', 24, {}, 0),
    b = put(app, 'SB-BASE', 24, {}, 24);
  const run = app.view.runs[0].id;
  assert.equal(app.view.schedule.rows.length, 1);
  app.setDesign(run, b, full({ shelves: 2 }));
  assert.equal(app.view.schedule.rows.length, 2);
  app.resize(run, b, 30);
  assert.equal(app.view.runs[0].items.find((i) => i.id === b).design.shelves, 2);
  const moved = app.moveTo(run, b, app.view.runs[1].id, 0);
  assert.equal(app.view.runs[1].items.find((i) => i.id === moved).design.shelves, 2);
  const c = createApp({ catalog: shop });
  c.load(app.save());
  assert.equal(c.view.runs[1].items[0].design.shelves, 2);
  assert.equal(
    part(c, 'Shelf').reduce((n, r) => n + r.qty, 0),
    3,
  ); // one plain cabinet with 1 shelf and the designed one with 2
  void a;
});

test('the front layout: false front, drawers, then doors in what is left, mullion counts, toe kick', () => {
  const app = room();
  const id = put(app, 'SB-BASE', 30, {});
  app.setDesign(app.view.runs[0].id, id, full({ drawers: [6, 9], falseFronts: [3], mullions: { vertical: 2, horizontal: 1 } }));
  const L = frontLayout(shopInput(app.view.runs[0].items[0]));
  assert.deepEqual(
    L.rects.map((r) => r.kind),
    ['falseFront', 'drawer', 'drawer', 'door', 'door', 'toe'],
  );
  const [ff, d1, d2, door1] = L.rects;
  assert.equal(ff.h, 3);
  assert.equal(d1.h, 6);
  assert.equal(d2.h, 9);
  assert.ok(ff.y < d1.y && d1.y < d2.y && d2.y < door1.y);
  assert.deepEqual(door1.bars, { vertical: 2, horizontal: 1 });
  const toe = L.rects.at(-1);
  assert.equal(toe.y + toe.h, 34.5);
  for (const r of L.rects.slice(0, -1)) assert.ok(r.x >= 0 && r.x + r.w <= 30 && r.y >= 0 && r.y + r.h <= 34.5 - 4.5 + 1e-9, JSON.stringify(r));
});

test('the description reads as one line', () => {
  assert.equal(describeDesign(full({ drawers: [6, 9], falseFronts: [3], shelves: 1 })), 'Frameless; 2 doors; false front 3"; drawers 6", 9"; 1 shelf');
  assert.equal(
    describeDesign(full({ construction: 'face-frame', doorStyle: 'inset', doors: 1, shelves: 2, mullions: { vertical: 1, horizontal: 2 } })),
    'Face frame, inset; 1 door with 1 × 2 mullions; 2 shelves',
  );
});

test('design values are rounded to sixteenths and limits are checked', () => {
  assert.deepEqual(normalizeDesign(full({ drawers: [6.51] })).drawers, [6.5]);
  assert.throws(() => normalizeDesign(full({ drawers: [1, 1, 1, 1, 1, 1, 1] })), /at most 6/);
  assert.throws(() => normalizeDesign({ ...full(), construction: 'x' }), /Construction/);
  assert.throws(() => normalizeDesign(full({ doorStyle: 'x' })), /Door style/);
});

// ---- odd sizes and the sink base
import { dimValues } from '../app/catalogUi.js';
import { validateCatalog } from '../src/catalog/catalog.js';
import { reshapeCabinet } from '../src/cabinets/run.js';

test('the shop catalog offers half-inch heights and depths and starts at the usual size', () => {
  assert.ok(dimValues(shop.products.find((p) => p.sku === 'SB-BASE').dims.height).includes(33));
  for (const [sku, h, d] of [
    ['SB-BASE', 34.5, 24],
    ['SB-SINK', 34.5, 24],
    ['SB-WALL', 30, 12],
    ['SB-TALL', 84, 24],
  ]) {
    const cfg = defaultConfig(shop, sku);
    assert.deepEqual([cfg.height, cfg.depth], [h, d], sku);
  }
  assert.equal(defaultConfig(shop, 'SB-SINK').width, 36);
});

test('catalog defaults and design are checked', () => {
  const bad = JSON.parse(JSON.stringify(shop));
  bad.products[0].defaults = { height: 50 };
  bad.products[1].defaults = { colour: 1 };
  bad.products[2].design = 'x';
  const problems = validateCatalog(bad);
  assert.ok(problems.some((p) => /default height 50 is not an offered size/.test(p)));
  assert.ok(problems.some((p) => /unknown size "colour"/.test(p)));
  assert.ok(problems.some((p) => /design must be an object/.test(p)));
  assert.deepEqual(validateCatalog(shop), []);
});

test('a placed cabinet can change height and depth; a wall cabinet keeps its bottom', () => {
  const app = room();
  const b = put(app, 'SB-BASE', 24);
  const w = put(app, 'SB-WALL', 30, {}, 0);
  const run = app.view.runs[0].id;
  app.reshape(run, b, { height: 36, depth: 21 });
  const it = app.view.runs[0].items.find((i) => i.id === b);
  assert.deepEqual([it.top - it.bottom, it.depth, it.width], [36, 21, 24]);
  assert.equal(app.history.labels.at(-1), 'Resize cabinet');
  assert.equal(part(app, 'Side').find((r) => r.length === 36).width, 20.25); // carcass depth 21 less the 3/4 in front
  app.reshape(run, w, { height: 36 });
  const wall = app.view.runs[0].items.find((i) => i.id === w);
  assert.deepEqual([wall.bottom, wall.top], [54, 90]);
  assert.throws(() => app.reshape(run, b, { height: 50 }), /not offered|height/i);
  assert.equal(app.view.runs[0].items.find((i) => i.id === b).top, 36);
});

test('reshaping keeps the design, and the cut list follows the new size', () => {
  const app = room();
  const b = put(app, 'SB-BASE', 24);
  const run = app.view.runs[0].id;
  app.setDesign(run, b, full({ drawers: [6, 6], doors: 0 }));
  const before = part(app, 'Drawer front 1')[0].length;
  app.reshape(run, b, { width: 30 });
  assert.equal(app.view.runs[0].items[0].design.drawers.length, 2);
  assert.ok(part(app, 'Drawer front 1')[0].length > before);
});

test('a shop sink base starts with a false front, has a sink cutout, and "start again" keeps the false front', () => {
  const app = room();
  const s = put(app, 'SB-SINK', 36);
  const run = app.view.runs[0].id;
  const it = app.view.runs[0].items[0];
  assert.deepEqual(it.design, { falseFronts: [5] });
  assert.deepEqual(it.sink, { bowls: 1 });
  assert.equal(it.code, 'CSB36');
  assert.deepEqual(
    part(app, 'False front 1').map((r) => r.qty),
    [1],
  );
  assert.equal(part(app, 'Door')[0].qty, 2);
  app.setSurfaces({ on: true });
  assert.equal(app.view.surfaces.tops[0].cutouts.length, 1);
  app.setDesign(run, s, full({ falseFronts: [], doors: 2, shelves: 1 }));
  assert.equal(part(app, 'False front 1').length, 0);
  app.setDesign(run, s, null);
  assert.deepEqual(app.view.runs[0].items[0].design, { falseFronts: [5] });
  assert.equal(part(app, 'False front 1').length, 1);
});

test('reshapeCabinet on a catalog of fixed sizes still refuses sizes it does not offer', () => {
  const sample = importCatalog(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
  const a = createApp({ catalog: sample });
  a.newRoom(14, 10);
  a.place(a.view.runs[0].id, 'B-STD', { width: 24, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' } });
  assert.throws(() => a.reshape(a.view.runs[0].id, a.view.runs[0].items[0].id, { height: 36 }), /height/i);
  void reshapeCabinet;
});
