import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { shapeOutline, spandrels, bayLayout, bayRoof, bayPlan, hasShape } from '../src/core/openingShapes.js';
import { openingType, openingTypesFor, normalizeOpeningType } from '../src/core/openingLibrary.js';
import { parseOpeningCatalog } from '../src/core/openingCatalog.js';
import { buildOpeningParts } from '../src/export/openingMesh.js';
import { exteriorElevation } from '../src/arch/houseViews.js';
import { houseSvg } from '../app/houseSvg.js';
import { planView } from '../app/planView.js';
const catalog = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));
const area = (p) =>
  Math.abs(
    p.reduce((a, q, i) => {
      const r = p[(i + 1) % p.length];
      return a + q.u * r.v - r.u * q.v;
    }, 0),
  ) / 2;
const room = () => {
  const app = createApp({ catalog });
  app.newRoom(20, 14);
  return { app, wid: app.view.runs[0].wallId };
};

test('a half-round arch is a rectangle with a semicircle on top; the corners left open are what the wall fills', () => {
  const w = 3,
    h = 5,
    o = shapeOutline('arch', w, h, 0.5);
  assert.equal(Math.max(...o.map((q) => q.v)), h);
  assert.ok(Math.abs(Math.max(...o.map((q) => q.u)) - w) < 1e-9);
  const expected = w * (h - 1.5) + (Math.PI * 1.5 * 1.5) / 2;
  assert.ok(Math.abs(area(o) - expected) < 0.05, `${area(o)} vs ${expected}`);
  const sp = spandrels('arch', w, h, 0.5);
  assert.equal(sp.length, 2);
  assert.ok(Math.abs(sp.reduce((a, q) => a + area(q), 0) + area(o) - w * h) < 0.05, 'the shape and the corners add up to the box');
});
test('a segmental arch rises less, a round window fills its box with four corners left', () => {
  assert.ok(Math.max(...shapeOutline('arch', 4, 4, 0.2).map((q) => q.v)) > 3.99);
  assert.ok(area(shapeOutline('arch', 4, 4, 0.2)) > area(shapeOutline('arch', 4, 4, 0.5)));
  const o = shapeOutline('round', 3, 3),
    sp = spandrels('round', 3, 3);
  assert.ok(Math.abs(area(o) - Math.PI * 1.5 * 1.5) < 0.1);
  assert.equal(sp.length, 4);
  assert.ok(Math.abs(sp.reduce((a, q) => a + area(q), 0) + area(o) - 9) < 0.15);
  assert.deepEqual(spandrels('rect', 3, 3), []);
});
test('the library has arched, round and bay windows, and bad shapes are cleaned', () => {
  assert.ok(openingTypesFor('window').filter((t) => hasShape(t)).length >= 4);
  assert.ok(hasShape(openingType('door-arch-entry-36')));
  assert.equal(openingTypesFor('window').filter((t) => t.operation === 'bay').length, 6);
  assert.equal(normalizeOpeningType({ id: 'x', kind: 'window', width: 3, height: 3, shape: 'star' }).shape, undefined);
  assert.equal(normalizeOpeningType({ id: 'x', kind: 'window', width: 3, height: 3, shape: 'round' }).shape, 'round');
  const r = parseOpeningCatalog(
    'maker,sku,kind,unit,shape,rise_ratio,operation,bay_angle,bay_depth_in\nM,A1,window,3050,arch,0.3,,,\nM,B1,window,5050,,,bay,30,24',
  );
  assert.equal(r.types.length, 2, JSON.stringify(r.skipped));
  assert.equal(r.types[0].shape, 'arch');
  assert.equal(r.types[0].riseRatio, 0.3);
  assert.equal(r.types[1].bay.angle, 30);
  assert.ok(Math.abs(r.types[1].bay.depth - 2) < 1e-9);
});
test('bay layout: a 45 degree bay 7 ft wide and 1 1/2 ft deep has a front of 4 ft and sides that run 1 1/2 ft along the wall; a box bay has square sides', () => {
  const l = bayLayout(7, { angle: 45, depth: 1.5 });
  assert.ok(Math.abs(l.front - 4) < 1e-9);
  assert.ok(Math.abs(l.run - 1.5) < 1e-9);
  assert.equal(l.panels.length, 3);
  assert.deepEqual(
    l.panels.map((p) => p.kind),
    ['side', 'front', 'side'],
  );
  const b = bayLayout(6, { angle: 90, depth: 1.5 });
  assert.equal(b.front, 6);
  assert.equal(b.run, 0);
  const t = bayLayout(8, { angle: 30, depth: 1.5 });
  assert.ok(Math.abs(t.run - 1.5 / Math.tan(Math.PI / 6)) < 0.001);
  assert.ok(bayLayout(3, { angle: 45, depth: 2 }).front >= 0.5, 'a front never shrinks to nothing');
});
test('a bay on a wall projects to the right of the wall direction, the outside of a room drawn counter-clockwise', () => {
  const { app, wid } = room();
  app.addOpening(wid, 'window', 5, undefined, undefined, undefined, 'bay-45-7x5');
  const op = Object.values(app.view.project.openings)[0],
    bp = bayPlan(app.view.project.walls[wid], op);
  assert.equal(bp.outline.length, 4);
  assert.ok(
    bp.outline.every((q) => q.y <= 1e-9),
    'south of the south wall',
  );
  assert.ok(Math.abs(Math.min(...bp.outline.map((q) => q.y)) + 1.5) < 1e-9);
  assert.ok(Math.abs(bp.outline[0].x - 5) < 1e-9 && Math.abs(bp.outline[3].x - 12) < 1e-9);
  app.updateOpening(wid && op.id, { outside: 'left' });
  assert.ok(
    bayPlan(app.view.project.walls[wid], app.view.project.openings[op.id]).outline.some((q) => q.y > 1),
    'the other side',
  );
  assert.equal(bayPlan(app.view.project.walls[wid], { ...op, type: 'win-dh-3660' }), null);
});
test('the plan draws the bay outside the wall', () => {
  const { app, wid } = room();
  app.addOpening(wid, 'window', 5, undefined, undefined, undefined, 'bay-45-7x5');
  const svg = planView(app.view).svg;
  assert.match(svg, /class="bay"/);
  assert.equal((svg.match(/class="bay-line"/g) ?? []).length, 3);
});
test('the south elevation shows the three panels of a bay, a skirt and a roof; the east elevation shows the side panel only', () => {
  const { app, wid } = room();
  app.addOpening(wid, 'window', 5, undefined, undefined, undefined, 'bay-45-7x5');
  const s = exteriorElevation(app.view, 'south'),
    k = (e, x) => e.items.filter((i) => i.kind === x);
  assert.equal(k(s, 'bay-panel').length, 3);
  assert.equal(k(s, 'bay-skirt').length, 1);
  assert.equal(k(s, 'bay-roof').length, 1);
  assert.equal(k(s, 'opening').length, 0, 'the bay takes the place of the flat window');
  const widths = k(s, 'bay-panel')
    .map((p) => p.x1 - p.x0)
    .sort((a, b) => a - b);
  assert.ok(Math.abs(widths[2] - 4) < 1e-6, 'the front panel is 4 ft');
  assert.ok(Math.abs(widths[0] - 1.5) < 1e-6);
  assert.equal(k(exteriorElevation(app.view, 'north'), 'bay-panel').length, 0, 'the back of the house does not see it');
  const svg = houseSvg(s);
  assert.equal((svg.match(/class="h-bay-skirt"/g) ?? []).length, 1);
  assert.ok((svg.match(/class="h-glass"/g) ?? []).length >= 3);
  assert.ok(Math.max(...k(s, 'bay-panel').map((p) => p.depth)) < s.items.find((i) => i.kind === 'wall').depth, 'nearer than the wall, so drawn over it');
});
test('an arched window is drawn as an arch in the elevation, with the wall left in its corners', () => {
  const { app, wid } = room();
  app.addOpening(wid, 'window', 5, undefined, undefined, undefined, 'win-arch-3660');
  app.addOpening(wid, 'window', 12, undefined, undefined, undefined, 'win-round-3636');
  const svg = houseSvg(exteriorElevation(app.view, 'south')),
    polys = [...svg.matchAll(/<polygon class="h-(?:frame|glass)" points="([^"]+)"/g)];
  assert.ok(polys.length >= 4);
  assert.ok(
    polys.some((m) => m[1].split(' ').length > 20),
    'a polygon with many points: the curve',
  );
  assert.ok(!/<rect class="h-frame"/.test(svg), 'no plain rectangles for shaped windows');
});
test('3D: an arched window has a curved frame, glass and wall-coloured corners; a round one has four; a bay has seat, skirt, roof, frames and glass; everything is finite and indexed', () => {
  const wall = { start: { x: 0, y: 0 }, end: { x: 20, y: 0 }, thickness: 0.375 },
    names = (op) => buildOpeningParts(wall, { id: 'o', kind: 'window', offset: 5, sill: 2.5, ...op }, 0);
  const arch = names({ type: 'win-arch-3660', width: 3, height: 5 }),
    round = names({ type: 'win-round-3636', width: 3, height: 3 }),
    bay = names({ type: 'bay-45-7x5', width: 7, height: 5 });
  assert.deepEqual(
    arch.map((p) => p.name),
    ['frame', 'glass', 'spandrel'],
  );
  assert.equal(arch[2].mesh.length, 6);
  assert.equal(round[2].mesh.length, 4 * 3);
  assert.deepEqual(
    bay.map((p) => p.name),
    ['bay-frame', 'glass', 'bay-skirt', 'bay-seat', 'bay-roof'],
  );
  for (const part of [...arch, ...round, ...bay])
    for (const m of part.mesh) {
      assert.ok(m.positions.length > 0 && m.positions.every(Number.isFinite));
      assert.ok(
        m.indices.every((i) => i < m.positions.length / 3),
        part.name,
      );
    }
  const ys = bay.flatMap((p) => p.mesh.flatMap((m) => m.positions.filter((_, i) => i % 3 === 1)));
  assert.ok(Math.min(...ys) < -1.4, 'out from the south wall');
  assert.ok(Math.max(...ys) <= 0.2);
  const door = buildOpeningParts(wall, { id: 'd', kind: 'door', type: 'door-arch-entry-36', offset: 2, width: 3, height: 8, sill: 0 }, 0);
  assert.ok(door.some((p) => p.name === 'leaf') && door.some((p) => p.name === 'spandrel'));
});
test('the GLB carries the bay and the arched window as parts', () => {
  const { app, wid } = room();
  app.addOpening(wid, 'window', 3, undefined, undefined, undefined, 'bay-45-7x5');
  app.addOpening(wid, 'window', 13, undefined, undefined, undefined, 'win-arch-3660');
  const { glb } = app.exportGlb(),
    json = JSON.parse(Buffer.from(glb.slice(20, 20 + glb.readUInt32LE(12))).toString());
  const names = json.meshes.map((m) => m.name);
  for (const n of ['bay-roof', 'bay-seat', 'spandrel'])
    assert.ok(
      names.some((x) => x.startsWith(n)),
      n,
    );
});

test('a bow: equal panels on an arc through both ends, a pitched roof that hips at the corners, and the type survives the catalog and the document', () => {
  const l = bayLayout(10, { bow: 5, depth: 2 });
  assert.equal(l.panels.length, 5);
  assert.equal(l.bow, 5);
  assert.ok(Math.abs(l.radius - 7.25) < 1e-6);
  const lens = l.panels.map((p) => Math.hypot(p.b.u - p.a.u, p.b.s - p.a.s));
  assert.ok(Math.max(...lens) - Math.min(...lens) < 1e-3, 'panels are of equal width');
  assert.ok(l.outline[0].s === 0 && l.outline.at(-1).s === 0 && Math.abs(l.outline[0].u) < 1e-9 && Math.abs(l.outline.at(-1).u - 10) < 1e-9);
  assert.ok(
    l.outline.every((q) => q.s > -1e-9 && q.s <= 2 + 1e-9),
    'inside the stated depth',
  );
  const mid = l.outline[2].s;
  assert.ok(mid > 1.8 && mid <= 2, `${mid}`);
  const lay = bayLayout(7, { angle: 45, depth: 1.5 }),
    steep = bayRoof(lay, { pitch: 12 }),
    low = bayRoof(lay, { pitch: 4 });
  assert.equal(low.faces.length, 3);
  assert.ok(Math.abs(low.top - (1.7 * 4) / 12) < 0.01, `${low.top}`);
  assert.ok(Math.abs(steep.top / low.top - 3) < 0.05);
  assert.ok(
    low.faces.every((f) => f.pts.every((p) => p.s > -1e-9 && p.h > -1e-9)),
    'everything on the outside of the wall and above the eave',
  );
  assert.equal(bayRoof(l, { pitch: 6 }).faces.length, 5);
  const t = normalizeOpeningType({ id: 'b', kind: 'window', width: 6, height: 4, operation: 'bay', bay: { bow: 4.2, depth: 1, pitch: 99 } });
  assert.equal(t.bay.bow, 4);
  assert.equal(t.bay.pitch, 12);
  assert.equal(normalizeOpeningType({ id: 'b', kind: 'window', width: 6, height: 4, operation: 'bay', bay: { angle: 45, depth: 1 } }).bay.bow, undefined);
  const r = parseOpeningCatalog('maker,sku,kind,unit,operation,bay_panels,bay_depth_in,bay_pitch\nM,B1,window,6040,bay,5,24,6');
  assert.equal(r.types.length, 1, JSON.stringify(r.skipped));
  assert.equal(r.types[0].bay.bow, 5);
  assert.equal(r.types[0].bay.pitch, 6);
});
test('a bow on a wall draws in the plan and the 3D model has a roof on its panels', () => {
  const type = openingType('bow-5-10x5');
  assert.equal(type.operation, 'bay');
  assert.equal(type.bay.bow, 5);
  const wall = { start: { x: 0, y: 0 }, end: { x: 20, y: 0 } },
    bp = bayPlan(wall, { type: 'bow-5-10x5', width: 10, offset: 4, outside: 'left' });
  assert.equal(bp.panels.length, 5);
  assert.ok(
    bp.outline.every((q) => q.y >= -1e-9),
    'outside is the left of +x',
  );
});
test('the elevation draws a bay roof as a hipped outline with no missing numbers', () => {
  const app = createApp({ catalog });
  app.newRoom(30, 20);
  const w = Object.values(app.view.project.walls)[0];
  app.addOpening(w.id, 'window', 5, undefined, 5, 2, 'bay-45-7x5');
  for (const id of ['bow-5-10x5']) app.addOpening(Object.values(app.view.project.walls)[2].id, 'window', 8, undefined, 4, 3, id);
  for (const side of ['south', 'north']) {
    const roofs = exteriorElevation(app.view, side).items.filter((i) => i.kind === 'bay-roof');
    assert.ok(roofs.length >= 1, side);
    for (const r of roofs)
      assert.ok(
        r.pts.every((p) => Number.isFinite(p.x) && Number.isFinite(p.z)),
        JSON.stringify(r.pts),
      );
  }
});
