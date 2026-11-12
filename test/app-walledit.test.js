import test from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';

const catalog = importCatalog(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
const len = (w) => Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);
const dir = (w) => { const L = len(w); return { x: (w.end.x - w.start.x) / L, y: (w.end.y - w.start.y) / L }; };
const walls = (app) => Object.values(app.view.project.walls);
const room = (w = 14, d = 10) => { const app = createApp({ catalog }); app.newRoom(w, d); return app; };
const rightAngles = (app) => walls(app).every((w, i, all) => { const n = all[(i + 1) % all.length]; return Math.abs(dir(w).x * dir(n).x + dir(w).y * dir(n).y) < 1e-9; });

test('resizing a wall keeps every corner square by default', () => {
  const app = room(14, 10);
  const first = walls(app)[0];                    // bottom wall, 14 ft
  app.resizeWall(first.id, 17);
  assert.equal(app.view.rooms.length, 1);
  assert.ok(rightAngles(app), 'corners stay 90 degrees');
  const w = walls(app);
  near(len(w[0]), 17); near(len(w[1]), 10); near(len(w[2]), 17); near(len(w[3]), 10);
});

test('square mode also works when shortening, and the opposite wall follows', () => {
  const app = room(14, 10);
  app.resizeWall(walls(app)[1].id, 7);            // right wall, 10 ft -> 7 ft
  assert.ok(rightAngles(app));
  const w = walls(app); near(len(w[1]), 7); near(len(w[3]), 7);
});

test('with square off the old linked behaviour remains (neighbour end follows, room skews)', () => {
  const app = room(14, 10);
  app.resizeWall(walls(app)[0].id, 17, { square: false });
  assert.equal(app.view.rooms.length, 1);
  assert.ok(!rightAngles(app));
});

test('square resize keeps cabinets and openings on the moved wall in place', () => {
  const app = room(14, 10);
  const w2 = walls(app)[1];                       // right wall will be translated
  app.addOpening(w2.id, 'window', 2, 3, 3, 3);
  app.resizeWall(walls(app)[0].id, 17);
  const op = Object.values(app.view.project.openings)[0];
  near(op.offset, 2); assert.equal(op.wallId, w2.id);
  assert.equal(app.view.rooms.length, 1);
});

test('square resize that would strand a cabinet is refused', () => {
  const app = room(14, 10);
  const r = app.view.runs[0];
  app.place(r.id, 'B-STD', { width: 36, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' } }, 100);
  assert.throws(() => app.resizeWall(r.wallId, 6), /fit/);
  assert.equal(app.view.runs[0].items.length, 1);
});

test('moveWall slides a wall toward the room and the neighbours follow', () => {
  const app = room(14, 10);
  const top = walls(app)[2];                      // wall at y = 10
  app.moveWall(top.id, 2);                        // positive = toward the room
  assert.ok(rightAngles(app));
  const w = walls(app);
  near(len(w[1]), 8); near(len(w[3]), 8); near(len(w[0]), 14); near(len(w[2]), 14);
  near(w[2].start.y, 8);
  assert.equal(app.view.rooms.length, 1);
});

test('moveWall with a negative distance enlarges the room', () => {
  const app = room(14, 10);
  app.moveWall(walls(app)[0].id, -3);             // bottom wall away from the room
  const w = walls(app); near(len(w[1]), 13); near(w[0].start.y, -3);
});

test('moveWall refuses when an opening on a neighbouring wall would no longer fit, and logs no step', () => {
  const app = room(14, 10);
  app.addOpening(walls(app)[1].id, 'door', 6.5, 3);   // right wall 10 ft long, door 6.5..9.5
  assert.throws(() => app.moveWall(walls(app)[2].id, 2), /fit/);
  assert.deepEqual(app.history.labels.slice(-1), ['Add door']);
});
