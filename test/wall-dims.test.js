// Distances from a selected wall to the walls beside it, and moving it by typing one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { wallNeighbourDistances, moveForDistance } from '../src/core/wallDims.js';

const catalog = importCatalog(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
const P = (x, y) => ({ x, y });

test('a wall in a 20 x 14 room is 14 ft centre to centre from the opposite wall, less the two half thicknesses face to face', () => {
  const app = createApp({ catalog });
  app.newRoom(20, 14);
  const walls = app.view.project.walls,
    south = Object.values(walls).find((w) => Math.abs(w.start.y) < 1e-9 && Math.abs(w.end.y) < 1e-9);
  const ds = wallNeighbourDistances(walls, south.id);
  assert.equal(ds.length, 1, 'only the north wall is beside it (the room is on one side)');
  const t = south.thickness;
  assert.ok(Math.abs(ds[0].centre - 14) < 1e-9);
  assert.ok(Math.abs(ds[0].face - (14 - t)) < 1e-9);
  assert.ok(Math.abs(Math.hypot(ds[0].b.x - ds[0].a.x, ds[0].b.y - ds[0].a.y) - ds[0].face) < 1e-9, 'the dimension line is the face distance long');
});

test('the nearest parallel wall on each side, only where they overlap, only on the same level', () => {
  const app = createApp({ catalog });
  // a middle wall at y = 10 with walls at y = 0 and y = 25 (overlapping) and y = 4 (off to the side, not overlapping)
  app.addWalls([
    { start: P(0, 10), end: P(20, 10) },
    { start: P(0, 0), end: P(20, 0) },
    { start: P(5, 25), end: P(15, 25) },
    { start: P(30, 4), end: P(40, 4) },
  ]);
  const walls = app.view.project.walls,
    mid = Object.values(walls).find((w) => w.start.y === 10);
  const ds = wallNeighbourDistances(walls, mid.id);
  assert.deepEqual(ds.map((x) => [x.side, x.centre]).sort(), [
    ['left', 15],
    ['right', 10],
  ]);
});

test('typing a distance moves the wall so the gap is that distance', () => {
  const app = createApp({ catalog });
  app.newRoom(20, 14);
  const south = Object.values(app.view.project.walls).find((w) => Math.abs(w.start.y) < 1e-9 && Math.abs(w.end.y) < 1e-9);
  const [d] = wallNeighbourDistances(app.view.project.walls, south.id);
  app.moveWall(south.id, moveForDistance(d.side, d.face, 12), { along: 'left' });
  const [d2] = wallNeighbourDistances(app.view.project.walls, south.id);
  assert.ok(Math.abs(d2.face - 12) < 1e-9, String(d2.face));
});
