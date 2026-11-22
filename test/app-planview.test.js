import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { planView, PLAN_VIEWS, cabinetPolygon, cornerMarks, sinkMarks } from '../app/planView.js';
import { importCatalog } from '../src/catalog/catalog.js';

const catalog = importCatalog(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
const sel = (w) => ({ width: w, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' } });
const count = (s, re) => (s.match(re) ?? []).length;

test('empty project renders a placeholder, not a crash', () => {
  const p = planView(createApp({ catalog }).view);
  assert.match(p.svg, /<svg/);
  assert.match(p.svg, /No walls yet/);
  // the blank sheet still has a real, invertible coordinate system so walls can be drawn on it
  const a = p.toScreen({ x: 3, y: 4 }),
    w = p.toWorld(a.x, a.y);
  assert.ok(Math.abs(w.x - 3) < 1e-9 && Math.abs(w.y - 4) < 1e-9);
  assert.ok(a.x > 0 && a.x < p.width && a.y > 0 && a.y < p.height);
});

test('the empty-sheet hint can be switched off (used while drawing)', () => {
  const v = createApp({ catalog }).view;
  assert.match(planView(v).svg, /No walls yet/);
  assert.doesNotMatch(planView(v, { hint: false }).svg, /No walls yet/);
});

test('include widens the canvas so points outside the walls can be reached', () => {
  const app = createApp({ catalog });
  app.newRoom(12, 10);
  const tight = planView(app.view, { fit: { width: 800, height: 500 } });
  const wide = planView(app.view, {
    fit: { width: 800, height: 500 },
    include: [
      { x: -10, y: -10 },
      { x: 30, y: 25 },
    ],
  });
  const inside = (p, pt) => {
    const s = p.toScreen(pt);
    return s.x >= 0 && s.x <= p.width && s.y >= 0 && s.y <= p.height;
  };
  assert.equal(inside(wide, { x: -10, y: -10 }), true);
  assert.equal(inside(wide, { x: 30, y: 25 }), true);
  assert.equal(inside(tight, { x: 30, y: 25 }), false);
});

test('cabinetPolygon gives the four corners, and labels carry the cabinet id', () => {
  const app = createApp({ catalog });
  app.newRoom(12, 10);
  const run = app.view.runs[0];
  app.place(run.id, 'B-STD', sel(24), 0);
  const it = app.view.runs[0].items[0],
    poly = cabinetPolygon(app.view.runs[0], it, 12);
  assert.equal(poly.length, 4);
  const side = Math.hypot(poly[1].x - poly[0].x, poly[1].y - poly[0].y),
    dep = Math.hypot(poly[3].x - poly[0].x, poly[3].y - poly[0].y);
  assert.ok(Math.abs(side - 2) < 1e-9 && Math.abs(dep - 2) < 1e-9);
  assert.match(planView(app.view).svg, new RegExp(`data-label-for="${it.id}"`));
});

test('room draws four walls, an area label and a length label per wall', () => {
  const app = createApp({ catalog });
  app.newRoom(12, 10);
  const p = planView(app.view);
  assert.equal(count(p.svg, /class="wall[ "]/g), 4);
  assert.equal(count(p.svg, /class="dim"/g), 4);
  assert.match(p.svg, /111 sq ft|112 sq ft/); // 11.625 x 9.625 = 111.9
  assert.match(p.svg, /12'/);
});

test('cabinets and openings are drawn and carry ids for picking', () => {
  const app = createApp({ catalog });
  app.newRoom(12, 10);
  const run = app.view.runs[0];
  app.addOpening(run.wallId, 'door', 8, 3);
  app.place(run.id, 'B-STD', sel(24), 0);
  const p = planView(app.view);
  assert.equal(count(p.svg, /class="cabinet/g), 1);
  assert.match(p.svg, new RegExp(`data-item="${app.view.runs[0].items[0].id}"`));
  assert.equal(count(p.svg, /class="opening/g), 1);
});

test('selection is marked and wall-hung cabinets are drawn differently', () => {
  const app = createApp({ catalog });
  app.newRoom(12, 10);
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
  const app = createApp({ catalog });
  app.newRoom(12, 10);
  const p = planView(app.view, { scale: 50, margin: 20 });
  const w = p.toWorld(p.toScreen({ x: 3, y: 4 }).x, p.toScreen({ x: 3, y: 4 }).y);
  assert.ok(Math.abs(w.x - 3) < 1e-9 && Math.abs(w.y - 4) < 1e-9);
});

test('fit scales the plan to the pane and keeps the transform invertible', () => {
  const app = createApp({ catalog });
  app.newRoom(12, 10);
  const p = planView(app.view, { fit: { width: 1000, height: 600 } });
  assert.equal(p.width, 1000);
  assert.equal(p.height, 600);
  const a = p.toScreen({ x: 0, y: 0 }),
    b = p.toScreen({ x: 12, y: 10 });
  assert.ok(b.x - a.x > 400 && a.y - b.y > 300 && b.x < 1000 && a.y < 600, JSON.stringify([a, b]));
  const w = p.toWorld(b.x, b.y);
  assert.ok(Math.abs(w.x - 12) < 1e-9 && Math.abs(w.y - 10) < 1e-9);
});

test('text from catalog names is escaped', () => {
  const app = createApp({ catalog });
  app.newRoom(12, 10);
  app.place(app.view.runs[0].id, 'B-STD', sel(24), 0);
  const v = app.view;
  v.runs[0].items[0].sku = '<b>&';
  const p = planView(v);
  assert.ok(!p.svg.includes('<b>'));
});

const furnished = () => {
  const app = createApp({ catalog });
  app.newRoom(12, 10);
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
  assert.deepEqual(Object.keys(PLAN_VIEWS), [
    'all',
    'nodims',
    'cabinets',
    'countertops',
    'trim',
    'architecture',
    'electrical',
    'plumbing',
    'hvac',
    'loads',
    'ceiling',
    'finishes',
    'framing',
    'roof',
    'furniture',
    'decks',
    'wallframing',
    'foundation',
    'site',
    'playground',
  ]);
  const app = furnished();
  const draw = (k) => planView(app.view, { show: PLAN_VIEWS[k].show }).svg;
  const all = draw('all');
  assert.equal(count(all, /class="dim"/g), 4);
  assert.equal(count(all, /class="cabinet/g), 1);
  assert.equal(count(all, /class="opening/g), 1);
  const nodims = draw('nodims');
  assert.equal(count(nodims, /class="dim"/g), 0);
  assert.equal(count(nodims, /class="cabinet/g), 1);
  const cabs = draw('cabinets');
  assert.equal(count(cabs, /class="cabinet/g), 1);
  assert.equal(count(cabs, /class="dim"/g), 0);
  assert.equal(count(cabs, /class="opening/g), 0);
  const arch = draw('architecture');
  assert.equal(count(arch, /class="cabinet/g), 0);
  assert.equal(count(arch, /class="opening/g), 1);
  assert.equal(count(arch, /class="dim"/g), 4);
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

test('corner cabinets are drawn by kind: diagonal front, lazy susan circle, blind line', () => {
  const app = createApp({ catalog });
  app.newRoom(12, 10);
  const [a] = app.view.runs;
  app.placeCorner(a.id, 'BD-DIAG', { width: 36, height: 34.5, depth: 36, options: { doorStyle: 'shaker', finish: 'white' } }, 'start');
  let run = app.view.runs[0],
    diag = run.items[0];
  const poly = cabinetPolygon(run, diag);
  assert.equal(poly.length, 5);
  assert.equal(count(planView(app.view).svg, /class="cabinet corner/g), 1);
  app.remove(run.id, diag.id);
  app.placeCorner(a.id, 'LS-CORNER', { width: 33, height: 34.5, depth: 33, options: { doorStyle: 'shaker', finish: 'white' } }, 'end');
  run = app.view.runs[0];
  assert.equal(cornerMarks(run, run.items[0])[0].type, 'circle');
  assert.equal(count(planView(app.view).svg, /class="susan"/g), 1);
  app.remove(run.id, run.items[0].id);
  app.placeCorner(a.id, 'BB-BLIND', { width: 42, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' } }, 'start');
  assert.equal(count(planView(app.view).svg, /class="blind"/g), 1);
});

test('a diagonal corner at the end of a wall is cut on the other side', () => {
  const app = createApp({ catalog });
  app.newRoom(12, 10);
  const run = app.view.runs[0],
    sel = { width: 36, height: 34.5, depth: 36, options: { doorStyle: 'shaker', finish: 'white' } };
  app.placeCorner(run.id, 'BD-DIAG', sel, 'start');
  const first = cabinetPolygon(app.view.runs[0], app.view.runs[0].items[0]);
  app.remove(run.id, app.view.runs[0].items[0].id);
  app.placeCorner(run.id, 'BD-DIAG', sel, 'end');
  const last = cabinetPolygon(app.view.runs[0], app.view.runs[0].items[0]);
  const span = (p) => Math.max(...p.map((q) => q.x)) - Math.min(...p.map((q) => q.x));
  assert.ok(Math.abs(span(first) - 3) < 1e-9 && Math.abs(span(last) - 3) < 1e-9);
  // the diagonal edge is between points 2 and 3: near the run's far end for a start corner, and near its near end for an end corner
  const mid = (p) => (p[2].x + p[3].x) / 2;
  assert.ok(mid(first) < Math.min(...first.map((q) => q.x)) + 3 && mid(last) > Math.max(...last.map((q) => q.x)) - 3);
  assert.ok(Math.abs(mid(first) - (Math.min(...first.map((q) => q.x)) + 2.5)) < 1e-9);
  assert.ok(Math.abs(mid(last) - (Math.max(...last.map((q) => q.x)) - 2.5)) < 1e-9);
});

const sinkCatalog = () => {
  const c = JSON.parse(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
  c.products.find((p) => p.sku === 'B-STD').sink = { bowls: 1, byWidth: { 36: { opening: { width: 33, depth: 22.375 }, designedFor: 30 } } };
  return importCatalog(JSON.stringify(c));
};

test('a sink cabinet is drawn with a basin symbol inside it; other cabinets are not', () => {
  const app = createApp({ catalog: sinkCatalog() });
  app.newRoom(14, 10);
  const run = app.view.runs[0];
  app.place(run.id, 'B-STD', sel(36), 0);
  app.place(run.id, 'W-GLS', { width: 24, height: 30, depth: 12, options: { doorStyle: 'glass', finish: 'white' } }, 60);
  const it = app.view.runs[0].items.find((i) => i.sku === 'B-STD');
  assert.deepEqual(it.sink, { bowls: 1, opening: { width: 33, depth: 22.375 }, designedFor: 30 });
  const svg = planView(app.view).svg;
  assert.equal(count(svg, /class="sink"/g), 1);
  const marks = sinkMarks(app.view.runs[0], it);
  assert.equal(marks.length, 1);
  const poly = cabinetPolygon(app.view.runs[0], it),
    box = {
      x0: Math.min(...poly.map((p) => p.x)),
      x1: Math.max(...poly.map((p) => p.x)),
      y0: Math.min(...poly.map((p) => p.y)),
      y1: Math.max(...poly.map((p) => p.y)),
    };
  for (const q of marks[0])
    assert.ok(q.x >= box.x0 - 1e-9 && q.x <= box.x1 + 1e-9 && q.y >= box.y0 - 1e-9 && q.y <= box.y1 + 1e-9, 'basin stays inside the cabinet');
  const w = Math.hypot(marks[0][1].x - marks[0][0].x, marks[0][1].y - marks[0][0].y);
  assert.ok(Math.abs(w - 33 / 12) < 1e-9, `basin is the printed opening wide: ${w * 12}`);
});

test('without a printed opening the basin is the cabinet less 3 in each side and 4 in front and back', () => {
  const app = createApp({ catalog: sinkCatalog() });
  app.newRoom(14, 10);
  const run = app.view.runs[0];
  app.place(run.id, 'B-STD', sel(24), 0);
  const it = app.view.runs[0].items[0];
  const m = sinkMarks(app.view.runs[0], it)[0];
  const w = Math.hypot(m[1].x - m[0].x, m[1].y - m[0].y),
    d = Math.hypot(m[3].x - m[0].x, m[3].y - m[0].y);
  assert.ok(Math.abs(w * 12 - 18) < 1e-9 && Math.abs(d * 12 - 16) < 1e-9, `${w * 12} x ${d * 12}`);
});

test('countertops are drawn over the cabinets only when switched on; sinks get a cutout; the Countertops tab exists', () => {
  const app = createApp({ catalog: sinkCatalog() });
  app.newRoom(14, 10);
  const run = app.view.runs[0];
  app.place(run.id, 'B-STD', sel(36), 0);
  app.place(run.id, 'B-STD', sel(24), 36);
  assert.equal(count(planView(app.view).svg, /class="top"/g), 0);
  app.setSurfaces({ on: true });
  const svg = planView(app.view).svg;
  assert.equal(count(svg, /class="top"/g), 1); // one top over the two cabinets
  assert.equal(count(svg, /class="top-cut"/g), 2); // both are sink bases in this catalog
  assert.equal(count(svg, /class="splash"/g), 1);
  assert.equal(count(svg, /class="sink"/g), 0); // the cutout replaces the cabinet's basin symbol
  assert.ok(PLAN_VIEWS.countertops);
  assert.equal(count(planView(app.view, { show: PLAN_VIEWS.cabinets.show }).svg, /class="top"/g), 0); // the Cabinets tab hides them
  assert.equal(count(planView(app.view, { show: PLAN_VIEWS.countertops.show }).svg, /class="top"/g), 1);
});

test('an L-shaped top is drawn as its pieces', () => {
  const app = createApp({ catalog: sinkCatalog() });
  app.newRoom(12, 10);
  const [a, , , d] = app.view.runs;
  app.placeCorner(a.id, 'LS-CORNER', { width: 33, height: 34.5, depth: 33, options: { doorStyle: 'shaker', finish: 'white' } }, 'start');
  app.place(a.id, 'B-STD', sel(24));
  app.place(d.id, 'B-STD', sel(24), app.view.runs[3].lengthIn - 33 - 24);
  app.setSurfaces({ on: true });
  assert.equal(count(planView(app.view).svg, /class="top"/g), 3); // two mitred pieces of one L, plus the patch where the 33 in lazy susan sticks out
});

test('trim is drawn over the cabinets only when switched on; the Trim tab shows it and the Cabinets tab hides it', () => {
  const app = createApp({ catalog: sinkCatalog() });
  app.newRoom(14, 10);
  const run = app.view.runs[0];
  app.place(run.id, 'B-STD', sel(36), 24); // free-standing: open on both sides
  assert.equal(count(planView(app.view).svg, /class="(toe|endpanel|crown)"/g), 0);
  app.setTrim({ on: true });
  const svg = planView(app.view).svg;
  assert.equal(count(svg, /class="toe"/g), 1); // one toe kick board
  assert.equal(count(svg, /class="endpanel"/g), 2); // an end panel at each open side
  assert.equal(count(svg, /class="crown"/g), 0); // crown is off by default
  assert.equal(count(planView(app.view, { show: PLAN_VIEWS.cabinets.show }).svg, /class="endpanel"/g), 0);
  assert.equal(count(planView(app.view, { show: PLAN_VIEWS.trim.show }).svg, /class="endpanel"/g), 2);
  app.place(run.id, 'W-GLS', { width: 24, height: 30, depth: 12, options: { doorStyle: 'glass', finish: 'white' } }, 24);
  app.setTrim({ crown: { on: true } });
  assert.equal(count(planView(app.view).svg, /class="crown"/g), 1);
});

test('a visible photo is drawn under the rooms, turned and scaled; hidden, or on a view that turns photos off, it is not', () => {
  const app = createApp({ catalog: sinkCatalog() });
  app.newRoom(12, 10);
  const id = app.addReference({ name: 'p', dataUrl: 'data:image/png;base64,iVBORw0KGgo=', widthPx: 1000, heightPx: 500 });
  const at = (svg, re) => svg.search(re);
  let svg = planView(app.view).svg;
  assert.equal(count(svg, /<image class="photo"/g), 1);
  assert.ok(at(svg, /<image class="photo"/) < at(svg, /<polygon class="room"/)); // under the rooms
  assert.match(svg, /opacity="0.5"/);
  app.updateReference(id, { rotation: 10, opacity: 0.8 });
  assert.match(planView(app.view).svg, /transform="rotate\(-10\.000 /);
  assert.equal(count(planView(app.view, { show: { ...PLAN_VIEWS.all.show, photo: false } }).svg, /<image class="photo"/g), 0);
  app.updateReference(id, { visible: false });
  assert.equal(count(planView(app.view).svg, /<image class="photo"/g), 0);
});

test('the plan makes room for a photo that sticks out, and draws calibration points and the line between them', () => {
  const app = createApp({ catalog: sinkCatalog() });
  app.newRoom(4, 4);
  const plain = planView(app.view).width;
  app.addReference({ name: 'p', dataUrl: 'data:image/png;base64,iVBORw0KGgo=', widthPx: 1000, heightPx: 500 });
  assert.ok(planView(app.view, { fit: null }).width >= plain);
  const svg = planView(app.view, {
    marks: [
      { x: 1, y: 1 },
      { x: 3, y: 2 },
    ],
  }).svg;
  assert.equal(count(svg, /class="calib-pt"/g), 2);
  assert.equal(count(svg, /class="calib"/g), 1);
  assert.equal(count(planView(app.view, { marks: [{ x: 1, y: 1 }] }).svg, /class="calib"/g), 0);
});

test('stairs, roofs, framing and the site are drawn in the views that ask for them, and select by data-arch', () => {
  const app = furnished();
  app.addArch('stairs', { totalRise: 108, x: 2, y: 2 });
  app.addArch('roofs', {
    polygon: [
      { x: 0, y: 0 },
      { x: 12, y: 0 },
      { x: 12, y: 10 },
      { x: 0, y: 10 },
    ],
    type: 'hip',
  });
  app.addArch('floors', { rect: { x0: 0, y0: 0, x1: 12, y1: 10 }, size: '2x8' });
  app.setSite({
    points: [
      { x: 0, y: 0, z: 0 },
      { x: 20, y: 0, z: 2 },
      { x: 0, y: 20, z: 4 },
      { x: 20, y: 20, z: 6 },
    ],
    interval: 1,
    pad: {
      polygon: [
        { x: 4, y: 4 },
        { x: 8, y: 4 },
        { x: 8, y: 8 },
        { x: 4, y: 8 },
      ],
      elevation: 3,
    },
  });
  const draw = (k) => planView(app.view, { show: PLAN_VIEWS[k].show }).svg;
  const count2 = (svg, re) => (svg.match(re) ?? []).length;
  const all = draw('all');
  assert.ok(count2(all, /class="stair/g) >= 1);
  assert.ok(count2(all, /class="contour/g) >= 5);
  assert.equal(count2(all, /class="roof-outline/g), 0);
  assert.equal(count2(all, /class="joist/g), 0);
  assert.ok(/data-arch="stairs:/.test(all));
  assert.ok(/data-arch="site:pad"/.test(all));
  const roof = draw('roof');
  assert.equal(count2(roof, /class="roof-outline/g), 1);
  assert.ok(count2(roof, /class="roof-hip/g) >= 4);
  assert.equal(count2(roof, /class="stair/g), 0);
  const fr = draw('framing');
  assert.ok(count2(fr, /class="joist/g) > 10);
  assert.ok(/2x8 @ 16 OC/.test(fr));
  const arch = draw('architecture');
  assert.ok(count2(arch, /class="roof-outline/g) === 1 && count2(arch, /class="joist/g) > 10 && count2(arch, /class="stair/g) >= 1);
  const sel = planView(app.view, { show: PLAN_VIEWS.all.show, selection: { type: 'arch', kind: 'stairs', id: app.view.arch.stairs[0].stair.id } }).svg;
  assert.ok(/class="stair selected"/.test(sel));
  assert.equal(count2(draw('cabinets'), /class="stair/g), 0);
});
