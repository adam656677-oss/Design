import test from 'node:test';
import assert from 'node:assert/strict';
import { planChimney, planSkylight, roofHeightAt, normalizeChimney } from '../src/arch/roofPenetrations.js';
import { planRoof } from '../src/arch/roof.js';

const roof = planRoof({
  id: 'r1',
  polygon: [
    { x: 0, y: 0 },
    { x: 30, y: 0 },
    { x: 30, y: 20 },
    { x: 0, y: 20 },
  ],
  type: 'gable',
  pitch: 8,
  plateHeight: 9,
  overhang: 12,
});
const chim = (extra = {}) => planChimney({ roofId: 'r1', x: 15, y: 6, width: 2.5, depth: 2, ...extra }, [roof]);
const sky = (extra = {}) => planSkylight({ roofId: 'r1', x: 15, y: 5, width: 2, length: 3, ...extra }, [roof]);

test('roof height at a point follows the face: 8:12 over the plate', () => {
  assert.ok(Math.abs(roofHeightAt(roof, { x: 5, y: 3 }) - (9 + (8 / 12) * 3)) < 0.02);
  assert.equal(roofHeightAt(roof, { x: 500, y: 3 }), null);
  assert.ok(Math.abs(roofHeightAt(roof, { x: 5, y: 17 }) - (9 + (8 / 12) * 3)) < 0.02, 'the north slope mirrors the south');
});
test('a chimney on the slope ends 3 ft above where it passes through, and 2 ft over the ridge within 10 ft', () => {
  const r = chim();
  assert.equal(r.problems.length, 0, r.problems.join());
  // at y = 6 the roof is 9 + 4 = 13 ft; the ridge at y = 10 is 15.67 ft and is within 10 ft: ridge + 2 = 17.67 beats 13 + 3 + (the corner rise)
  const zPass = 9 + (8 / 12) * 7; // the top edge of the footprint, y = 7
  assert.ok(Math.abs(r.quantities.aboveRoof - (r.geometry.top - zPass)) < 0.05);
  assert.ok(r.geometry.top >= zPass + 3 - 0.02);
  assert.ok(r.geometry.top >= 9 + (8 / 12) * 10 + 2 - 0.1, 'two feet over the ridge: ' + r.geometry.top);
  assert.ok(Math.abs(r.quantities.height - r.geometry.top) < 1e-2);
  assert.equal(r.geometry.corners.length, 4);
});
test('on the ridge the 3 ft rule decides; on the slope the 2 ft over the roof within 10 ft does', () => {
  const ridge = chim({ y: 10 });
  assert.ok(Math.abs(ridge.geometry.top - (9 + (8 / 12) * 10 + 3)) < 0.1, `3 ft over the ridge itself: ${ridge.geometry.top}`);
  const slope = chim({ y: 4 });
  assert.ok(Math.abs(slope.geometry.top - (slope.quantities.highestNear + 2)) < 0.05, 'two feet over the highest roof within 10 ft');
  assert.ok(slope.quantities.aboveRoof > 3 + 1);
});
test('extra height is added, the base can be lowered, and the footprint turns', () => {
  assert.ok(Math.abs(chim({ extra: 1 }).geometry.top - chim().geometry.top - 1) < 1e-3);
  assert.ok(chim({ base: -8 }).quantities.height > chim().quantities.height + 7.9);
  const t = chim({ rotation: 90 });
  assert.ok(Math.abs(Math.max(...t.geometry.corners.map((c) => c.x)) - Math.min(...t.geometry.corners.map((c) => c.x)) - 2) < 1e-6);
});
test('a chimney off the roof, with no roof, or too small is a plain problem', () => {
  assert.match(chim({ x: 100 }).problems[0], /not wholly on the roof/);
  assert.match(planChimney({ roofId: 'gone', x: 1, y: 1 }, [roof]).problems[0], /needs a roof/);
  assert.match(chim({ width: 1.2, depth: 1 }).problems.join(), /does not leave room for a flue/);
  assert.equal(normalizeChimney({ width: 99 }).width, 8);
});
test('a skylight sits on its face with a curb, its length along the slope', () => {
  const r = sky();
  assert.equal(r.problems.length, 0, r.problems.join());
  const g = r.geometry;
  const [a, b, c, d] = g.base;
  assert.ok(Math.abs(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) - 2) < 1e-2, 'width across the slope');
  assert.ok(Math.abs(Math.hypot(d.x - a.x, d.y - a.y, d.z - a.z) - 3) < 1e-2, 'length along the slope: 3 ft of roof');
  assert.ok(Math.abs(g.glass[0].z - g.base[0].z - 0.3) < 1e-6);
  assert.ok(Math.abs(r.quantities.area - 6) < 1e-9);
  assert.ok(Math.abs(r.quantities.flashingFeet - 10) < 1e-9);
  assert.ok(Math.abs(r.quantities.pitch - 8) < 1e-9);
  assert.ok(c.y > a.y, 'the up-slope edge is higher up the roof');
});
test('a skylight off the face, too big for it, on a flat roof or with no roof is refused', () => {
  assert.match(sky({ x: 100 }).problems[0], /not on a roof face/);
  assert.match(sky({ y: 9.5, length: 4 }).problems.join(), /runs off the roof face/);
  const flat = planRoof({
    id: 'f',
    polygon: [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ],
    type: 'flat',
  });
  assert.match(planSkylight({ roofId: 'f', x: 5, y: 5 }, [flat]).problems[0], /flat roof has no slope/);
  assert.match(planSkylight({ roofId: 'x', x: 1, y: 1 }, [roof]).problems[0], /needs a roof/);
});
test('on the north slope the skylight faces north', () => {
  const r = sky({ y: 15 });
  assert.equal(r.problems.length, 0);
  assert.ok(Math.abs(r.geometry.frontDir.y - 1) < 1e-9);
});

import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { buildArchNodes } from '../src/arch/archMesh.js';
import { exteriorElevation } from '../src/arch/houseViews.js';
import { planView, PLAN_VIEWS } from '../app/planView.js';
import { buildSheets } from '../app/sheets.js';
const catalog = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));
const house = () => {
  const app = createApp({ catalog });
  app.newRoom(30, 20);
  const rid = app.addArch('roofs', {
    polygon: [
      { x: 0, y: 0 },
      { x: 30, y: 0 },
      { x: 30, y: 20 },
      { x: 0, y: 20 },
    ],
    type: 'gable',
    pitch: 8,
    plateHeight: 9,
  });
  const cid = app.addArch('chimneys', { roofId: rid, x: 24, y: 5, width: 2.5, depth: 2 });
  const sid = app.addArch('skylights', { roofId: rid, x: 8, y: 5, width: 2, length: 3 });
  return { app, rid, cid, sid };
};
test('chimneys and skylights are kept in the document, drawn in the plan, undone, saved, and go when their roof goes', () => {
  const { app, rid, cid } = house();
  assert.equal(app.view.arch.chimneys.length, 1);
  assert.equal(app.view.arch.skylights.length, 1);
  assert.ok(app.view.arch.chimneys[0].geometry.top > 15);
  const svg = planView(app.view, { show: PLAN_VIEWS.roof.show }).svg;
  assert.match(svg, /class="chimney"/);
  assert.match(svg, /class="skylight"/);
  app.updateArch('chimneys', cid, { x: 200 });
  assert.ok(app.view.warnings.some((w) => /Chimney: .*not wholly on the roof/.test(w)));
  app.undo();
  const again = createApp({ catalog });
  again.load(app.save());
  assert.equal(again.view.arch.skylights.length, 1);
  app.removeArch('roofs', rid);
  assert.equal(app.view.arch.chimneys.length + app.view.arch.skylights.length, 0);
  app.undo();
  assert.equal(app.view.arch.chimneys.length, 1);
});
test('3D has the chimney with its cap and flue and the skylight with its curb', () => {
  const { app } = house(),
    nodes = buildArchNodes(app.view.arch, { levels: app.view.project.levels }),
    k = (x) => nodes.filter((n) => n.extras.kind === x).length;
  assert.equal(k('chimney'), 1);
  assert.equal(k('skylight'), 1);
  assert.equal(k('skylight-curb'), 1);
  const z = nodes.find((n) => n.extras.kind === 'chimney').mesh.positions.filter((_, i) => i % 3 === 2);
  assert.ok(Math.max(...z) > (app.view.arch.chimneys[0].geometry.top + 0.7) * 12 - 1);
  for (const n of nodes) {
    assert.ok(n.mesh.positions.every(Number.isFinite));
    assert.ok(n.mesh.indices.every((i) => i < n.mesh.positions.length / 3));
  }
});
test('the south elevation shows the chimney over the roof and the skylight in the south slope; the north slope shows neither skylight', () => {
  const { app } = house(),
    south = exteriorElevation(app.view, 'south'),
    north = exteriorElevation(app.view, 'north'),
    roof = south.items.find((i) => i.kind === 'roof');
  const ch = south.items.find((i) => i.kind === 'chimney');
  assert.ok(ch && south.items.indexOf(ch) > south.items.indexOf(roof), 'drawn over the roof');
  assert.ok(ch.z1 > 15);
  assert.equal(south.items.filter((i) => i.kind === 'skylight').length, 1);
  assert.equal(north.items.filter((i) => i.kind === 'skylight').length, 0);
});
test('the roof sheet lists the chimney and skylight', () => {
  const { app } = house(),
    p = buildSheets(app.view, { catalog }).find((x) => x.title === 'Roof plan');
  assert.match(p.html, /Chimneys and skylights/);
  assert.match(p.html, /Chimney/);
  assert.match(p.html, /Skylight/);
});
