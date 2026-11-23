import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { planIsland, islandClearances, kneeSpace, normalizeIsland, seatCount, ISLAND } from '../src/cabinets/island.js';

const catalog = importCatalog(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
const base = (width = 24) => ({ width, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' } });
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;

test('an island sits on its middle and turns about it; the counter overhangs the back for seats', () => {
  const p = planIsland({ x: 10, y: 8, lengthIn: 72, depthIn: 24, overhang: 15 });
  // angle 0: the run goes along +x and the cabinets face +y; the back-left corner is 3 ft left and 1 ft below the middle
  assert.ok(near(p.link.origin.x, 7) && near(p.link.origin.y, 7));
  assert.deepEqual(p.link.dir, { x: 1, y: 0 });
  // counter: 1.5 in past each end and the front, 15 in out over the back
  const xs = p.counter.map((q) => q.x),
    ys = p.counter.map((q) => q.y);
  assert.ok(near(Math.min(...xs), 7 - 1.5 / 12) && near(Math.max(...xs), 13 + 1.5 / 12));
  assert.ok(near(Math.min(...ys), 7 - 15 / 12) && near(Math.max(...ys), 9 + 1.5 / 12));
  // 75 in of counter: three 24 in seats
  assert.equal(p.seats, 3);
  assert.equal(p.seatAt.length, 3);
  // turned a quarter: the run goes along +y
  const q = planIsland({ x: 10, y: 8, angle: 90 });
  assert.ok(near(q.link.dir.x, 0) && near(q.link.dir.y, 1));
  assert.ok(near(q.link.origin.x, 11) && near(q.link.origin.y, 5));
});

test('island seat and knee-space checks, and the bracket note', () => {
  assert.equal(kneeSpace(30), 18);
  assert.equal(kneeSpace(36), 15);
  assert.equal(kneeSpace(42), 12);
  // too many seats for the length
  assert.match(planIsland({ lengthIn: 48, seats: 3 }).problems.join(), /3 seats along 51 in/);
  // a 10 in overhang at counter height is short of knee space
  assert.match(planIsland({ overhang: 10 }).problems.join(), /want 15 in of knee space/);
  // the same overhang at bar height is fine
  assert.deepEqual(planIsland({ overhang: 12, counterHeight: 42 }).problems, []);
  // a 15 in overhang needs support: a note, not a problem
  assert.match(planIsland({ overhang: 15 }).notes.join(), /brackets or a support/);
  // no overhang: no seats, no seat checks
  assert.equal(seatCount(normalizeIsland({ overhang: 0 })), 0);
  assert.deepEqual(planIsland({ overhang: 0 }).problems, []);
  // a peninsula has no overhang at its joined end
  const pen = planIsland({ kind: 'peninsula', x: 0, y: 0, lengthIn: 60 });
  assert.ok(near(Math.min(...pen.counter.map((q) => q.x)), -2.5));
});

test('clearance round an island: work aisle, behind the seats, the ends', () => {
  // a 16 x 14 ft room drawn as four thin walls (plan feet)
  const box = (x0, y0, x1, y1) => [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
  const walls = [box(-0.5, -0.5, 16.5, 0), box(-0.5, 14, 16.5, 14.5), box(-0.5, 0, 0, 14), box(16, 0, 16.5, 14)];
  // in the middle: plenty of room all round
  const mid = planIsland({ x: 8, y: 7 });
  assert.deepEqual(islandClearances(mid, walls).problems, []);
  // pushed towards the top wall: the front (cabinet side, +y) has 30 in, under the 42 in work aisle
  const front = planIsland({ x: 8, y: 14 - (12 + 1.5 + 30) / 12 });
  const c = islandClearances(front, walls);
  assert.ok(near(c.sides.front, 30, 0.01), `front ${c.sides.front}`);
  assert.match(c.problems.join(), /30 in clear in front of its cabinets \(the work aisle\); the guideline is 42 in/);
  // two cooks want 48 in
  assert.match(islandClearances(planIsland({ x: 8, y: 14 - (12 + 1.5 + 45) / 12, cooks: 2 }), walls).problems.join(), /two cooks\); the guideline is 48 in/);
  // seats with 40 in behind them: fine with no traffic, short of 44 in where people walk past
  const y = (12 + 15 + 40) / 12;
  assert.deepEqual(islandClearances(planIsland({ x: 8, y }), walls).problems, []);
  assert.match(
    islandClearances(planIsland({ x: 8, y, walkBehind: true }), walls).problems.join(),
    /behind the seats, where people walk past; the guideline is 44 in/,
  );
  // standing in a wall
  assert.match(islandClearances(planIsland({ x: 1, y: 7 }), walls).problems.join(), /runs into a wall/);
  // a peninsula joined to the left wall: its joined end is not a walkway; one that stops short says so
  const pen = planIsland({ kind: 'peninsula', x: 3, y: 7, lengthIn: 72 });
  assert.deepEqual(islandClearances(pen, walls).problems, []);
  assert.match(
    islandClearances(planIsland({ kind: 'peninsula', x: 4, y: 7, lengthIn: 72 }), walls).problems.join(),
    /joined end is 12 in from the nearest wall/,
  );
  assert.equal(ISLAND.walkway, 36);
});

test('store: an island is a run of its own; cabinets go on it, are checked and go with it', () => {
  const app = createApp({ catalog });
  app.newRoom(16, 14);
  const id = app.addArch('islands', { x: 8, y: 7, lengthIn: 72 });
  const run = app.view.runs.find((r) => r.island?.id === id);
  assert.ok(run, 'island run');
  assert.equal(run.lengthIn, 72);
  assert.equal(run.roomIndex, 0);
  app.place(run.id, 'B-STD', base(24), 0);
  app.place(run.id, 'B-STD', base(24), 24);
  const r2 = app.view.runs.find((r) => r.id === run.id);
  assert.equal(r2.items.length, 2);
  // the cabinets count in the quote like any others
  assert.equal(app.view.schedule.totalQty, 2);
  // the island is listed with the architecture, with its seats
  assert.equal(app.view.arch.islands[0].seats, 3);
  // shortening it under its cabinets is refused
  assert.throws(() => app.updateArch('islands', id, { lengthIn: 36 }), /does not fit/);
  // moved towards a wall: the Checks panel says so
  app.updateArch('islands', id, { y: 14 - 0.25 - (12 + 1.5 + 30) / 12 });
  assert.ok(
    app.view.warnings.some((w) => /Island: .* in clear in front of its cabinets/.test(w)),
    app.view.warnings.join('\n'),
  );
  // deleting the island takes its cabinets
  app.removeArch('islands', id);
  assert.equal(
    app.view.runs.some((r) => r.island),
    false,
  );
  assert.equal(app.view.schedule.totalQty, 0);
  // the file keeps islands and their cabinets
  const app2 = createApp({ catalog });
  app2.newRoom(16, 14);
  const id2 = app2.addArch('islands', { x: 8, y: 7 });
  app2.place(`run-isl_${id2}`, 'B-STD', base(24), 0);
  const app3 = createApp({ catalog });
  app3.load(app2.save());
  assert.equal(app3.view.runs.find((r) => r.island)?.items.length, 1);
});

test('store: an island countertop overhangs its ends, front and seats, with no backsplash', () => {
  const app = createApp({ catalog });
  app.newRoom(16, 14);
  const id = app.addArch('islands', { x: 8, y: 7, lengthIn: 48, overhang: 12 });
  app.place(`run-isl_${id}`, 'B-STD', base(24), 0);
  app.place(`run-isl_${id}`, 'B-STD', base(24), 24);
  app.setSurfaces({ on: true });
  const top = app.view.surfaces.tops.find((t) => t.runIds.includes(`run-isl_${id}`));
  assert.ok(top, 'island top');
  // 48 in of cabinets + 1.5 in each end; 24 in deep + 1.5 in front + 12 in seating overhang
  assert.ok(near(top.lengthIn, 51, 1e-6), `length ${top.lengthIn}`);
  assert.ok(near(top.depthIn, 37.5, 1e-6), `depth ${top.depthIn}`);
  const ys = top.polygons.flat().map((q) => q.y);
  assert.ok(near(Math.min(...ys), 6 - 12 / 12, 1e-6) && near(Math.max(...ys), 8 + 1.5 / 12, 1e-6), ys.join());
  assert.equal(app.view.surfaces.backsplashes.filter((b) => b.runId === `run-isl_${id}`).length, 0);
});

test('store: a peninsula butted against a wall run starts its top at that counter edge and says which wall it joins', () => {
  const app = createApp({ catalog });
  app.newRoom(16, 14);
  const south = app.view.runs.find((r) => Math.abs(r.link.dir.x - 1) < 1e-9 && Math.abs(r.link.dir.y) < 1e-9);
  for (const u of [72, 96, 120]) app.place(south.id, 'B-STD', base(24), u);
  // the wall cabinets' fronts are 2 ft out from the wall face; the peninsula runs north from there, 72 in long, its middle over the wall cabinets
  const x = south.link.origin.x + 108 / 12,
    y = south.link.origin.y + 2 + 3;
  const id = app.addArch('islands', { kind: 'peninsula', x, y, angle: 90, lengthIn: 72, overhang: 12 });
  for (const u of [0, 24, 48]) app.place(`run-isl_${id}`, 'B-STD', base(24), u);
  app.setSurfaces({ on: true });
  const pen = app.view.surfaces.tops.find((t) => t.runIds.includes(`run-isl_${id}`));
  assert.match(pen.island, /Peninsula, joined to wall \d/);
  // its top starts 1 in in (the wall top's front overhang reaches over the first inch) and runs 72 + 1.5 in past the far end
  assert.ok(near(pen.lengthIn, 72 + 1.5 - 1, 1e-6), String(pen.lengthIn));
  assert.ok(!app.view.warnings.some((w) => /joined end is/.test(w)), app.view.warnings.join('\n'));
});
