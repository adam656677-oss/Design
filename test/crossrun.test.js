import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { segmentsFromPoints } from '../app/wallTool.js';
import { crossRunObstacles, blockedBy, freeStart, freeEnd, cornerNeighbour } from '../src/cabinets/crossrun.js';
import { importCatalog } from '../src/catalog/catalog.js';

const catalog = importCatalog(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
const std = (w, extra = {}) => ({ width: w, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' }, ...extra });
const room = (w = 12, d = 10) => {
  const app = createApp({ catalog });
  app.newRoom(w, d);
  return app;
};

test('every end of a rectangular room is an inside corner', () => {
  const app = room();
  for (const r of app.view.runs) {
    assert.equal(r.link.startKind, 'inside');
    assert.equal(r.link.endKind, 'inside');
  }
});

test('the reflex corner of an L-shaped room is an outside corner, the rest are inside', () => {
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
  const kinds = app.view.runs.flatMap((r) => [r.link.startKind, r.link.endKind]);
  assert.equal(kinds.filter((k) => k === 'outside').length, 2); // both runs that meet at (8, 8)
  assert.equal(kinds.filter((k) => k === 'inside').length, 10);
});

test('a collinear join is not a corner at all', () => {
  const app = createApp({ catalog });
  app.addWalls(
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
  const straight = app.view.runs.filter((r) => r.link.startKind === undefined || r.link.endKind === undefined);
  assert.equal(straight.length, 2);
});

test('cornerNeighbour finds the run on the other side of an inside corner', () => {
  const app = room();
  const runs = app.view.runs;
  const n = cornerNeighbour(runs, runs[0], 'start');
  assert.equal(n.run.id, runs[3].id);
  assert.equal(n.end, 'end');
  const m = cornerNeighbour(runs, runs[0], 'end');
  assert.equal(m.run.id, runs[1].id);
  assert.equal(m.end, 'start');
});

test('a cabinet on one wall becomes an obstacle in the frame of the wall around the corner', () => {
  const app = room();
  const [a, , , d] = app.view.runs;
  app.place(a.id, 'BB-BLIND', std(36, {}), 0); // at the start corner of run 0
  const obs = crossRunObstacles(app.view.runs[3], app.view.runs);
  assert.equal(obs.length, 1);
  const o = obs[0],
    L = app.view.runs[3].lengthIn;
  near(o.u1, L, 0.5); // it sits at the end of the neighbour (the shared corner)
  near(o.u1 - o.u0, 24); // 24 in deep, measured along the neighbour wall
  near(o.v1 - o.v0, 36); // 36 in out from the neighbour wall
});

test('freeStart and freeEnd step past obstacles; blockedBy names what is in the way', () => {
  const obs = [{ id: 'x', sku: 'BB-BLIND', u0: 100, u1: 124, v0: 0, v1: 36, bottom: 0, top: 34.5 }];
  const item = { width: 24, depth: 24, bottom: 0, top: 34.5 };
  assert.equal(blockedBy(obs, { ...item, u: 90 }).id, 'x');
  assert.equal(blockedBy(obs, { ...item, u: 124 }), null); // touching is fine
  assert.equal(blockedBy(obs, { ...item, u: 90, bottom: 54, top: 84 }), null); // wall cabinet above a base cabinet
  assert.equal(freeStart(obs, item, 90), 124);
  assert.equal(freeStart(obs, item, 0), 0);
  assert.equal(freeEnd(obs, item, 110), 76); // starts inside the obstacle, steps back flush against its left edge
  assert.equal(freeEnd(obs, item, 124), 124); // already touching only
  assert.equal(freeEnd(obs, item, 200), 200);
});

test('placing without a position goes past a corner cabinet on the neighbouring wall', () => {
  const app = room();
  const [a, , , d] = app.view.runs;
  app.place(a.id, 'LS-CORNER', { width: 33, height: 34.5, depth: 33, options: { doorStyle: 'shaker', finish: 'white' } }, 0); // fills 33 x 33 in at the start corner of run 0
  const L = app.view.runs[3].lengthIn;
  // run 3 meets that corner at its END; place a cabinet flush to the end: it has to stop short of the lazy susan
  app.placeFlush(d.id, 'B-STD', std(24), 'end');
  const placed = app.view.runs[3].items[0];
  assert.ok(placed.u + placed.width <= L - 33 + 1e-6, `ends at ${placed.u + placed.width}, corner cabinet starts at ${L - 33}`);
  assert.equal(app.view.conflicts.length, 0);
});
