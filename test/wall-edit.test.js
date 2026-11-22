// Editing a drawn wall the way its handles do: slide it sideways, drag an end (joined walls follow), split it, set its height.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';

const catalog = importCatalog(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
const near = (p, q) => Math.hypot(p.x - q.x, p.y - q.y) < 1e-9;
function room() {
  const app = createApp({ catalog });
  app.newRoom(20, 14);
  const walls = () => Object.values(app.view.project.walls);
  const south = walls().find((w) => Math.abs(w.start.y) < 1e-9 && Math.abs(w.end.y) < 1e-9);
  return { app, walls, south, get: (id) => app.view.project.walls[id] };
}

test('dragging the Move handle slides a wall along its own normal; the walls at its ends follow', () => {
  const { app, south, get, walls } = room();
  // south wall runs +x, so its left normal is +y (into the room)
  app.moveWall(south.id, -2, { along: 'left' });
  assert.ok(near(get(south.id).start, { x: 0, y: -2 }) && near(get(south.id).end, { x: 20, y: -2 }));
  assert.equal(walls().filter((w) => near(w.start, { x: 0, y: -2 }) || near(w.end, { x: 0, y: -2 })).length, 2, 'the west wall still meets it');
  app.undo();
  assert.ok(near(get(south.id).start, { x: 0, y: 0 }));
});

test('dragging an end handle changes length and angle, and the joined wall keeps the corner', () => {
  const { app, south, get, walls } = room();
  app.moveWallEnd(south.id, 'end', { x: 24, y: 0 });
  assert.ok(near(get(south.id).end, { x: 24, y: 0 }));
  const east = walls().find((w) => w.id !== south.id && (near(w.start, { x: 24, y: 0 }) || near(w.end, { x: 24, y: 0 })));
  assert.ok(east, 'the east wall follows the corner');
  assert.ok(Math.abs(east.start.x - east.end.x) < 1e-9, 'stretched in line, the square east wall slides along and stays square');
  assert.ok(
    walls().some((w) => near(w.start, { x: 24, y: 14 }) || near(w.end, { x: 24, y: 14 })),
    'and the north wall stretches with it',
  );
  assert.equal(app.view.rooms.length, 1, 'the room stays closed');
  // an angled end
  app.moveWallEnd(south.id, 'end', { x: 22, y: -3 });
  assert.ok(Math.abs(Math.hypot(22, -3) - Math.hypot(get(south.id).end.x, get(south.id).end.y)) < 1e-9);
  assert.equal(app.view.rooms.length, 1);
  assert.throws(() => app.moveWallEnd(south.id, 'end', { x: 0, y: 0 }), /zero length/);
});

test('an end cannot be dragged so short that a door no longer fits', () => {
  const { app, south } = room();
  app.addOpening(south.id, 'door', 14, 3, 6.67, 0);
  assert.throws(() => app.moveWallEnd(south.id, 'end', { x: 12, y: 0 }), /no longer fit/);
});

test('splitting a wall makes two walls that meet, keeps the type, and sends each opening with its half', () => {
  const { app, south, get, walls } = room();
  app.setWallType([south.id], 'ext-2x6-siding');
  app.addOpening(south.id, 'window', 2, 3, 4, 3);
  app.addOpening(south.id, 'door', 14, 3, 6.67, 0);
  const n = walls().length;
  const nid = app.splitWall(south.id, 10);
  assert.equal(walls().length, n + 1);
  assert.ok(near(get(south.id).end, { x: 10, y: 0 }) && near(get(nid).start, { x: 10, y: 0 }) && near(get(nid).end, { x: 20, y: 0 }));
  assert.equal(get(nid).type, 'ext-2x6-siding');
  const ops = Object.values(app.view.project.openings);
  assert.equal(ops.find((o) => o.kind === 'window').wallId, south.id);
  const door = ops.find((o) => o.kind === 'door');
  assert.equal(door.wallId, nid);
  assert.equal(door.offset, 4);
  assert.equal(app.view.rooms.length, 1);
  assert.throws(() => app.splitWall(nid, 5), /in the way/);
  assert.throws(() => app.splitWall(nid, 0), /not at its end/);
});

test('wall height for one or several walls; an opening that would poke out of the top refuses it', () => {
  const { app, south, walls } = room();
  app.setWallHeight(
    walls().map((w) => w.id),
    9,
  );
  assert.ok(walls().every((w) => w.height === 9));
  app.addOpening(south.id, 'door', 4, 3, 6.67, 0);
  assert.throws(() => app.setWallHeight(south.id, 6), /fit/);
  assert.throws(() => app.setWallHeight(south.id, 0.1), /between/);
});

test('deleting walls takes their doors, windows and cabinets with them, as one undo step', () => {
  const { app, south, walls } = room();
  app.addOpening(south.id, 'door', 4, 3, 6.67, 0);
  const run = app.view.runs.find((r) => r.wallId === south.id);
  app.place(run.id, 'B-STD', { width: 24, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' } }, 120);
  const other = walls().find((w) => w.id !== south.id).id;
  const n = walls().length;
  app.removeWalls([south.id, other]);
  assert.equal(walls().length, n - 2);
  assert.equal(Object.keys(app.view.project.openings).length, 0);
  assert.equal(
    app.view.runs.reduce((a, r) => a + r.items.length, 0),
    0,
  );
  app.undo();
  assert.equal(walls().length, n);
  assert.equal(Object.keys(app.view.project.openings).length, 1);
  assert.throws(() => app.removeWalls(['nope']), /No wall/);
});

test('with keep square off, stretching a wall only drags the joined corner: the square wall leans instead of sliding', () => {
  const { app, south, get, walls } = room();
  app.moveWallEnd(south.id, 'end', { x: 24, y: 0 }, { keepSquare: false });
  assert.ok(near(get(south.id).end, { x: 24, y: 0 }));
  const east = walls().find((w) => w.id !== south.id && (near(w.start, { x: 24, y: 0 }) || near(w.end, { x: 24, y: 0 })));
  assert.ok(east, 'the east wall still meets the corner');
  assert.ok(Math.abs(east.start.x - east.end.x) > 1, 'its far end stayed put, so it leans');
  assert.ok(
    walls().some((w) => near(w.start, { x: 20, y: 14 }) || near(w.end, { x: 20, y: 14 })),
    'the north wall is not stretched',
  );
  assert.equal(app.view.rooms.length, 1, 'the room stays closed');
});
