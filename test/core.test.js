import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject, serialize, deserialize, migrate } from '../src/core/project.js';
import { Editor, addWall, setWallLength, addOpening } from '../src/core/commands.js';
import { wallLength, wallFootprint, calibrateScale } from '../src/core/geometry.js';

const build = () => {
  const e = new Editor(createProject('House'));
  e.run(addWall({ x: 0, y: 0 }, { x: 12, y: 0 }));
  const id = Object.keys(e.project.walls)[0];
  e.run(addOpening(id, 'door', 2, 3, 6.67));
  return { e, id };
};

test('save and reopen preserves state', () => {
  const { e } = build();
  assert.deepEqual(deserialize(serialize(e.project)), e.project);
});
test('undo/redo restore state', () => {
  const { e } = build();
  const n = Object.keys(e.project.openings).length;
  e.undo();
  assert.equal(Object.keys(e.project.openings).length, n - 1);
  e.redo();
  assert.equal(Object.keys(e.project.openings).length, n);
});
test('change wall length keeps opening valid; too short rejected', () => {
  const { e, id } = build();
  e.run(setWallLength(id, 20));
  assert.ok(Math.abs(wallLength(e.project.walls[id]) - 20) < 1e-9);
  assert.throws(() => e.run(setWallLength(id, 4)));
});
test('failed command does not mutate or push history', () => {
  const { e, id } = build();
  const depth = e.undoStack.length;
  const snap = structuredClone(e.project);
  assert.throws(() => e.run(addOpening(id, 'window', 11, 3, 4)));
  assert.equal(e.undoStack.length, depth);
  assert.deepEqual(e.project, snap);
});
test('footprint thickness', () => {
  const f = wallFootprint({ start: { x: 0, y: 0 }, end: { x: 10, y: 0 }, thickness: 1 });
  assert.equal(f[0].y, 0.5);
  assert.equal(f[3].y, -0.5);
});
test('calibration', () => assert.equal(calibrateScale({ x: 0, y: 0 }, { x: 100, y: 0 }, 50), 0.5));
test('migrate v1 project', () => {
  const m = migrate({ schemaVersion: 1, name: 'old', units: 'metric', levels: [], walls: {}, openings: {} });
  assert.equal(m.schemaVersion, 3);
  assert.deepEqual(m.references, {});
});
test('newer schema rejected', () => assert.throws(() => migrate({ schemaVersion: 99 })));

test('openings carry wallId and a sill', () => {
  const { e, id } = build();
  e.run(addOpening(id, 'window', 6, 3, 4));
  e.run(addOpening(id, 'window', 9, 2, 2, 4.5));
  const ops = Object.values(e.project.openings);
  assert.ok(ops.every((o) => o.wallId === id && !('wall' in o)));
  assert.deepEqual(
    ops.map((o) => o.sill),
    [0, 3, 4.5],
  );
});
test('opening on an unknown wall is rejected without side effects', () => {
  const { e } = build();
  const depth = e.undoStack.length;
  const snap = structuredClone(e.project);
  assert.throws(() => e.run(addOpening('nope', 'door', 1, 3, 6.67)), /Unknown wall: nope/);
  assert.equal(e.undoStack.length, depth);
  assert.deepEqual(e.project, snap);
});
test("changing one wall only checks that wall's openings", () => {
  const { e, id } = build();
  e.run(addWall({ x: 0, y: 5 }, { x: 12, y: 5 }));
  const other = Object.keys(e.project.walls).find((k) => k !== id);
  e.run(setWallLength(other, 4));
  assert.ok(Math.abs(wallLength(e.project.walls[other]) - 4) < 1e-9);
  assert.throws(() => e.run(setWallLength(id, 4)));
});
test('migrate v2 renames wall to wallId and fills sills', () => {
  const v2 = {
    schemaVersion: 2,
    name: 'old',
    units: 'imperial',
    levels: [],
    walls: {},
    references: {},
    objects: {},
    openings: {
      a: { id: 'a', wall: 'w1', kind: 'door', offset: 1, width: 3, height: 6.67 },
      b: { id: 'b', wall: 'w1', kind: 'window', offset: 6, width: 3, height: 4 },
      c: { id: 'c', wallId: 'w2', kind: 'window', offset: 1, width: 3, height: 4, sill: 2.5 },
    },
  };
  const m = migrate(v2);
  assert.equal(m.schemaVersion, 3);
  assert.deepEqual([m.openings.a.wallId, m.openings.a.sill], ['w1', 0]);
  assert.deepEqual([m.openings.b.wallId, m.openings.b.sill], ['w1', 3]);
  assert.deepEqual([m.openings.c.wallId, m.openings.c.sill], ['w2', 2.5]);
  assert.ok(Object.values(m.openings).every((o) => !('wall' in o)));
  assert.deepEqual(migrate(m), m);
  assert.equal(v2.openings.a.wall, 'w1');
});
test('a saved v2 file opens with wallId', () => {
  const old = JSON.stringify({
    schemaVersion: 2,
    name: 'x',
    units: 'imperial',
    levels: [],
    walls: {},
    references: {},
    objects: {},
    openings: { a: { id: 'a', wall: 'w1', kind: 'door', offset: 1, width: 3, height: 6.67 } },
  });
  assert.equal(deserialize(old).openings.a.wallId, 'w1');
});
