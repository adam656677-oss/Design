import test from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';

const catalog = importCatalog(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
const base = (width = 24, extra = {}) => ({ width, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' }, ...extra });
const room = (w = 12, d = 10) => { const app = createApp({ catalog }); app.newRoom(w, d); return app; };

test('newRoom makes four walls, one room and one run per wall', () => {
  const app = room();
  const v = app.view;
  assert.equal(Object.keys(v.project.walls).length, 4);
  assert.equal(v.rooms.length, 1);
  assert.equal(v.runs.length, 4);
  assert.ok(Math.abs(v.rooms[0].area - 11.625 * 9.625) < 0.01, `area ${v.rooms[0].area}`);
});

test('placing a cabinet updates quote, schedule and survives undo/redo', () => {
  const app = room();
  const run = app.view.runs[0];
  app.place(run.id, 'B-STD', base(24), 0);
  assert.equal(app.view.runs[0].items.length, 1);
  assert.ok(app.view.quote.totalCents > 0);
  assert.equal(app.view.schedule.totalQty, 1);
  assert.ok(app.undo());
  assert.equal(app.view.runs[0].items.length, 0);
  assert.equal(app.view.quote.totalCents, 0);
  assert.ok(app.redo());
  assert.equal(app.view.runs[0].items.length, 1);
});

test('an invalid placement throws and leaves the document untouched', () => {
  const app = room();
  const run = app.view.runs[0];
  assert.throws(() => app.place(run.id, 'B-STD', base(34), 0), /not offered/);
  assert.throws(() => app.place(run.id, 'B-STD', base(36), 120), /does not fit/);
  assert.equal(app.view.runs[0].items.length, 0);
  assert.equal(app.canUndo, true); // only the newRoom
});

test('openings cut the run: cabinets cannot sit in a door', () => {
  const app = room();
  const wallId = app.view.runs[0].wallId;
  app.addOpening(wallId, 'window', 2, 4, 4, 3.5);          // window at 2..6 ft, sill 3.5 ft
  const run = app.view.runs[0];
  assert.equal(run.openings.length, 1);
  app.place(run.id, 'B-STD', base(24), 0);                  // base cabinet below a 3.5 ft sill is fine (34.5 in)
  const door = room();
  door.addOpening(door.view.runs[0].wallId, 'door', 2, 3);
  assert.throws(() => door.place(door.view.runs[0].id, 'B-STD', base(24), 30), /collides with opening/);
});

test('resizing a wall moves the connected corner so the room stays closed', () => {
  const app = room(12, 10);
  const first = Object.values(app.view.project.walls)[0];
  app.resizeWall(first.id, 14);
  assert.equal(app.view.rooms.length, 1);
  const w = app.view.project.walls[first.id];
  assert.ok(Math.abs(Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y) - 14) < 1e-9);
});

test('resizing a wall under a cabinet is refused', () => {
  const app = room(12, 10);
  const run = app.view.runs[0];
  app.place(run.id, 'B-STD', base(36), 100);
  assert.throws(() => app.resizeWall(run.wallId, 6), /does not fit|Opening|longer/);
  assert.equal(app.view.runs[0].items.length, 1);
});

test('save and load round-trip keeps walls, openings, cabinets and price', () => {
  const app = room();
  app.addOpening(app.view.runs[1].wallId, 'door', 1, 3);
  app.place(app.view.runs[0].id, 'B-STD', base(30), 0);
  const before = app.view.quote.totalCents;
  const text = app.save();
  const other = createApp({ catalog });
  other.load(text);
  assert.equal(other.view.quote.totalCents, before);
  assert.equal(other.view.runs[0].items.length, 1);
  assert.equal(Object.keys(other.view.project.openings).length, 1);
  assert.equal(other.canUndo, false);
});

test('overlapping runs at an inside corner are reported as conflicts', () => {
  const app = room(6, 6);
  const [a, b] = app.view.runs;
  app.place(a.id, 'B-STD', base(36), a.lengthIn - 36);   // ends in the corner that run b starts in
  assert.equal(app.view.conflicts.length, 0);
  app.place(b.id, 'B-STD', base(36), 0);
  assert.ok(app.view.conflicts.length >= 1);
  assert.ok(app.view.warnings.some((w) => /overlaps/.test(w)));
});

test('exportGlb returns a binary glTF for the room and cabinets', () => {
  const app = room();
  app.place(app.view.runs[0].id, 'B-STD', base(24), 0);
  const r = app.exportGlb();
  assert.equal(new DataView(r.glb.buffer, r.glb.byteOffset).getUint32(0, true), 0x46546c67);
  assert.equal(r.counts.walls, 4);
  assert.ok(r.counts.cabinets >= 1);
});

test('resize changes width and price, and is refused when the cabinet would hit its neighbour', () => {
  const app = room();
  const run = app.view.runs[0];
  app.place(run.id, 'B-STD', base(24), 0);
  app.place(run.id, 'B-STD', base(24), 24);
  const [a] = app.view.runs[0].items;
  assert.throws(() => app.resize(run.id, a.id, 30), /overlaps/);
  const before = app.view.quote.totalCents;
  app.resize(run.id, app.view.runs[0].items[1].id, 30);
  assert.ok(app.view.quote.totalCents > before);
  assert.equal(app.view.runs[0].items[1].width, 30);
});

test('subscribers are told about every change', () => {
  const app = createApp({ catalog });
  let n = 0; app.subscribe(() => n++);
  app.newRoom(10, 10); app.undo(); app.redo();
  assert.equal(n, 3);
});

test('history lists labelled steps and goTo steps back and forward through them', () => {
  const app = createApp({ catalog });
  assert.deepEqual(app.history, { labels: [], position: 0 });
  app.newRoom(12, 10);
  const run = app.view.runs[0];
  app.place(run.id, 'B-STD', base(24), 0);
  app.place(run.id, 'B-STD', base(24), 24);
  assert.deepEqual(app.history.labels, ['New room', 'Place B-STD', 'Place B-STD']);
  assert.equal(app.history.position, 3);
  app.goTo(1);
  assert.equal(app.view.runs[0].items.length, 0);
  assert.equal(app.history.position, 1);
  assert.equal(app.canRedo, true);
  app.goTo(3);
  assert.equal(app.view.runs[0].items.length, 2);
  assert.throws(() => app.goTo(9), /range/);
});

test('a new edit after stepping back drops the abandoned future', () => {
  const app = createApp({ catalog });
  app.newRoom(12, 10);
  const run = app.view.runs[0];
  app.place(run.id, 'B-STD', base(24), 0);
  app.goTo(1);
  app.addOpening(app.view.runs[0].wallId, 'window', 2, 3);
  assert.deepEqual(app.history.labels, ['New room', 'Add window']);
  assert.equal(app.canRedo, false);
});

test('a refused edit adds no history step', () => {
  const app = room();
  assert.throws(() => app.place(app.view.runs[0].id, 'B-STD', base(34), 0));
  assert.deepEqual(app.history.labels, ['New room']);
});
