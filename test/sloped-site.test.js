// A house on a slope: the survey and the building pad give the ground along every wall; footings step down, the elevations and sections follow the ground, walkout walls are found.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { exteriorElevation, buildingSection } from '../src/arch/houseViews.js';
import { buildArchNodes } from '../src/arch/archMesh.js';
import { buildSheets } from '../app/sheets.js';
const catalog = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));
const PAD = 100,
  rect = [
    { x: -2, y: -2 },
    { x: 32, y: -2 },
    { x: 32, y: 22 },
    { x: -2, y: 22 },
  ];
// ground relative to the main floor = a + b * y, for y from -12 to 36
const site = (a, b, pad = PAD) => {
  const pts = [];
  for (let x = -12; x <= 42; x += 6) for (let y = -12; y <= 36; y += 6) pts.push({ x, y, z: pad + a + b * y });
  return { points: pts, interval: 1, pad: { polygon: rect, elevation: pad } };
};
const house = (a, b, extra = () => {}) => {
  const app = createApp({ catalog });
  app.newRoom(30, 20);
  app.updateLevel(app.levels[0].id, { height: 9, floorThickness: 1 });
  extra(app);
  app.setSite(site(a, b));
  return app;
};
const sloped = () => {
  const app = house(-5, 0.215);
  app.setFoundation({ on: true, type: 'stem' });
  return app;
};

test('the ground along each wall comes from the survey and the pad', () => {
  const app = sloped(),
    g = app.view.arch.grade;
  assert.ok(g);
  assert.ok(Math.abs(g(10, 0) + 5) < 0.02);
  assert.ok(Math.abs(g(10, 20) + 0.7) < 0.02);
  const flat = createApp({ catalog });
  flat.newRoom(30, 20);
  assert.equal(flat.view.arch.grade, null);
  const nopad = createApp({ catalog });
  nopad.newRoom(30, 20);
  nopad.setSite({ points: site(-5, 0.2).points });
  assert.equal(nopad.view.arch.grade, null, 'a survey with no pad has no main floor to measure from');
});
test('footings step down the slope: the low walls go deeper with taller stems, the high wall keeps the design depth', () => {
  const app = sloped(),
    f = app.view.arch.foundation,
    q = f.quantities;
  assert.equal(f.sloped, true);
  const south = f.footings.find((x) => Math.abs(x.a.y) < 1e-9 && Math.abs(x.b.y) < 1e-9),
    north = f.footings.find((x) => Math.abs(x.a.y - 20) < 1e-9 && Math.abs(x.b.y - 20) < 1e-9);
  assert.ok(
    south.bottom <= -6 + 1e-6 && Math.abs(south.bottom + 6.667) < 0.01,
    `a whole number of steps down, below frost under the lowest ground at the south wall: ${south.bottom}`,
  );
  assert.ok(Math.abs(south.stemHeight - 72) < 1, `${south.stemHeight}`);
  assert.ok(Math.abs(north.bottom + 32 / 12) < 1e-6 && Math.abs(north.stemHeight - 24) < 1e-6, 'the design depth, the ground is high enough');
  assert.ok(q.steps >= 2);
  assert.ok(q.tallestStem > 60 && q.shortestStem < 30);
  assert.ok(
    f.footings.every((x) => x.depthBelowGround >= 12 - 1e-6),
    'every footing is below the frost line',
  );
  const flat = house(-0.667, 0);
  flat.setFoundation({ on: true, type: 'stem' });
  assert.ok(q.stemYards > flat.view.arch.foundation.quantities.stemYards * 1.3, 'more stem wall than on flat ground');
});
test('the ground piling up against a wall is a check: framing needs 6 in of clearance', () => {
  const app = createApp({ catalog });
  app.newRoom(30, 20);
  app.setSite(site(-1, 0.1));
  app.setFoundation({ on: true, type: 'stem' });
  assert.ok(
    app.view.warnings.some((w) => /ground rises to/.test(w)),
    app.view.warnings.join('|'),
  );
  const ok = sloped();
  assert.ok(!ok.view.warnings.some((w) => /ground rises/.test(w)));
});
test('a slab on a slope has a deeper thickened edge on the low side', () => {
  const app = house(-5, 0.215);
  app.setFoundation({ on: true, type: 'slab', footingDepth: 12 });
  const f = app.view.arch.foundation;
  const south = f.footings.find((x) => Math.abs(x.a.y) < 1e-9 && Math.abs(x.b.y) < 1e-9),
    north = f.footings.find((x) => Math.abs(x.a.y - 20) < 1e-9 && Math.abs(x.b.y - 20) < 1e-9);
  assert.ok(south.edgeDepth > 60 && north.edgeDepth <= 36 + 1e-6, `${south.edgeDepth} vs ${north.edgeDepth}`);
});
test('the elevation follows the ground: a sloping earth line and a foundation that is taller on the low side', () => {
  const app = sloped(),
    east = exteriorElevation(app.view, 'east');
  assert.ok(east.ground && east.ground.length > 4);
  const zs = east.ground.map((p) => p.z);
  assert.ok(Math.max(...zs) - Math.min(...zs) > 3, 'the ground changes height along the east wall');
  const fnd = east.items.filter((i) => i.kind === 'foundation');
  assert.ok(fnd.length >= 1 && fnd[0].pts, 'a sloping foundation outline');
  assert.ok(east.items.some((i) => i.kind === 'foundation-below'));
  const south = exteriorElevation(app.view, 'south');
  assert.ok(
    south.ground.every((p) => Math.abs(p.z + 5) < 0.1),
    'level along the south wall',
  );
  assert.ok(Math.abs(south.groundZ + 5) < 0.1);
  const flat = createApp({ catalog });
  flat.newRoom(30, 20);
  assert.equal(exteriorElevation(flat.view, 'south').ground, null);
});
test('the section runs along the ground, and the footings under cut walls are as deep as their own piece', () => {
  const app = sloped(),
    s = buildingSection(app.view, { axis: 'x', at: 15, dir: 1 }); // a cut along the slope, through the south and north walls
  assert.ok(s.ground && s.ground.length > 10);
  assert.ok(Math.max(...s.ground.map((p) => p.z)) - Math.min(...s.ground.map((p) => p.z)) > 3);
  const foot = s.items.filter((i) => i.what === 'footing');
  assert.equal(foot.length, 2);
  const lows = foot.map((i) => i.z0).sort((a, b) => a - b);
  assert.ok(lows[0] < -5.9 && lows[1] > -3, `deeper on the south: ${lows}`);
});
test('3D: the terrain is measured from the main floor, so the house sits on it, and the stems differ in height', () => {
  const app = sloped(),
    nodes = buildArchNodes(app.view.arch, { levels: app.view.project.levels }),
    terr = nodes.find((n) => n.extras.kind === 'terrain');
  const z = terr.mesh.positions.filter((_, i) => i % 3 === 2);
  assert.ok(Math.min(...z) < -5 * 12 - 20 && Math.max(...z) > 0, `${Math.min(...z)}..${Math.max(...z)}`);
  const stem = nodes.find((n) => n.extras.kind === 'stem');
  const sz = stem.mesh.positions.filter((_, i) => i % 3 === 2);
  assert.ok(Math.min(...sz) < -60, 'a tall stem on the low side');
});
test('the foundation sheet says the footings step, and the slope shows in the quantities', () => {
  const p = buildSheets(sloped().view, { catalog }).find((x) => x.title === 'Foundation plan');
  assert.match(p.html, /Footing steps/);
  assert.match(p.html, /Tallest stem/);
});
test('a walkout basement: the wall with the ground at the basement floor is found, the high side is buried, and the dig is smaller than for a flat lot', () => {
  const app = createApp({ catalog });
  app.newRoom(30, 20);
  app.updateLevel(app.levels[0].id, { height: 9, floorThickness: 1 });
  app.addLevel({ position: 'basement', copyWalls: true, height: 8 });
  app.setSite(site(-9, 0.4));
  app.setFoundation({ on: true });
  const f = app.view.arch.foundation,
    q = f.quantities;
  assert.equal(f.settings.type, 'basement');
  const south = f.footings.find((x) => Math.abs(x.a.y) < 1e-9 && Math.abs(x.b.y) < 1e-9),
    north = f.footings.find((x) => Math.abs(x.a.y - 20) < 1e-9 && Math.abs(x.b.y - 20) < 1e-9),
    east = f.footings.find((x) => Math.abs(x.a.x - 30) < 1e-9 && Math.abs(x.b.x - 30) < 1e-9);
  assert.equal(south.walkout, true);
  assert.equal(north.walkout, false);
  assert.equal(east.walkout, false);
  assert.ok(north.buried.avg > 7 && north.buried.avg <= 9);
  assert.ok(east.buried.min < 1 && east.buried.max > 7, 'the east wall goes from grade to buried');
  assert.ok(Math.abs(q.walkoutLength - 30) < 1e-6);
  assert.match(f.notes.join(' '), /walkout/);
  const flat = createApp({ catalog });
  flat.newRoom(30, 20);
  flat.updateLevel(flat.levels[0].id, { height: 9, floorThickness: 1 });
  flat.addLevel({ position: 'basement', copyWalls: true, height: 8 });
  flat.setFoundation({ on: true });
  assert.ok(
    q.excavationYards < flat.view.arch.foundation.quantities.excavationYards,
    `${q.excavationYards} vs ${flat.view.arch.foundation.quantities.excavationYards}`,
  );
  assert.ok(q.dampproofSqft < flat.view.arch.foundation.quantities.dampproofSqft);
  assert.ok(q.drainTileFeet < flat.view.arch.foundation.quantities.drainTileFeet);
  assert.match(buildSheets(app.view, { catalog }).find((x) => x.title === 'Foundation plan').html, /Walkout wall/);
});
test('a walkout elevation shows the basement wall above the ground on the low side, with its door, and a section shows the earth rising away', () => {
  const app = createApp({ catalog });
  app.newRoom(30, 20);
  app.updateLevel(app.levels[0].id, { height: 9, floorThickness: 1 });
  const b = app.addLevel({ position: 'basement', copyWalls: true, height: 8 });
  app.setSite(site(-9, 0.4));
  app.setFoundation({ on: true });
  const wid = Object.values(app.view.project.walls).find((w) => w.level === b && Math.abs(w.start.y) < 1e-9 && Math.abs(w.end.y) < 1e-9).id;
  app.addOpening(wid, 'door', 4, undefined, undefined, undefined, 'door-slider-72');
  const e = exteriorElevation(app.view, 'south');
  const wall = e.items.find((i) => i.kind === 'wall' && i.level === 'Basement');
  assert.ok(wall && Math.abs(wall.z0 + 9) < 0.05, 'the whole basement wall shows on the low side');
  assert.ok(
    e.items.some((i) => i.kind === 'opening' && i.openingKind === 'door' && Math.abs(i.z0 + 9) < 0.05),
    'the walkout door is at grade',
  );
  assert.ok(!app.view.warnings.some((w) => /door on Basement/.test(w)), 'a door at grade is no problem');
  const n = exteriorElevation(app.view, 'north').items.find((i) => i.kind === 'wall' && i.level === 'Basement');
  assert.ok(!n || n.z0 > -2, 'on the high side only the top of the basement wall shows');
});
test('a window or door below the ground outside is a check that names the fix', () => {
  const app = createApp({ catalog });
  app.newRoom(30, 20);
  app.updateLevel(app.levels[0].id, { height: 9, floorThickness: 1 });
  const b = app.addLevel({ position: 'basement', copyWalls: true, height: 8 });
  app.setSite(site(-9, 0.4));
  const north = Object.values(app.view.project.walls).find((w) => w.level === b && Math.abs(w.start.y - 20) < 1e-9 && Math.abs(w.end.y - 20) < 1e-9);
  app.addOpening(north.id, 'window', 4, undefined, undefined, undefined, 'win-sl-6036');
  app.addOpening(north.id, 'door', 15, undefined, undefined, undefined, 'door-entry-36');
  assert.ok(
    app.view.warnings.some((w) => /window on Basement .* below the ground outside: it needs a window well/.test(w)),
    app.view.warnings.join('|'),
  );
  assert.ok(app.view.warnings.some((w) => /door on Basement .* needs an areaway/.test(w)));
});
