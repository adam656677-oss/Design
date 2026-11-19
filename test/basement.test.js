import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { basementElevation, splitElevation, stackLevels } from '../src/arch/levels.js';
import { buildArchNodes } from '../src/arch/archMesh.js';
import { exteriorElevation, buildingSection } from '../src/arch/houseViews.js';
import { buildFoundation } from '../src/arch/foundation.js';
import { detectRooms } from '../src/core/rooms.js';
import { parseLength, formatLength } from '../src/core/units.js';
const catalog = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));
const house = () => {
  const app = createApp({ catalog });
  app.newRoom(30, 20);
  app.updateLevel(app.levels[0].id, { height: 9, floorThickness: 1 });
  return app;
};

test('negative lengths parse and print, so a basement floor can be typed', () => {
  assert.equal(parseLength("-9'"), -9);
  assert.equal(parseLength('-9\' 6"'), -9.5);
  assert.equal(formatLength(-9.5), '-9\'-6"');
  assert.equal(formatLength(0), '0"');
});
test('a basement goes under the lowest floor: its floor is its height and the floor structure below it', () => {
  const lv = [{ id: 'a', name: 'Main', elevation: 0, height: 9, floorThickness: 1 }];
  assert.equal(basementElevation(lv, 8, 1), -9);
  assert.equal(splitElevation(lv), 5);
});
test('adding a basement copies the walls down, makes it the lowest level and marks it', () => {
  const app = house(),
    b = app.addLevel({ position: 'basement', copyWalls: true, height: 8 });
  const s = app.levels;
  assert.equal(s[0].id, b);
  assert.equal(s[0].kind, 'basement');
  assert.equal(s[0].name, 'Basement');
  assert.equal(s[0].elevation, -9);
  assert.equal(app.view.rooms.length, 2);
  assert.equal(Object.values(app.view.project.walls).filter((w) => w.level === b).length, 4);
  assert.equal(app.activeLevel, b);
  assert.throws(() => app.addLevel({ position: 'sideways' }), /above, below/);
});
test('a split level sits half a storey up and the stair between takes half the rise', () => {
  const app = house();
  const split = app.addLevel({ position: 'split', copyWalls: true });
  assert.equal(app.levels.find((l) => l.id === split).elevation, 5);
  assert.match(app.levels.find((l) => l.id === split).name, /Split level/);
  const s = app.addArch('stairs', { levelId: app.levels[0].id, x: 2, y: 2 });
  assert.equal(app.view.arch.stairs[0].stair.totalRise, 60);
  void s;
});
test('the foundation of a house with a basement is the basement: footings, wall, slab, excavation, damp-proofing and drain tile', () => {
  const app = house();
  app.addLevel({ position: 'basement', copyWalls: true, height: 8 });
  app.setFoundation({ on: true, type: 'stem' });
  const f = app.view.arch.foundation,
    q = f.quantities;
  assert.equal(f.settings.type, 'basement');
  assert.ok(Math.abs(f.settings.stemHeight - 9 * 12) < 1e-9, 'the wall runs from the slab to the floor above: 8 ft and 1 ft of floor');
  assert.ok(q.excavationYards > 100 && q.dampproofSqft > 600 && q.drainTileFeet > 100 && q.slabYards > 5 && q.footingYards > 1);
  assert.equal(app.view.arch.foundation.footings.length, 4);
  assert.equal(f.problems.length, 0, f.problems.join());
});
test('a low basement ceiling is a problem; a basement foundation without a basement level says so', () => {
  const app = house();
  app.addLevel({ position: 'basement', copyWalls: true, height: 6.5 });
  app.setFoundation({ on: true });
  assert.ok(app.view.warnings.some((w) => /basement ceiling is 6\.5 ft/.test(w)));
  const a2 = house();
  a2.setFoundation({ on: true, type: 'basement' });
  assert.ok(a2.view.warnings.some((w) => /no level is a basement/.test(w)));
});
test('basement walls are poured, so wall framing skips them', () => {
  const app = house();
  app.addLevel({ position: 'basement', copyWalls: true });
  app.setWallFraming({ on: true });
  assert.equal(app.view.arch.wallFraming.walls.length, 4, 'only the walls of the main floor');
});
test('3D: the basement footings and slab are under the basement floor, and there is no stem wall to double the wall', () => {
  const app = house();
  app.addLevel({ position: 'basement', copyWalls: true, height: 8 });
  app.setFoundation({ on: true });
  const nodes = buildArchNodes(app.view.arch, { levels: app.view.project.levels }),
    kinds = nodes.map((n) => n.extras.kind);
  assert.ok(kinds.includes('footing') && kinds.includes('slab'));
  assert.ok(!kinds.includes('stem'));
  const zf = nodes.find((n) => n.extras.kind === 'footing').mesh.positions.filter((_, i) => i % 3 === 2);
  assert.ok(Math.max(...zf) <= -9 * 12 + 1e-6 && Math.min(...zf) < -9 * 12 - 8);
});
test('the elevation shows only the part of a basement wall above the ground; the rest is dashed below grade', () => {
  const app = house();
  app.addLevel({ position: 'basement', copyWalls: true, height: 8 });
  app.setFoundation({ on: true, aboveGrade: 8 });
  const e = exteriorElevation(app.view, 'south'),
    below = e.items.filter((i) => i.kind === 'foundation-below'),
    walls = e.items.filter((i) => i.kind === 'wall');
  assert.ok(below.length >= 1);
  assert.ok(Math.abs(below[0].z0 + 9) < 1e-9 && Math.abs(below[0].z1 - e.groundZ) < 1e-9);
  const upperBase = walls.find((w) => w.level === 'Basement');
  assert.ok(upperBase && Math.abs(upperBase.z0 - e.groundZ) < 1e-9, 'the wall above the ground');
  assert.equal(e.items.filter((i) => i.kind === 'foundation').length, 0, 'no separate stem wall');
});
test('the section shows the basement as a hollow in the earth, with its slab, footings and the floor above', () => {
  const app = house();
  app.addLevel({ position: 'basement', copyWalls: true, height: 8 });
  app.setFoundation({ on: true });
  const s = buildingSection(app.view, { axis: 'y', at: 10 });
  assert.ok(s.items.some((i) => i.kind === 'void'));
  const slab = s.items.find((i) => i.what === 'slab');
  assert.ok(Math.abs(slab.z1 + 9) < 1e-9, 'the slab is the basement floor');
  assert.ok(s.items.filter((i) => i.what === 'footing').every((i) => i.z1 < -9));
  assert.ok(
    s.items.some((i) => i.what === 'floor'),
    'the floor over the basement',
  );
  const fl = s.items.find((i) => i.what === 'floor');
  assert.ok(Math.abs(fl.z1 - 0) < 1e-9 && Math.abs(fl.z0 + 1) < 1e-9, 'its structure sits under the main floor: ' + [fl.z0, fl.z1]);
  assert.ok(s.height > 8 && s.extent.z0 <= -10, `from the footings up: ${s.height}`);
});
test('a split level gets its floor drawn under its own floor, not at the ceiling of the level below', () => {
  const app = house();
  app.addLevel({ position: 'split', copyWalls: true, height: 8 });
  const s = buildingSection(app.view, { axis: 'y', at: 10 }),
    fl = s.items.find((i) => i.what === 'floor');
  assert.ok(fl.z1 - fl.z0 > 0.9 && fl.z1 - fl.z0 < 1.1, `a floor 1 ft deep: ${fl.z0}..${fl.z1}`);
  assert.equal(fl.z1, 5);
});
test('saving keeps the basement kind and the heights; the foundation function handles a plain call', () => {
  const app = house();
  app.addLevel({ position: 'basement', copyWalls: true });
  const again = createApp({ catalog });
  again.load(app.save());
  assert.equal(again.levels[0].kind, 'basement');
  assert.equal(stackLevels(again.view.project.levels)[0].elevation, -10, 'a basement as tall as the floor above, with its floor structure');
  const walls = Object.values(app.view.project.walls).filter((w) => w.level === app.levels[1].id),
    rooms = detectRooms(walls);
  assert.equal(buildFoundation(walls, rooms, { on: true, type: 'basement' }).ok, true);
});
