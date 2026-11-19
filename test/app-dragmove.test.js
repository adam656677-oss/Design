import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { snapMove, chooseTarget } from '../app/dragMove.js';
import { importCatalog } from '../src/catalog/catalog.js';

const catalog = importCatalog(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
const base = (w) => ({ width: w, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' } });
const wall = (w) => ({ width: w, height: 30, depth: 12, options: { doorStyle: 'glass', finish: 'white' } });
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
function setup() {
  const app = createApp({ catalog });
  app.newRoom(14, 10);
  const r = app.view.runs[0];
  app.place(r.id, 'B-STD', base(24), 0); // 0..24
  app.place(r.id, 'B-STD', base(30), 60); // 60..90
  return { app, run: () => app.view.runs[0] };
}

test('snaps to the right edge of the neighbour on the left', () => {
  const { run } = setup();
  const second = run().items[1];
  const s = snapMove(run(), second, 25.2, { tolerance: 2 });
  near(s.u, 24);
  assert.equal(s.valid, true);
  assert.equal(s.snap, 'neighbour');
});

test('snaps its right edge to the left edge of the neighbour on the right', () => {
  const { run } = setup();
  const first = run().items[0];
  const s = snapMove(run(), first, 34.2, { tolerance: 2 }); // right edge would be 58.2, neighbour starts at 60
  near(s.u, 36);
  assert.equal(s.valid, true);
});

test('snaps to the ends of the run', () => {
  const { run } = setup();
  const second = run().items[1];
  const end = run().lengthIn - 30;
  near(snapMove(run(), second, end - 1.5, { tolerance: 2 }).u, end);
  const s0 = snapMove(run(), run().items[0], 1.4, { tolerance: 2 });
  near(s0.u, 0);
  assert.equal(s0.snap, 'start');
});

test('outside the tolerance the position is only rounded to 1/16 in', () => {
  const { run } = setup();
  const s = snapMove(run(), run().items[1], 41.1234, { tolerance: 2 });
  assert.equal(s.snap, 'none');
  near(s.u, 41.125);
});

test('overlapping a neighbour is flagged invalid with a reason', () => {
  const { run } = setup();
  const s = snapMove(run(), run().items[1], 15, { tolerance: 0.1 });
  assert.equal(s.valid, false);
  assert.match(s.reason, /overlaps/);
});

test('past either end of the run is invalid', () => {
  const { run } = setup();
  assert.equal(snapMove(run(), run().items[0], -10, { tolerance: 0.1 }).valid, false);
  assert.equal(snapMove(run(), run().items[1], run().lengthIn, { tolerance: 0.1 }).valid, false);
});

test('a wall cabinet does not collide with a base cabinet below it, and ignores its edges', () => {
  const { app, run } = setup();
  app.place(run().id, 'W-GLS', wall(24), 100);
  const w = run().items.find((i) => i.bottom > 0);
  const s = snapMove(run(), w, 10, { tolerance: 2 });
  assert.equal(s.valid, true);
  assert.equal(s.snap, 'none');
  near(s.u, 10);
});

test('an opening blocks a base cabinet and its edge is a snap target', () => {
  const { app, run } = setup();
  app.addOpening(run().wallId, 'window', 8, 3, 3, 4); // sill 4 ft is above a base cabinet: no conflict
  const s = snapMove(run(), run().items[1], 100, { tolerance: 2 });
  assert.equal(s.valid, true);
  const door = createApp({ catalog });
  door.newRoom(14, 10);
  door.addOpening(door.view.runs[0].wallId, 'door', 8, 3);
  door.place(door.view.runs[0].id, 'B-STD', base(24), 0);
  const d = snapMove(door.view.runs[0], door.view.runs[0].items[0], 90, { tolerance: 0.1 });
  assert.equal(d.valid, false);
  assert.match(d.reason, /opening/);
  const op = door.view.runs[0].openings[0];
  const edge = snapMove(door.view.runs[0], door.view.runs[0].items[0], op.u - 24 - 1, { tolerance: 2 });
  near(edge.u, op.u - 24);
  assert.equal(edge.valid, true); // right edge of the cabinet meets the left edge of the door
});

test('chooseTarget keeps the source run unless the pointer is clearly nearer another wall', () => {
  const { app } = setup();
  const runs = app.view.runs,
    src = runs[0];
  const inside = { x: src.link.origin.x + 3, y: src.link.origin.y + 1 }; // 1 ft off the source wall
  assert.equal(chooseTarget(runs, src.id, inside).runId, src.id);
  const other = runs[1],
    o = other.link.origin,
    d = other.link.dir;
  const p = { x: o.x + d.x * 3 - d.y * 1, y: o.y + d.y * 3 + d.x * 1 }; // 3 ft along the other wall, 1 ft into the room
  assert.equal(chooseTarget(runs, src.id, p).runId, other.id);
  assert.equal(chooseTarget(runs, src.id, { x: 500, y: 500 }).runId, src.id);
});

test('moveTo carries a cabinet to another wall with its options and recomputes the price', () => {
  const { app } = setup();
  const [a, b] = app.view.runs;
  const item = a.items[0];
  const before = app.view.quote.totalCents;
  app.moveTo(a.id, item.id, b.id, 12);
  assert.equal(app.view.runs[0].items.length, 1);
  assert.equal(app.view.runs[1].items.length, 1);
  const moved = app.view.runs[1].items[0];
  assert.equal(moved.sku, 'B-STD');
  assert.equal(moved.width, 24);
  near(moved.u, 12);
  assert.equal(app.view.quote.totalCents, before);
  assert.equal(app.history.labels.at(-1), 'Move cabinet');
});

test('moveTo to a spot that is taken is refused and leaves both walls untouched', () => {
  const { app } = setup();
  const [a, b] = app.view.runs;
  app.place(b.id, 'B-STD', base(24), 0);
  assert.throws(() => app.moveTo(a.id, a.items[0].id, b.id, 10), /overlaps/);
  assert.equal(app.view.runs[0].items.length, 2);
  assert.equal(app.view.runs[1].items.length, 1);
});
