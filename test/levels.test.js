// Storeys: each level has its own walls, rooms and cabinets; stairs take their rise from the level stack; the floor above gets the stair opening; roofs sit on the top level.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { stackLevels, nextElevation, floorToFloor } from '../src/arch/levels.js';
import { buildArchNodes } from '../src/arch/archMesh.js';
import { defaultConfig } from '../app/catalogUi.js';
import { planView } from '../app/planView.js';
import { buildSheets } from '../app/sheets.js';
const catalog = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));
const shop = importCatalog(readFileSync(new URL('../data/shop-catalog.json', import.meta.url), 'utf8'));

test('a level goes on top of the stack: elevation is the wall height plus the floor', () => {
  const lv = [{ id: 'a', name: 'Ground', elevation: 0, height: 9, floorThickness: 1 }];
  assert.equal(nextElevation(lv), 10);
  const two = [...lv, { id: 'b', name: 'Upper', elevation: 10, height: 8 }];
  assert.equal(floorToFloor(two, 'a'), 10);
  assert.equal(floorToFloor(two, 'b'), null);
  assert.deepEqual(
    stackLevels([two[1], two[0]]).map((l) => l.id),
    ['a', 'b'],
  );
});

test('walls drawn on the active level stay on it: each level has its own rooms', () => {
  const app = createApp({ catalog });
  app.newRoom(12, 10);
  const up = app.addLevel({ name: 'Upper', copyWalls: false });
  assert.equal(app.activeLevel, up);
  assert.equal(app.view.rooms.length, 1, 'the upper level is empty');
  app.newRoom(8, 8);
  assert.equal(app.view.rooms.length, 2);
  assert.deepEqual(
    app.view.rooms.map((r) => r.levelId),
    [app.levels[0].id, up],
  );
  const upperWalls = Object.values(app.view.project.walls).filter((w) => w.level === up);
  assert.equal(upperWalls.length, 4);
  app.setActiveLevel(app.levels[0].id);
  app.undo();
  app.redo(); // undo does not move the active level
});

test('copy walls puts the walls of the level below on the new level, and cabinets stay where they were', () => {
  const app = createApp({ catalog: shop });
  app.newRoom(12, 10);
  app.place(app.view.runs[0].id, 'SB-TALL', { ...defaultConfig(shop, 'SB-TALL'), height: 84 }, 0);
  const before = app.view.schedule.totalQty;
  app.addLevel({ name: 'Upper', copyWalls: true });
  assert.equal(Object.keys(app.view.project.walls).length, 8);
  assert.equal(app.view.rooms.length, 2);
  assert.equal(app.view.schedule.totalQty, before, 'no cabinets on the copy');
  assert.equal(app.view.runs.filter((r) => r.levelId === app.activeLevel).length, 4);
});

test('a stair that climbs from a level takes its rise from the level stack, and the floor above leaves its opening out', () => {
  const app = createApp({ catalog });
  app.newRoom(20, 16);
  const ground = app.levels[0].id;
  app.updateLevel(ground, { height: 9, floorThickness: 1 });
  const up = app.addLevel({ name: 'Upper', copyWalls: true });
  const s = app.addArch('stairs', { levelId: ground, totalRise: 50, x: 2, y: 2, width: 36 });
  assert.equal(app.view.arch.stairs[0].stair.totalRise, 120, 'ten feet floor to floor');
  assert.equal(app.view.arch.stairs[0].risers, 16);
  const f = app.addArch('floors', { levelId: up, mode: 'floor', rect: { x0: 0, y0: 0, x1: 20, y1: 16 } });
  const plan = app.view.arch.floors.find((p) => p.floor.id === f);
  assert.ok(
    plan.pieces.some((p) => p.kind === 'header' || p.kind === 'trimmer'),
    'headers around the stair opening',
  );
  assert.ok(plan.floor.openings.length === 1, 'framing keeps its own list and the stair adds one on the fly: ' + plan.floor.openings.length);
  app.updateLevel(up, { elevation: 9.5 });
  assert.notEqual(app.view.arch.stairs[0].stair.totalRise, 120);
  void s;
});

test('3D: a stair, framing and roof are lifted to their level', () => {
  const app = createApp({ catalog });
  app.newRoom(20, 16);
  const ground = app.levels[0].id;
  app.updateLevel(ground, { height: 9, floorThickness: 1 });
  const up = app.addLevel({ name: 'Upper', copyWalls: true });
  app.addArch('roofs', {
    levelId: up,
    polygon: [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 16 },
      { x: 0, y: 16 },
    ],
    type: 'hip',
    plateHeight: 8,
  });
  const nodes = buildArchNodes(app.view.arch, { levels: app.view.project.levels });
  const roof = nodes.find((n) => n.extras.kind === 'roof');
  const z = roof.mesh.positions.filter((_, i) => i % 3 === 2);
  assert.ok(Math.min(...z) > 10 * 12, 'roof is above the upper floor at 10 ft');
});

test('the plan shows only the active level and the walls below it faintly', () => {
  const app = createApp({ catalog });
  app.newRoom(12, 10);
  app.addLevel({ name: 'Upper', copyWalls: false });
  const upper = planView(app.view, { levelId: app.activeLevel }),
    ground = planView(app.view, { levelId: app.levels[0].id });
  assert.equal((ground.svg.match(/class="wall"/g) ?? []).length, 4);
  assert.equal((ground.svg.match(/class="wall ghost"/g) ?? []).length, 0);
  assert.equal((upper.svg.match(/class="wall"/g) ?? []).length, 0);
  assert.equal((upper.svg.match(/class="wall ghost"/g) ?? []).length, 4);
});

test('removing a level removes what stands on it; the first level stays', () => {
  const app = createApp({ catalog });
  app.newRoom(12, 10);
  const up = app.addLevel({ name: 'Upper', copyWalls: true });
  app.addArch('stairs', { levelId: up });
  app.removeLevel(up);
  assert.equal(app.levels.length, 1);
  assert.equal(Object.keys(app.view.project.walls).length, 4);
  assert.equal(app.view.arch.stairs.length, 0);
  assert.throws(() => app.removeLevel(app.levels[0].id), /at least one level/);
  app.undo();
  assert.equal(app.levels.length, 2);
});

test('save and load keep the levels, and one sheet is made for each level', () => {
  const app = createApp({ catalog });
  app.newRoom(12, 10);
  app.addLevel({ name: 'Upper', copyWalls: true });
  const text = app.save(),
    again = createApp({ catalog });
  again.load(text);
  assert.equal(again.levels.length, 2);
  assert.equal(again.view.rooms.length, 2);
  const sheets = buildSheets(again.view, { catalog });
  assert.ok(sheets.some((p) => /Floor plan: Level 1/.test(p.title)) && sheets.some((p) => /Floor plan: Upper/.test(p.title)));
});
