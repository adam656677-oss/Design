// A roof over the whole house: the outline of the outside walls, and the edge of the roof (fascia, soffit, gutters, downspouts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { exteriorOutline } from '../src/arch/autoRoof.js';
import { planRoof } from '../src/arch/roof.js';
import { planRoofTrim } from '../src/arch/roofTrim.js';
import { buildArchNodes } from '../src/arch/archMesh.js';
const catalog = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));
const P = (x, y) => ({ x, y }),
  seg = (a, b) => ({ start: a, end: b });
const area = (poly) =>
  Math.abs(
    poly.reduce((a, p, i) => {
      const q = poly[(i + 1) % poly.length];
      return a + p.x * q.y - q.x * p.y;
    }, 0),
  ) / 2;
const lHouse = () => {
  const app = createApp({ catalog }),
    L = [P(0, 0), P(40, 0), P(40, 16), P(24, 16), P(24, 28), P(0, 28)];
  app.addWalls(L.map((p, i) => seg(p, L[(i + 1) % L.length])));
  return app;
};

test('the outline of a rectangle is the outer faces of its walls, with or without a dividing wall', () => {
  const app = createApp({ catalog });
  app.newRoom(30, 20);
  app.setWallTypes({ exterior: 'ext-2x6-siding', interior: 'int-2x4' });
  const o = exteriorOutline(Object.values(app.view.project.walls), app.view.rooms);
  assert.ok(o.ok, o.problems.join());
  assert.equal(o.polygon.length, 4);
  const t = 7 / 12 / 2;
  const xs = o.polygon.map((p) => p.x),
    ys = o.polygon.map((p) => p.y);
  assert.ok(
    Math.abs(Math.min(...xs) + t) < 1e-3 &&
      Math.abs(Math.max(...xs) - 30 - t) < 1e-3 &&
      Math.abs(Math.min(...ys) + t) < 1e-3 &&
      Math.abs(Math.max(...ys) - 20 - t) < 1e-3,
    JSON.stringify(o.polygon),
  );
  app.addWalls([{ start: P(15, 0), end: P(15, 20) }]);
  app.setWallTypes({ exterior: 'ext-2x6-siding', interior: 'int-2x4' });
  const o2 = exteriorOutline(Object.values(app.view.project.walls), app.view.rooms);
  assert.equal(o2.polygon.length, 4, 'a dividing wall adds no corner');
  assert.ok(Math.abs(area(o2.polygon) - area(o.polygon)) < 1e-3);
});
test('an L-shaped house gives six corners, and the roof engine can roof it', () => {
  const app = lHouse(),
    o = exteriorOutline(Object.values(app.view.project.walls), app.view.rooms);
  assert.ok(o.ok);
  assert.equal(o.polygon.length, 6);
  assert.ok(Math.abs(area(o.polygon) - (40 * 16 + 24 * 12 + 136 * 0.1875)) < 1, `${area(o.polygon)}`);
  const roof = planRoof({ id: 'r', polygon: o.polygon, pitch: 6, overhang: 12, type: 'hip', plateHeight: 9 });
  assert.ok(roof.ok && roof.faces.length >= 6, roof.problems.join());
});
test('no walls, or walls that do not close, say so', () => {
  const app = createApp({ catalog });
  app.addWalls([seg(P(0, 0), P(10, 0)), seg(P(10, 0), P(10, 8))]);
  const o = exteriorOutline(Object.values(app.view.project.walls), app.view.rooms);
  assert.equal(o.ok, false);
  assert.ok(o.problems[0].length > 20);
});
test('the roof edge: fascia, soffit and gutters follow the eave lines; rakes get none', () => {
  const sq = [P(0, 0), P(30, 0), P(30, 20), P(0, 20)],
    trim = { soffit: true, fascia: true, gutters: true };
  const hip = planRoof({ id: 'r', polygon: sq, pitch: 6, overhang: 12, type: 'hip', plateHeight: 9, trim }),
    th = planRoofTrim(hip, { groundZ: -0.5 });
  assert.equal(th.fascia.length, 4);
  assert.ok(Math.abs(th.quantities.fasciaFeet - 2 * (32 + 22)) < 1e-6);
  assert.ok(Math.abs(th.quantities.soffitArea - 108) < 1e-6, 'eave length x overhang');
  assert.equal(th.quantities.gutterFeet, th.quantities.fasciaFeet);
  assert.equal(th.downspouts.length, 4);
  const gable = planRoof({ id: 'g', polygon: sq, pitch: 6, overhang: 12, type: 'gable', plateHeight: 9, trim }),
    tg = planRoofTrim(gable);
  assert.equal(tg.fascia.length, 2, 'only the eaves, not the rakes');
  assert.ok(tg.quantities.fasciaFeet < th.quantities.fasciaFeet);
  assert.ok(
    th.fascia.every((f) => f.top > f.bottom && Math.abs(f.top - f.bottom - 0.5) < 1e-6),
    'a 6 in board',
  );
  assert.ok(th.downspouts.every((d) => d.bottom === -0.5 && d.top > d.bottom + 5));
  assert.equal(
    planRoofTrim(planRoof({ id: 'r', polygon: sq, pitch: 6, overhang: 12, type: 'hip', plateHeight: 9 })),
    null,
    'trim is off by default, so an existing roof is unchanged',
  );
  const long = planRoofTrim(
    planRoof({ id: 'r', polygon: [P(0, 0), P(90, 0), P(90, 20), P(0, 20)], pitch: 6, overhang: 12, type: 'hip', plateHeight: 9, trim: { gutters: true } }),
  );
  assert.ok(long.downspouts.length >= 4 + 2 * 1, 'a long run gets more than one downspout');
  const noOver = planRoofTrim(planRoof({ id: 'r', polygon: sq, pitch: 6, overhang: 0, type: 'hip', plateHeight: 9, trim: { soffit: true } }));
  assert.equal(noOver.soffit.length, 0);
  assert.ok(noOver.notes.some((n) => /no overhang/.test(n)));
});
test('the roof edge is in the document, the 3D model and the GLB', () => {
  const app = lHouse(),
    o = exteriorOutline(Object.values(app.view.project.walls), app.view.rooms),
    id = app.addArch('roofs', {
      levelId: app.levels[0].id,
      polygon: o.polygon,
      type: 'hip',
      pitch: 6,
      overhang: 16,
      plateHeight: 9,
      trim: { soffit: true, fascia: true, gutters: true },
    });
  const p = app.view.arch.roofs.find((x) => x.roof.id === id);
  assert.ok(p.ok && p.trim.quantities.gutterFeet > 100, JSON.stringify(p.trim?.quantities));
  const kinds = buildArchNodes(app.view.arch, { levels: app.levels }).map((n) => n.extras?.kind);
  for (const k of ['fascia', 'soffit', 'gutter', 'downspout']) assert.ok(kinds.includes(k), k);
  const glb = app.exportGlb();
  assert.equal(glb.warnings.length, 0);
  const re = createApp({ catalog });
  re.load(JSON.parse(JSON.stringify(app.save())));
  assert.equal(re.view.arch.roofs[0].roof.trim.gutters, true);
  app.updateArch('roofs', id, { trim: { soffit: false, fascia: false, gutters: false } });
  assert.equal(app.view.arch.roofs[0].trim, null);
});
