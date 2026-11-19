import test from 'node:test';
import assert from 'node:assert/strict';
import { planDormer, normalizeDormer } from '../src/arch/dormers.js';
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
const dorm = (extra = {}) => planDormer({ roofId: 'r1', x: 15, y: 2.5, width: 4, wallHeight: 3, ...extra }, [roof]);

test('a dormer stands on the south slope of a gable roof, facing downhill', () => {
  const r = dorm();
  assert.equal(r.problems.length, 0, r.problems.join());
  const g = r.geometry;
  assert.ok(Math.abs(g.frontDir.y + 1) < 1e-9 && Math.abs(g.frontDir.x) < 1e-9, 'downhill on the south slope is -y');
  const zf = 9 + (8 / 12) * 2.5;
  assert.ok(Math.abs(g.front[0].z - zf) < 1e-3, 'the wall stands on the roof surface: ' + g.front[0].z);
  assert.ok(Math.abs(g.front[2].z - (zf + 3)) < 1e-3);
  assert.ok(Math.abs(g.gable[2].z - (zf + 3 + 2 * (8 / 12))) < 1e-3, 'the apex is half the width times the pitch above the eave');
});
test('the cheeks are triangles that meet the roof, and the ridge runs back to the main roof', () => {
  const g = dorm().geometry;
  assert.equal(g.cheeks[0].length, 3);
  const [fl, flt, bl] = g.cheeks[0];
  assert.ok(Math.abs(flt.z - bl.z) < 1e-9, 'the cheek top is level');
  assert.ok(Math.abs(bl.z - (9 + (8 / 12) * (2.5 + 3 / (8 / 12)))) < 1e-2, 'the back point is on the roof surface: ' + bl.z);
  const [a, b] = g.ridge;
  assert.ok(Math.abs(a.z - b.z) < 1e-9, 'a level ridge');
  assert.ok(b.y > a.y, 'it runs up the slope');
  assert.equal(g.roofs.length, 2);
  assert.equal(g.outline.length, 5);
});
test('the dormer roof planes are planar and slope away from the ridge', () => {
  const g = dorm().geometry,
    q = g.roofs[0];
  const n = (() => {
    const [a, b, c] = q,
      ux = b.x - a.x,
      uy = b.y - a.y,
      uz = b.z - a.z,
      vx = c.x - a.x,
      vy = c.y - a.y,
      vz = c.z - a.z;
    return { x: uy * vz - uz * vy, y: uz * vx - ux * vz, z: ux * vy - uy * vx };
  })();
  const d4 = q[3];
  assert.ok(Math.abs(n.x * (d4.x - q[0].x) + n.y * (d4.y - q[0].y) + n.z * (d4.z - q[0].z)) < 1e-2, 'the fourth corner is on the plane');
});
test('quantities: areas, ridge and valley lengths are positive and consistent', () => {
  const q = dorm().quantities;
  assert.ok(q.roofArea > 20 && q.roofArea < 60);
  assert.ok(q.wallArea > 20);
  assert.ok(q.ridgeLength > 3);
  assert.ok(q.valleyLength > 4);
  assert.ok(Math.abs(q.frontHeight - 3) < 1e-9);
  assert.ok(dorm({ width: 6 }).quantities.roofArea > q.roofArea);
});
test('a dormer too wide, too low on the slope or off the roof is a plain problem', () => {
  assert.match(dorm({ y: 9.5 }).problems.join(), /run off the roof face/);
  assert.match(dorm({ wallHeight: 6 }).problems.join(), /run off the roof face/);
  assert.match(planDormer({ roofId: 'r1', x: 100, y: 100 }, [roof]).problems[0], /not on a roof face/);
  assert.match(planDormer({ roofId: 'gone', x: 15, y: 3 }, [roof]).problems[0], /needs a roof/);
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
  assert.match(planDormer({ roofId: 'f', x: 5, y: 5 }, [flat]).problems[0], /flat roof has no slope/);
});
test('on the north slope the dormer faces north, and a hip roof face works too', () => {
  const n = dorm({ y: 17.5 });
  assert.ok(Math.abs(n.geometry.frontDir.y - 1) < 1e-9);
  const hip = planRoof({
    id: 'h',
    polygon: [
      { x: 0, y: 0 },
      { x: 30, y: 0 },
      { x: 30, y: 20 },
      { x: 0, y: 20 },
    ],
    type: 'hip',
    pitch: 8,
    plateHeight: 9,
  });
  const r = planDormer({ roofId: 'h', x: 15, y: 2.5, width: 4, wallHeight: 3 }, [hip]);
  assert.equal(r.problems.length, 0, r.problems.join());
});
test('a low wall shortens the window and says so; settings are cleaned', () => {
  assert.ok(dorm({ wallHeight: 2.5 }).notes.some((x) => /window is shortened/.test(x)));
  assert.equal(normalizeDormer({ windowType: 'door-passage-30' }).windowType, 'win-dh-3048');
  assert.equal(normalizeDormer({ width: 99 }).width, 16);
});

import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { buildArchNodes } from '../src/arch/archMesh.js';
import { exteriorElevation } from '../src/arch/houseViews.js';
import { planView, PLAN_VIEWS } from '../app/planView.js';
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
  const did = app.addArch('dormers', { roofId: rid, x: 15, y: 2.5, width: 4, wallHeight: 3 });
  return { app, rid, did };
};
test('a dormer is kept in the document, planned against its roof, drawn in the plan, undone and saved', () => {
  const { app, rid, did } = house();
  assert.equal(app.view.arch.dormers.length, 1);
  assert.equal(app.view.arch.dormers[0].problems.length, 0);
  assert.match(planView(app.view, { show: PLAN_VIEWS.roof.show }).svg, /class="dormer"/);
  assert.match(planView(app.view, { show: { roofs: true } }).svg, /roof-valley/);
  app.updateArch('dormers', did, { y: 9.5 });
  assert.ok(app.view.warnings.some((w) => /Dormer: .*run off the roof face/.test(w)));
  app.undo();
  const again = createApp({ catalog });
  again.load(app.save());
  assert.equal(again.view.arch.dormers.length, 1);
  app.removeArch('roofs', rid);
  assert.equal(app.view.arch.dormers.length, 0, 'no roof, no dormer');
  app.undo();
  assert.equal(app.view.arch.dormers.length, 1);
});
test('3D: walls, roof and glass of a dormer, finite and indexed correctly', () => {
  const { app } = house(),
    nodes = buildArchNodes(app.view.arch, { levels: app.view.project.levels });
  for (const k of ['dormer-wall', 'dormer-roof', 'dormer-glass'])
    assert.ok(
      nodes.some((n) => n.extras.kind === k),
      k,
    );
  for (const n of nodes) {
    assert.ok(n.mesh.positions.every(Number.isFinite));
    assert.ok(n.mesh.indices.every((i) => i < n.mesh.positions.length / 3));
  }
  const z = nodes.find((n) => n.extras.kind === 'dormer-wall').mesh.positions.filter((_, i) => i % 3 === 2);
  assert.ok(Math.max(...z) > (9 + 1.67 + 3) * 12 - 1);
});
test('the south elevation shows the dormer wall, its window and gable after the roof; the north shows none of its front', () => {
  const { app } = house(),
    e = exteriorElevation(app.view, 'south'),
    roof = e.items.find((i) => i.kind === 'roof');
  const win = e.items.find((i) => i.id?.endsWith('-win'));
  assert.ok(win, 'a dormer window');
  assert.ok(e.items.indexOf(win) > e.items.indexOf(roof), 'drawn over the roof it stands on');
  assert.ok(e.items.filter((i) => i.kind === 'gable').length >= 2, 'front wall and gable');
  assert.ok(!exteriorElevation(app.view, 'north').items.some((i) => i.id?.endsWith('-win')));
  const east = exteriorElevation(app.view, 'east');
  assert.ok(east.items.filter((i) => i.kind === 'gable').length >= 2, 'one cheek and the main gable end');
});

test('a shed dormer has one roof plane that runs back to meet the main roof, with a flashing line along its back', () => {
  const r = dorm({ type: 'shed', y: 1.5, wallHeight: 3 });
  assert.equal(r.problems.length, 0, r.problems.join());
  const g = r.geometry;
  assert.equal(g.gable, null);
  assert.equal(g.roofs.length, 1);
  assert.equal(g.ridge, null);
  assert.equal(g.flashing.length, 1);
  const [bl, br] = g.flashing[0];
  const zroof = 9 + (8 / 12) * bl.y;
  assert.ok(Math.abs(bl.z - zroof) < 1e-2, `the back edge is on the main roof: ${bl.z} vs ${zroof}`);
  assert.equal(bl.z, br.z);
  assert.ok(Math.abs(r.quantities.flashingLength - 4) < 0.01);
  assert.equal(r.quantities.ridgeLength, 0);
  assert.ok(r.quantities.ridgeHeight > 9 + 1 + 3);
  const q = g.roofs[0],
    ux = q[1].x - q[0].x,
    uy = q[1].y - q[0].y,
    uz = q[1].z - q[0].z;
  assert.ok(Math.abs(uz) < 1e-9 && Math.abs(ux) > 3, 'its eave is level');
});
test('a shed dormer flatter than the roof stays on it; one as steep as the roof is refused', () => {
  assert.equal(dorm({ type: 'shed', y: 1.5, wallHeight: 2.5, pitch: 4 }).problems.length, 0);
  assert.match(dorm({ type: 'shed', y: 1.5, wallHeight: 3, pitch: 9 }).problems.join(), /flatter than the roof/);
});
test('a hip dormer has a triangular front plane, two side planes, hips and valleys, and no gable', () => {
  const r = dorm({ type: 'hip', width: 3, wallHeight: 3 });
  assert.equal(r.problems.length, 0, r.problems.join());
  const g = r.geometry;
  assert.equal(g.gable, null);
  assert.equal(g.roofs.length, 3);
  assert.equal(g.roofs[0].length, 3);
  assert.equal(g.hips.length, 2);
  assert.equal(g.valleys.length, 2);
  assert.ok(r.quantities.hipLength > 2 && r.quantities.valleyLength > 2 && r.quantities.ridgeLength > 0.2);
  assert.ok(Math.abs(g.ridge[0].z - g.ridge[1].z) < 1e-9);
});
test('a hip dormer too wide for its height is refused with the reason', () => {
  assert.match(dorm({ type: 'hip', width: 8, wallHeight: 2.5 }).problems.join(), /meets the roof before its ridge starts|run off/);
});
test('types are cleaned, and shed and hip dormers draw in plan, 3D and elevation', () => {
  assert.equal(normalizeDormer({ type: 'dome' }).type, 'gable');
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
  app.addArch('dormers', { roofId: rid, type: 'shed', x: 8, y: 1.5, width: 5, wallHeight: 3 });
  app.addArch('dormers', { roofId: rid, type: 'hip', x: 22, y: 2.5, width: 3, wallHeight: 3 });
  assert.ok(
    app.view.arch.dormers.every((x) => x.problems.length === 0),
    app.view.arch.dormers.flatMap((x) => x.problems).join(),
  );
  const svg = planView(app.view, { show: PLAN_VIEWS.roof.show }).svg;
  assert.equal((svg.match(/class="dormer"/g) ?? []).length, 2);
  assert.ok(/roof-hip/.test(svg));
  const nodes = buildArchNodes(app.view.arch, { levels: app.view.project.levels });
  assert.equal(nodes.filter((n) => n.extras.kind === 'dormer-roof').length, 2);
  for (const n of nodes) assert.ok(n.mesh.positions.every(Number.isFinite));
  const e = exteriorElevation(app.view, 'south');
  assert.equal(e.items.filter((i) => i.id?.endsWith('-win')).length, 2);
});
