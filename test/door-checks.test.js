import test from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { defaultConfig } from '../app/catalogUi.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { doorLayout, doorSwingProblems } from '../src/cabinets/doorChecks.js';

const km = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));
const shop = importCatalog(readFileSync(new URL('../data/shop-catalog.json', import.meta.url), 'utf8'));

// a lone wall run (no other walls), with cabinets described just enough for the door check
const wallRun = (items) => ({ id: 'r', lengthIn: 120, link: { origin: { x: 0, y: 0 }, dir: { x: 1, y: 0 } }, items });
const cab = (id, u, width, o = {}) => ({ id, sku: id.toUpperCase(), code: id.toUpperCase(), type: 'wall', u, width, depth: 12, bottom: 54, top: 84, snapshot: { name: 'Wall Single Door', options: { hand: 'R' } }, ...o });
const tall = (id, u) => ({ id, sku: id, code: id, type: 'tall', u, width: 24, depth: 24, bottom: 0, top: 84, snapshot: { name: 'Pantry', options: {} } });

test('which cabinets have a known door layout', () => {
  assert.deepEqual(doorLayout(cab('a', 0, 24)), { count: 1, hinge: 'left' });                                 // R: hinged on the right as you face it = the low-u side
  assert.deepEqual(doorLayout(cab('a', 0, 24, { snapshot: { name: 'Wall Single Door', options: { hand: 'L' } } })), { count: 1, hinge: 'right' });
  assert.deepEqual(doorLayout(cab('a', 0, 36, { snapshot: { name: 'Base Double Door', options: {} } })), { count: 2, hinge: null });
  assert.equal(doorLayout(cab('a', 0, 18, { snapshot: { name: 'Base Four Drawer', options: {} } })), undefined);        // drawers: no doors
  assert.equal(doorLayout(cab('a', 0, 36, { corner: { kind: 'blind' } })), undefined);
  assert.equal(doorLayout(cab('a', 0, 3, { type: 'filler' })), undefined);
});

// two walls that meet at a corner (A along +x, B up +y from A's end), hand-made so the cabinets are exactly where the test says
const runA = (items) => ({ id: 'a', lengthIn: 120, link: { origin: { x: 0, y: 0 }, dir: { x: 1, y: 0 }, startWall: 0, endWall: 120, startKind: 'inside', endKind: 'inside' }, items });
const runB = (items) => ({ id: 'b', lengthIn: 96, link: { origin: { x: 10, y: 0 }, dir: { x: 0, y: 1 }, startWall: 0, endWall: 96, startKind: 'inside', endKind: 'inside' }, items });
const base = (id, u, width, hand = 'R', o = {}) => ({ id, sku: id, code: id, type: 'base', u, width, depth: 24, bottom: 0, top: 34.5, snapshot: { name: 'Base Single Door', options: { hand } }, ...o });

test('a corner cabinet whose front the next wall\'s cabinet stands in front of cannot open its door', () => {
  for (const hand of ['R', 'L']) assert.deepEqual(doorSwingProblems([runA([base('a1', 96, 24, hand)]), runB([base('b1', 24, 36)])]), ['Door of a1 (wall 1) swings into b1 (wall 2)'], hand);
});

test('a cabinet whose door reach stops short of the other wall\'s cabinets is fine, and so is one at the other end of that wall', () => {
  assert.deepEqual(doorSwingProblems([runA([base('a1', 72, 24)]), runB([base('b1', 24, 36)])]), []);
  assert.deepEqual(doorSwingProblems([runA([base('a1', 96, 24)]), runB([base('b1', 60, 36)])]), []);                // B starts 60 in from the corner: clear of the 47.9 in reach
});

test('only the height of the door matters: a wall cabinet is not blocked by a base cabinet below it', () => {
  const wall = base('w1', 96, 24, 'R', { type: 'wall', bottom: 54, top: 84, depth: 12 });
  assert.deepEqual(doorSwingProblems([runA([wall]), runB([base('b1', 24, 36)])]), []);
});

test('a double door is checked leaf by leaf; drawers and corner cabinets are not checked', () => {
  const dbl = base('d1', 84, 36, 'R', { snapshot: { name: 'Base Double Door', options: {} } });
  assert.deepEqual(doorSwingProblems([runA([dbl]), runB([base('b1', 24, 36)])]), ['Door of d1 (wall 1) swings into b1 (wall 2)']);
  const drawers = base('d1', 96, 24, 'R', { snapshot: { name: 'Base Four Drawer', options: {} } });
  assert.deepEqual(doorSwingProblems([runA([drawers]), runB([base('b1', 24, 36)])]), []);
});

test('a shop-built single door has no hand: it is a problem only if both hinge sides are blocked', () => {
  const shopCab = (u) => ({ ...base('s1', u, 24), sku: 'SB-BASE', snapshot: { vendor: 'shop-built', name: 'Base', options: { construction: 'frameless', doors: '1', drawers: '0', shelves: '0' } } });
  assert.deepEqual(doorSwingProblems([runA([shopCab(96)]), runB([base('b1', 24, 36)])]), ['Door of s1 (wall 1) swings into b1 (wall 2)']);
  assert.deepEqual(doorSwingProblems([runA([shopCab(72)]), runB([base('b1', 24, 36)])]), []);
});

test('in a real room, a corner cabinet whose front is blocked by the next wall\'s cabinet is a check, whichever hand it has', () => {
  for (const hand of ['R', 'L']) {
    const app = createApp({ catalog: km }); app.newRoom(14, 10);
    const r = app.view.runs;
    app.place(r[0].id, 'B1D', { ...defaultConfig(km, 'B1D'), width: 24, options: { hand } }, 0);
    app.place(r[3].id, 'B2D', { ...defaultConfig(km, 'B2D'), width: 36 }, r[3].lengthIn - 24 - 36);
    assert.deepEqual(app.view.warnings, [`Door of B24 ${hand} (wall 1) swings into B36 BUTT (wall 4)`]);
  }
});

test('the same cabinets with room between them raise nothing', () => {
  const app = createApp({ catalog: km }); app.newRoom(14, 10);
  const r = app.view.runs;
  app.place(r[0].id, 'B1D', { ...defaultConfig(km, 'B1D'), width: 24, options: { hand: 'R' } }, 0);
  app.place(r[3].id, 'B2D', { ...defaultConfig(km, 'B2D'), width: 36 }, 0);                                 // the far end of that wall
  assert.deepEqual(app.view.warnings, []);
});

test('shop-built cabinets in a room: two doors side by side along one wall are fine', () => {
  const app = createApp({ catalog: shop }); app.newRoom(14, 10);
  const run = app.view.runs[0].id;
  app.place(run, 'SB-BASE', { ...defaultConfig(shop, 'SB-BASE'), width: 24 }, 0); app.place(run, 'SB-BASE', { ...defaultConfig(shop, 'SB-BASE'), width: 24 }, 24);
  assert.deepEqual(app.view.warnings, []);
});

import { planView } from '../app/planView.js';
test('the plan draws the open doors of the selected cabinet, only when its door layout is known', () => {
  const app = createApp({ catalog: km }); app.newRoom(14, 10);
  const run = app.view.runs[0].id, count = (svg, re) => (svg.match(re) ?? []).length;
  app.place(run, 'B1D', { ...defaultConfig(km, 'B1D'), width: 24, options: { hand: 'R' } }, 0);
  app.place(run, 'B2D', { ...defaultConfig(km, 'B2D'), width: 36 }, 48);
  const [a, b] = app.view.runs[0].items;
  assert.equal(count(planView(app.view).svg, /class="swing"/g), 0);                                         // nothing selected, nothing drawn
  assert.equal(count(planView(app.view, { selection: { type: 'item', runId: run, itemId: a.id } }).svg, /class="swing"/g), 1);
  assert.equal(count(planView(app.view, { selection: { type: 'item', runId: run, itemId: b.id } }).svg, /class="swing"/g), 2);   // a double door: two leaves
  assert.equal(count(planView(app.view, { selection: { type: 'item', runId: run, itemId: a.id }, show: { cabinets: false } }).svg, /class="swing"/g), 0);
});

import { aisleProblems } from '../src/cabinets/doorChecks.js';
test('facing runs of floor cabinets: the clear aisle is the gap between their fronts', () => {
  const place = (heightFt, bases = 24) => {
    const app = createApp({ catalog: km }); app.newRoom(14, heightFt);
    const r = app.view.runs;
    app.place(r[0].id, 'B2D', { ...defaultConfig(km, 'B2D'), width: 36 }, 60);
    app.place(r[2].id, 'B2D', { ...defaultConfig(km, 'B2D'), width: 36 }, 60);
    return app;
  };
  // the room is measured between wall centre lines; the walls are 4 1/2 in thick, so the clear space between them is 4 1/2 in less
  assert.deepEqual(place(10).view.warnings, []);                                  // 115.5 - 48 = 67.5 in
  assert.deepEqual(place(7.375).view.warnings, []);                               // 84 - 48 = 36: exactly the minimum
  const tight = place(6.875);                                                     // 78 - 48 = 30
  assert.equal(tight.view.warnings.length, 1);
  assert.match(tight.view.warnings[0], /^Aisle between wall 1 and wall 3 is 30\.0 in clear, 36 in wanted$/);
});

test('cabinets that do not stand opposite each other, wall cabinets, and walls that meet at a corner do not count', () => {
  const app = createApp({ catalog: km }); app.newRoom(14, 6.5);
  const r = app.view.runs;
  app.place(r[0].id, 'B2D', { ...defaultConfig(km, 'B2D'), width: 36 }, 0);
  app.place(r[2].id, 'B2D', { ...defaultConfig(km, 'B2D'), width: 36 }, 0);       // opposite ends of their walls: never face each other
  assert.deepEqual(app.view.warnings, []);
  app.place(r[2].id, 'W12', { ...defaultConfig(km, 'W12'), height: 30 }, 100);   // a wall cabinet over the aisle
  assert.deepEqual(app.view.warnings, []);
  app.place(r[1].id, 'B2D', { ...defaultConfig(km, 'B2D'), width: 36 }, 0);       // a run at right angles to the others
  assert.ok(!app.view.warnings.some((w) => /Aisle/.test(w)));
  assert.deepEqual(aisleProblems([]), []);
});

import { elevationSvg } from '../src/cabinets/elevation.js';
test('cabinets in the wall elevation carry their id so they can be clicked, and the selected one is marked', () => {
  const app = createApp({ catalog: km }); app.newRoom(14, 10);
  const run = app.view.runs[0].id;
  app.place(run, 'B1D', { ...defaultConfig(km, 'B1D'), width: 24, options: { hand: 'R' } }, 0); app.place(run, 'B2D', { ...defaultConfig(km, 'B2D'), width: 36 }, 30);
  const [a, b] = app.view.runs[0].items;
  const svg = elevationSvg(app.view.runs[0], { selectedId: b.id });
  assert.equal((svg.match(/data-item="/g) ?? []).length, 2);
  assert.match(svg, new RegExp(`class="cabinet base selected" data-item="${b.id}"`)); assert.match(svg, new RegExp(`class="cabinet base" data-item="${a.id}"`));
  assert.ok(!/selected/.test(elevationSvg(app.view.runs[0])));
});
