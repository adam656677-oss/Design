// Annotations (dimension strings, notes, leaders, a north arrow) and sheet setup (paper and scale).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { normalizeAnnotation, planAnnotation, dimensionGeometry, normalizeSheetSetup, PAPERS, SCALES, bodyInches } from '../src/arch/annotations.js';
import { archLayers } from '../app/archPlan.js';
import { planView } from '../app/planView.js';
import { buildSheets } from '../app/sheets.js';
const catalog = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));

test('a dimension reads the distance between its points; text, leader and north arrow normalise', () => {
  const d = planAnnotation({ kind: 'dimension', a: { x: 0, y: 0 }, b: { x: 3, y: 4 }, offset: 2 });
  assert.equal(d.length, 5);
  assert.equal(d.ok, true);
  assert.equal(planAnnotation({ kind: 'dimension', a: { x: 1, y: 1 }, b: { x: 1, y: 1 } }).ok, false);
  assert.equal(planAnnotation({ kind: 'text', text: '  ' }).ok, false);
  assert.equal(normalizeAnnotation({ kind: 'zzz' }).kind, 'text');
  assert.equal(normalizeAnnotation({ kind: 'north', angle: 999 }).angle, 360);
  assert.equal(normalizeAnnotation({ size: 'XL' }).size, 'M');
  const g = dimensionGeometry(normalizeAnnotation({ kind: 'dimension', a: { x: 0, y: 0 }, b: { x: 10, y: 0 }, offset: 2 }));
  assert.deepEqual(
    g.line.map((p) => [p.x, p.y]),
    [
      [0, 2],
      [10, 2],
    ],
  );
  assert.equal(g.angle, 0);
  assert.deepEqual(g.mid, { x: 5, y: 2 });
  const neg = dimensionGeometry(normalizeAnnotation({ kind: 'dimension', a: { x: 0, y: 0 }, b: { x: 10, y: 0 }, offset: -3 }));
  assert.deepEqual(neg.line[0], { x: 0, y: -3 });
});
test('they are in the document, drawn on the plan with the length written, kept on their level, saved and undone', () => {
  const app = createApp({ catalog });
  app.newRoom(20, 14);
  const lv = app.levels[0].id;
  const id = app.addArch('annotations', { kind: 'dimension', levelId: lv, a: { x: 0, y: 0 }, b: { x: 20, y: 0 }, offset: -2 });
  app.addArch('annotations', { kind: 'text', levelId: lv, a: { x: 5, y: 5 }, text: 'Line one\nLine two' });
  app.addArch('annotations', { kind: 'leader', levelId: lv, a: { x: 10, y: 0 }, b: { x: 12, y: -3 }, text: 'Main entry' });
  app.addArch('annotations', { kind: 'north', levelId: lv, a: { x: 25, y: 10 }, angle: 30 });
  const svg = planView(app.view, { show: { annotations: true, dims: false } }).svg;
  assert.match(svg, /class="dim-text"[^>]*>20'/);
  assert.match(svg, /Line one/);
  assert.match(svg, /Line two/);
  assert.match(svg, /Main entry/);
  assert.match(svg, /class="north-arrow"/);
  assert.match(svg, /data-arch="annotations:/);
  assert.ok(!planView(app.view, { show: { dims: true } }).svg.includes('dim-text'), 'off when not shown');
  assert.ok(
    archLayers(app.view, { show: { annotations: true }, S: (q) => ({ x: q.x * 10, y: -q.y * 10 }), scale: 10, levelId: 'other' })
      .join('')
      .indexOf('dim-text') === -1,
    'another level does not show it',
  );
  app.updateArch('annotations', id, { text: 'verify' });
  assert.match(planView(app.view, { show: { annotations: true } }).svg, />verify</);
  const re = createApp({ catalog });
  re.load(JSON.parse(JSON.stringify(app.save())));
  assert.equal(re.view.arch.annotations.length, 4);
  app.removeArch('annotations', id);
  assert.equal(app.view.arch.annotations.length, 3);
  app.undo();
  assert.equal(app.view.arch.annotations.length, 4);
});
test('sheet setup: papers, scales and what they do to the sheets', () => {
  assert.deepEqual(bodyInches('letter'), { w: 10, h: 6.55 });
  assert.ok(Math.abs(bodyInches('archD').w - 35) < 1e-9);
  assert.equal(normalizeSheetSetup({ paper: 'zzz', scale: '9' }).paper, 'letter');
  assert.equal(Object.keys(PAPERS).length, 7);
  assert.equal(SCALES['1/4'].inPerFt, 0.25);
  const app = createApp({ catalog });
  app.newRoom(30, 20);
  const letter = buildSheets(app.view, { catalog }),
    plan0 = letter.find((p) => p.title === 'Floor plan');
  assert.match(plan0.html, /width:11in;height:8\.5in/);
  assert.match(plan0.html, /Drawn to fit the sheet/);
  app.setSheetSetup({ paper: 'tabloid', scale: '1/4' });
  const t = buildSheets(app.view, { catalog }).find((p) => p.title === 'Floor plan');
  assert.match(t.html, /width:17in;height:11in/);
  assert.match(t.html, /Scale 1\/4 in = 1 ft/);
  const w = Number(/<svg[^>]*width="([\d.]+)"/.exec(t.html)[1]);
  assert.ok(Math.abs(w - (31 + (2 * 24) / 24) * 0.25 * 96) < (24 * 2) / 1 + 40, `drawing width ${w}px is about 1/4 in per foot`);
  app.setSheetSetup({ paper: 'letter', scale: '1/2' });
  const big = buildSheets(app.view, { catalog }).find((p) => p.title === 'Floor plan');
  assert.match(big.html, /does not fit/);
  assert.equal(app.arch.sheet.scale, '1/2');
  const re = createApp({ catalog });
  re.load(JSON.parse(JSON.stringify(app.save())));
  assert.equal(re.arch.sheet.paper, 'letter');
});

test('a dimension drawn to wall corners follows the wall when it is lengthened or moved; one away from the corners stays', () => {
  const app = createApp({ catalog });
  app.newRoom(20, 14);
  const lv = app.levels[0].id,
    walls = Object.values(app.view.project.walls),
    south = walls.find((w) => Math.abs(w.start.y) < 1e-9 && Math.abs(w.end.y) < 1e-9),
    east = walls.find((w) => Math.abs(w.start.x - 20) < 1e-9 && Math.abs(w.end.x - 20) < 1e-9);
  const dim = app.addArch('annotations', { kind: 'dimension', levelId: lv, a: { x: 0, y: 0 }, b: { x: 20, y: 0 }, offset: -2 });
  const face = app.addArch('annotations', { kind: 'dimension', levelId: lv, a: { x: -0.25, y: -0.25 }, b: { x: 20.25, y: -0.25 }, offset: -3 });
  const far = app.addArch('annotations', { kind: 'text', levelId: lv, a: { x: 10, y: 7 }, text: 'Living' });
  const get = (id) => app.view.arch.annotations.find((p) => p.annotation.id === id);
  // lengthen the south wall from 20 to 24 ft: its far corner (and the east wall with it) moves 4 ft
  app.resizeWall(south.id, 24);
  assert.deepEqual(get(dim).annotation.b, { x: 24, y: 0 });
  assert.equal(get(dim).length, 24);
  assert.ok(Math.abs(get(face).annotation.b.x - 24.25) < 1e-9, 'an end on the outside face, near the corner, moves too');
  assert.deepEqual(get(far).annotation.a, { x: 10, y: 7 }, 'a note in the middle of the room stays');
  // slide the east wall out by 2 ft: the dimension's end follows again
  app.moveWall(app.view.project.walls[east.id] ? east.id : south.id, -2);
  assert.ok(Math.abs(get(dim).annotation.b.x - 26) < 1e-9, JSON.stringify(get(dim).annotation.b));
  app.undo();
  app.undo();
  assert.deepEqual(get(dim).annotation.b, { x: 20, y: 0 }, 'undo puts the dimension back');
});
