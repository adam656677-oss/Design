import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { segmentsFromPoints } from '../app/wallTool.js';
import { snapMove } from '../app/dragMove.js';
import { crossRunObstacles, cornerEndOf } from '../src/cabinets/crossrun.js';
import { importCatalog } from '../src/catalog/catalog.js';

const catalog = importCatalog(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
const std = (w) => ({ width: w, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' } });
const wallSel = (w) => ({ width: w, height: 30, depth: 12, options: { doorStyle: 'glass', finish: 'white' } });
const LS = { width: 33, height: 34.5, depth: 33, options: { doorStyle: 'shaker', finish: 'white' } };
const BLIND = (w = 36) => ({ width: w, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' } });
const WBLIND = { width: 27, height: 36, depth: 12, options: { doorStyle: 'shaker', finish: 'white' } };
const room = (w = 12, d = 10) => {
  const app = createApp({ catalog });
  app.newRoom(w, d);
  return app;
};
const lroom = () => {
  const app = createApp({ catalog });
  app.addWalls(
    segmentsFromPoints(
      [
        [0, 0],
        [16, 0],
        [16, 8],
        [8, 8],
        [8, 14],
        [0, 14],
      ].map(([x, y]) => ({ x, y })),
      true,
    ),
  );
  return app;
};

test('a corner cabinet goes into the first free inside corner and carries its corner details', () => {
  const app = room();
  const run = app.view.runs[0];
  app.placeCorner(run.id, 'LS-CORNER', LS);
  const it = app.view.runs[0].items[0];
  near(it.u, 0);
  assert.equal(it.corner.kind, 'lazySusan');
  assert.equal(it.type, 'corner');
  assert.equal(cornerEndOf(app.view.runs[0], it), 'start');
  assert.deepEqual(app.history.labels.at(-1), 'Place LS-CORNER');
});

test('the end can be named, and a second corner cabinet takes the other corner', () => {
  const app = room();
  const run = app.view.runs[0];
  app.placeCorner(run.id, 'BB-BLIND', BLIND(42), 'end');
  const it = app.view.runs[0].items[0];
  near(it.u + it.width, app.view.runs[0].lengthIn);
  assert.equal(cornerEndOf(app.view.runs[0], it), 'end');
  app.placeCorner(run.id, 'LS-CORNER', LS); // auto: the only free corner left on this wall is the start
  assert.equal(app.view.runs[0].items.length, 2);
  near(app.view.runs[0].items[0].u, 0);
});

test('a corner that something already stands in is refused, and says what', () => {
  const app = room();
  const [a, , , d] = app.view.runs;
  app.placeCorner(a.id, 'LS-CORNER', LS, 'start'); // fills the corner shared with run 3's end
  assert.throws(() => app.placeCorner(d.id, 'BB-BLIND', BLIND(), 'end'), /LS-CORNER already stands in that corner/);
  assert.equal(app.view.runs[3].items.length, 0);
});

test('only inside corners take a corner cabinet', () => {
  const app = lroom();
  const outside = app.view.runs.find((r) => r.link.endKind === 'outside');
  assert.throws(() => app.placeCorner(outside.id, 'BB-BLIND', BLIND(), 'end'), /no inside corner at the end/);
  assert.throws(() => app.placeCorner(app.view.runs[0].id, 'B-STD', std(24)), /not a corner cabinet/);
  const straight = createApp({ catalog });
  straight.addWalls(
    segmentsFromPoints(
      [
        [0, 0],
        [6, 0],
        [12, 0],
        [12, 9],
        [0, 9],
      ].map(([x, y]) => ({ x, y })),
      true,
    ),
  );
  const run = straight.view.runs.find((r) => r.link.startKind === undefined && r.link.endKind === undefined);
  if (run) assert.throws(() => straight.placeCorner(run.id, 'BB-BLIND', BLIND()), /no inside corner/);
});

test('a wall corner cabinet hangs at 54 in and does not block the base cabinet in the same corner', () => {
  const app = room();
  const [a, , , d] = app.view.runs;
  app.placeCorner(a.id, 'BB-BLIND', BLIND(36), 'start');
  app.placeCorner(d.id, 'WB-BLIND', WBLIND, 'end'); // same corner, one layer up
  const wall = app.view.runs[3].items[0];
  assert.equal(wall.bottom, 54);
  assert.equal(wall.corner.kind, 'blind');
  assert.equal(app.view.conflicts.length, 0);
});

test('a cabinet placed flush to the end stops short of the corner cabinet on the next wall', () => {
  const app = room();
  const [a, , , d] = app.view.runs;
  app.placeCorner(a.id, 'BB-BLIND', BLIND(36), 'start'); // 24 deep: occupies the last 24 in of run 3
  app.placeFlush(d.id, 'B-STD', std(24), 'end');
  const it = app.view.runs[3].items[0],
    L = app.view.runs[3].lengthIn;
  near(it.u + it.width, L - 24);
  assert.equal(app.view.conflicts.length, 0);
});

test('a drag cannot drop a cabinet onto a corner cabinet from the next wall, and snaps to its edge', () => {
  const app = room();
  const [a, , , d] = app.view.runs;
  app.placeCorner(a.id, 'LS-CORNER', LS, 'start');
  app.place(d.id, 'B-STD', std(24), 20);
  const run = app.view.runs[3],
    item = run.items[0],
    L = run.lengthIn;
  const obstacles = crossRunObstacles(run, app.view.runs);
  const bad = snapMove(run, item, L - 40, { tolerance: 0.1, obstacles });
  assert.equal(bad.valid, false);
  assert.match(bad.reason, /LS-CORNER/);
  const snapped = snapMove(run, item, L - 33 - 24 - 1.5, { tolerance: 2, obstacles });
  near(snapped.u, L - 33 - 24);
  assert.equal(snapped.valid, true);
  assert.equal(snapped.snap, 'neighbour');
});

test('addFillers fills a gap of 3 in or less between base cabinets, matching the finish', () => {
  const app = room();
  const run = app.view.runs[0];
  app.place(run.id, 'B-STD', { ...std(24), options: { doorStyle: 'shaker', finish: 'gray', hardware: 'none' } }, 0);
  app.place(run.id, 'B-STD', std(24), 26.5); // 2.5 in gap
  const r = app.addFillers(run.id);
  assert.equal(r.placed, 1);
  const f = app.view.runs[0].items.find((i) => i.sku === 'F-BASE');
  near(f.u, 24);
  near(f.width, 2.5);
  assert.equal(f.bottom, 0);
  assert.equal(f.snapshot.options.finish, 'gray');
  assert.ok(f.priceCents > 0);
  assert.equal(app.history.labels.at(-1), 'Add fillers');
  assert.throws(() => app.addFillers(run.id), /need fillers|No gaps/);
});

test('addFillers works in the wall row with the wall filler', () => {
  const app = room();
  const run = app.view.runs[0];
  app.place(run.id, 'W-GLS', wallSel(24), 0);
  app.place(run.id, 'W-GLS', wallSel(24), 26);
  app.addFillers(run.id);
  const f = app.view.runs[0].items.find((i) => i.sku === 'F-WALL');
  assert.ok(f);
  assert.equal(f.bottom, 54);
  near(f.width, 2);
  near(f.top - f.bottom, 30);
});

test('a gap against a corner cabinet on the next wall counts, because that cabinet fills the corner end', () => {
  const app = room();
  const [a, , , d] = app.view.runs;
  app.placeCorner(a.id, 'LS-CORNER', LS, 'start');
  const L = app.view.runs[3].lengthIn;
  app.place(d.id, 'B-STD', std(24), L - 33 - 24 - 2); // leaves 2 in before the lazy susan
  assert.equal(app.view.gaps[d.id].filter((g) => g.layer === 'floor' && g.status === 'filler').length, 1);
  app.addFillers(d.id);
  const f = app.view.runs[3].items.find((i) => i.sku === 'F-BASE');
  assert.ok(f);
  near(f.width, 2);
  near(f.u + f.width, L - 33);
  assert.equal(app.view.conflicts.length, 0);
});

test('a catalog gap smaller than 3/4 in or larger than 3 in is left alone', () => {
  const app = room();
  const run = app.view.runs[0];
  app.place(run.id, 'B-STD', std(24), 0);
  app.place(run.id, 'B-STD', std(24), 24.5);
  app.place(run.id, 'B-STD', std(24), 52);
  assert.throws(() => app.addFillers(run.id), /need fillers/); // 0.5 in and 3.5 in gaps
});

test('moving a wall filler to another wall keeps it on the wall row', () => {
  const app = room();
  const [a, b] = app.view.runs;
  app.place(a.id, 'W-GLS', wallSel(24), 0);
  app.place(a.id, 'W-GLS', wallSel(24), 26);
  app.addFillers(a.id);
  const f = app.view.runs[0].items.find((i) => i.sku === 'F-WALL');
  app.moveTo(a.id, f.id, b.id, 10);
  assert.equal(app.view.runs[1].items[0].bottom, 54);
});

test('with no position, a cabinet goes into the first free spot, even when a corner cabinet holds the end of the wall', () => {
  const app = room();
  const run = app.view.runs[1];
  app.placeCorner(run.id, 'BD-DIAG', { width: 36, height: 34.5, depth: 36, options: { doorStyle: 'shaker', finish: 'white' } }, 'end');
  app.place(run.id, 'B-STD', std(24));
  const it = app.view.runs[1].items.find((i) => i.sku === 'B-STD');
  near(it.u, 0);
  assert.equal(app.view.conflicts.length, 0);
});

test('first fit fills a hole left in the middle, and still goes in order when there is none', () => {
  const app = room();
  const run = app.view.runs[0];
  app.place(run.id, 'B-STD', std(24));
  app.place(run.id, 'B-STD', std(24));
  assert.deepEqual(
    app.view.runs[0].items.map((i) => i.u),
    [0, 24],
  );
  app.place(run.id, 'B-STD', std(24), 60); // leaves a 12 in hole at 48..60
  app.place(run.id, 'B-STD', std(12));
  assert.deepEqual(
    app.view.runs[0].items.map((i) => i.u),
    [0, 24, 48, 60],
  );
});

test('first fit steps past a door and past a corner cabinet on the next wall', () => {
  const app = room();
  const run = app.view.runs[0];
  app.addOpening(run.wallId, 'door', 0.5, 3); // door at the start of the wall
  app.place(run.id, 'B-STD', std(24));
  const door = app.view.runs[0].openings[0];
  assert.ok(app.view.runs[0].items[0].u >= door.u + door.width - 1e-6);
  const room2 = createApp({ catalog });
  room2.newRoom(12, 10);
  const [a, , , d] = room2.view.runs;
  room2.placeCorner(a.id, 'LS-CORNER', LS, 'start'); // blocks the last 33 in of run 3
  const L = room2.view.runs[3].lengthIn;
  for (const w of [36, 36, 9]) room2.place(d.id, 'B-STD', std(w)); // 81 in: fills up to the corner cabinet (82.5 in available)
  const ends = room2.view.runs[3].items.filter((i) => i.sku === 'B-STD').map((i) => i.u + i.width);
  assert.ok(Math.max(...ends) <= L - 33 + 1e-6, `last cabinet ends at ${Math.max(...ends)}, corner cabinet starts at ${L - 33}`);
  assert.equal(room2.view.conflicts.length, 0);
  assert.throws(() => room2.place(d.id, 'B-STD', std(24)), /does not fit: LS-CORNER on the next wall is in the way/);
  assert.equal(room2.view.runs[3].items.filter((i) => i.sku === 'B-STD').length, 3);
});
