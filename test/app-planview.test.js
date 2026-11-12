import test from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { planView, PLAN_VIEWS, cabinetPolygon } from '../app/planView.js';
import { importCatalog } from '../src/catalog/catalog.js';

const catalog = importCatalog(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
const sel = (w) => ({ width: w, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' } });
const count = (s, re) => (s.match(re) ?? []).length;

test('empty project renders a placeholder, not a crash', () => {
  const p = planView(createApp({ catalog }).view);
  assert.match(p.svg, /<svg/);
  assert.match(p.svg, /No walls yet/);
  // the blank sheet still has a real, invertible coordinate system so walls can be drawn on it
  const a = p.toScreen({ x: 3, y: 4 }), w = p.toWorld(a.x, a.y);
  assert.ok(Math.abs(w.x - 3) < 1e-9 && Math.abs(w.y - 4) < 1e-9);
  assert.ok(a.x > 0 && a.x < p.width && a.y > 0 && a.y < p.height);
});

test('the empty-sheet hint can be switched off (used while drawing)', () => {
  const v = createApp({ catalog }).view;
  assert.match(planView(v).svg, /No walls yet/);
  assert.doesNotMatch(planView(v, { hint: false }).svg, /No walls yet/);
});

test('include widens the canvas so points outside the walls can be reached', () => {
  const app = createApp({ catalog }); app.newRoom(12, 10);
  const tight = planView(app.view, { fit: { width: 800, height: 500 } });
  const wide = planView(app.view, { fit: { width: 800, height: 500 }, include: [{ x: -10, y: -10 }, { x: 30, y: 25 }] });
  const inside = (p, pt) => { const s = p.toScreen(pt); return s.x >= 0 && s.x <= p.width && s.y >= 0 && s.y <= p.height; };
  assert.equal(inside(wide, { x: -10, y: -10 }), true); assert.equal(inside(wide, { x: 30, y: 25 }), true);
  assert.equal(inside(tight, { x: 30, y: 25 }), false);
});

test('cabinetPolygon gives the four corners, and labels carry the cabinet id', () => {
  const app = createApp({ catalog }); app.newRoom(12, 10);
  const run = app.view.runs[0]; app.place(run.id, 'B-STD', sel(24), 0);
  const it = app.view.runs[0].items[0], poly = cabinetPolygon(app.view.runs[0], it, 12);
  assert.equal(poly.length, 4);
  const side = Math.hypot(poly[1].x - poly[0].x, poly[1].y - poly[0].y), dep = Math.hypot(poly[3].x - poly[0].x, poly[3].y - poly[0].y);
  assert.ok(Math.abs(side - 2) < 1e-9 && Math.abs(dep - 2) < 1e-9);
  assert.match(planView(app.view).svg, new RegExp(`data-label-for="${it.id}"`));
});

test('room draws four walls, an area label and a length label per wall', () => {
  const app = createApp({ catalog }); app.newRoom(12, 10);
  const p = planView(app.view);
  assert.equal(count(p.svg, /class="wall[ "]/g), 4);
  assert.equal(count(p.svg, /class="dim"/g), 4);
  assert.match(p.svg, /111 sq ft|112 sq ft/);           // 11.625 x 9.625 = 111.9
  assert.match(p.svg, /12'/);
});

test('cabinets and openings are drawn and carry ids for picking', () => {
  const app = createApp({ catalog }); app.newRoom(12, 10);
  const run = app.view.runs[0];
  app.addOpening(run.wallId, 'door', 8, 3);
  app.place(run.id, 'B-STD', sel(24), 0);
  const p = planView(app.view);
  assert.equal(count(p.svg, /class="cabinet/g), 1);
  assert.match(p.svg, new RegExp(`data-item="${app.view.runs[0].items[0].id}"`));
  assert.equal(count(p.svg, /class="opening/g), 1);
});

test('selection is marked and wall-hung cabinets are drawn differently', () => {
  const app = createApp({ catalog }); app.newRoom(12, 10);
  const run = app.view.runs[0];
  app.place(run.id, 'B-STD', sel(24), 0);
  app.place(run.id, 'W-GLS', { width: 24, height: 30, depth: 12, options: { doorStyle: 'glass', finish: 'white' } }, 0);
  const [a, b] = app.view.runs[0].items;
  const wall = [a, b].find((i) => i.bottom > 0);
  const p = planView(app.view, { selection: { type: 'item', runId: run.id, itemId: wall.id } });
  assert.equal(count(p.svg, /class="cabinet [^"]*wallhung/g), 1);
  assert.equal(count(p.svg, /class="cabinet [^"]*selected/g), 1);
});

test('toWorld inverts the drawing transform', () => {
  const app = createApp({ catalog }); app.newRoom(12, 10);
  const p = planView(app.view, { scale: 50, margin: 20 });
  const w = p.toWorld(p.toScreen({ x: 3, y: 4 }).x, p.toScreen({ x: 3, y: 4 }).y);
  assert.ok(Math.abs(w.x - 3) < 1e-9 && Math.abs(w.y - 4) < 1e-9);
});

test('fit scales the plan to the pane and keeps the transform invertible', () => {
  const app = createApp({ catalog }); app.newRoom(12, 10);
  const p = planView(app.view, { fit: { width: 1000, height: 600 } });
  assert.equal(p.width, 1000); assert.equal(p.height, 600);
  const a = p.toScreen({ x: 0, y: 0 }), b = p.toScreen({ x: 12, y: 10 });
  assert.ok(b.x - a.x > 400 && a.y - b.y > 300 && b.x < 1000 && a.y < 600, JSON.stringify([a, b]));
  const w = p.toWorld(b.x, b.y);
  assert.ok(Math.abs(w.x - 12) < 1e-9 && Math.abs(w.y - 10) < 1e-9);
});

test('text from catalog names is escaped', () => {
  const app = createApp({ catalog }); app.newRoom(12, 10);
  app.place(app.view.runs[0].id, 'B-STD', sel(24), 0);
  const v = app.view; v.runs[0].items[0].sku = '<b>&';
  const p = planView(v);
  assert.ok(!p.svg.includes('<b>'));
});

const furnished = () => {
  const app = createApp({ catalog }); app.newRoom(12, 10);
  const run = app.view.runs[0];
  app.addOpening(run.wallId, 'door', 8, 3);
  app.place(run.id, 'B-STD', sel(24), 0);
  return app;
};

test('grid lines are drawn only when asked for, and major lines are marked', () => {
  const app = furnished();
  assert.equal(count(planView(app.view).svg, /class="grid/g), 0);
  const g = planView(app.view, { grid: true, fit: { width: 900, height: 600 } }).svg;
  assert.ok(count(g, /class="grid/g) > 20);
  assert.ok(count(g, /class="grid major"/g) >= 2);
});

test('plan views filter what is drawn: All, No dimensions, Cabinets, Architecture', () => {
  assert.deepEqual(Object.keys(PLAN_VIEWS), ['all', 'nodims', 'cabinets', 'architecture']);
  const app = furnished();
  const draw = (k) => planView(app.view, { show: PLAN_VIEWS[k].show }).svg;
  const all = draw('all');
  assert.equal(count(all, /class="dim"/g), 4); assert.equal(count(all, /class="cabinet/g), 1); assert.equal(count(all, /class="opening/g), 1);
  const nodims = draw('nodims');
  assert.equal(count(nodims, /class="dim"/g), 0); assert.equal(count(nodims, /class="cabinet/g), 1);
  const cabs = draw('cabinets');
  assert.equal(count(cabs, /class="cabinet/g), 1); assert.equal(count(cabs, /class="dim"/g), 0); assert.equal(count(cabs, /class="opening/g), 0);
  const arch = draw('architecture');
  assert.equal(count(arch, /class="cabinet/g), 0); assert.equal(count(arch, /class="opening/g), 1); assert.equal(count(arch, /class="dim"/g), 4);
  assert.equal(count(arch, /class="wall[ "]/g), 4);
});

test('zoom multiplies the fitted scale and the transform stays invertible', () => {
  const app = furnished();
  const a = planView(app.view, { fit: { width: 1000, height: 600 } });
  const b = planView(app.view, { fit: { width: 1000, height: 600 }, zoom: 2 });
  const span = (p) => p.toScreen({ x: 12, y: 0 }).x - p.toScreen({ x: 0, y: 0 }).x;
  assert.ok(Math.abs(span(b) - 2 * span(a)) < 1e-6);
  assert.ok(b.width > a.width);
  const w = b.toWorld(b.toScreen({ x: 5, y: 3 }).x, b.toScreen({ x: 5, y: 3 }).y);
  assert.ok(Math.abs(w.x - 5) < 1e-9 && Math.abs(w.y - 3) < 1e-9);
});
