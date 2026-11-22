import test from 'node:test';
import assert from 'node:assert/strict';
import { pipeCapacity, rationalQ, planSwale, planDrain, planDrainRun, drainageReport, swalePoints } from '../src/site/drainage.js';

const areas = (o = {}) => ({ roof: 0, paving: 0, gravel: 0, lawn: 0, beds: 0, site: 10000, ...o });

test('Manning full-flow capacity and the rational method', () => {
  // 4 in smooth pipe at 1 %: about 0.21 cfs (hand check: A 0.0873 sq ft, R 0.0833 ft, 1.49/0.011 x 0.0873 x 0.1908 x 0.1)
  assert.ok(Math.abs(pipeCapacity(4, 1) - 0.226) < 0.01, String(pipeCapacity(4, 1)));
  assert.ok(pipeCapacity(6, 1) > pipeCapacity(4, 1) * 2.5);
  // 0.95 x 4 in/h x 43560 sq ft = 3.8 cfs
  assert.equal(rationalQ(0.95, 4, 43560), 3.8);
});

test('a swale must keep falling; a berm is not checked for fall', () => {
  const ground = (x) => 100 - 0.02 * x;
  const good = drainageReport({
    swales: [
      planSwale({
        points: [
          { x: 0, y: 0 },
          { x: 50, y: 0 },
        ],
      }),
    ],
    drains: [],
    runs: [],
    groundAt: ground,
    areas: areas(),
    intensity: 4,
  });
  assert.equal(good.swales[0].slope, 2);
  assert.equal(good.problems.length, 0);
  const flat = drainageReport({
    swales: [
      planSwale({
        points: [
          { x: 0, y: 0 },
          { x: 50, y: 0 },
        ],
      }),
    ],
    drains: [],
    runs: [],
    groundAt: () => 100,
    areas: areas(),
    intensity: 4,
  });
  assert.match(flat.problems.join(' '), /falls only 0 %/);
  const dip = drainageReport({
    swales: [
      planSwale({
        points: [
          { x: 0, y: 0 },
          { x: 25, y: 0 },
          { x: 50, y: 0 },
        ],
      }),
    ],
    drains: [],
    runs: [],
    groundAt: (x) => (x <= 25 ? 100 - 0.08 * x : 98 + 0.04 * (x - 25)),
    areas: areas(),
    intensity: 4,
  });
  assert.match(dip.problems.join(' '), /rises and falls/);
  const berm = drainageReport({ swales: [planSwale({ kind: 'berm' })], drains: [], runs: [], groundAt: () => 100, areas: areas(), intensity: 4 });
  assert.equal(berm.problems.length, 0);
});

test('swale points lower the centre line and keep the edges at the ground', () => {
  const pts = swalePoints(
    planSwale({
      depth: 1,
      width: 6,
      points: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
      ],
    }).swale,
    () => 100,
  );
  assert.ok(pts.some((p) => p.y === 0 && p.z === 99));
  assert.ok(pts.some((p) => Math.abs(p.y - 3) < 1e-9 && p.z === 100));
  const berm = swalePoints(
    planSwale({
      kind: 'berm',
      depth: 2,
      points: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
      ],
    }).swale,
    () => 100,
  );
  assert.ok(berm.some((p) => p.y === 0 && p.z === 102));
});

test('a drain pipe from a downspout to a basin: slope, capacity, and problems', () => {
  const ground = (x) => 100 - 0.03 * x;
  const drains = [planDrain({ kind: 'basin', x: 50, y: 0, depth: 2 })];
  const ok = drainageReport({
    swales: [],
    drains,
    runs: [
      planDrainRun({
        size: 4,
        serves: 600,
        points: [
          { x: 0, y: 0 },
          { x: 50, y: 0 },
        ],
      }),
    ],
    groundAt: ground,
    areas: areas(),
    intensity: 4,
  });
  const r = ok.runs[0];
  // start invert 100 - 1 = 99; basin rim 98.5, invert 96.5; slope 2.5 / 50 = 5 %
  assert.equal(r.startInvert, 99);
  assert.equal(r.endInvert, 96.5);
  assert.equal(r.slope, 5);
  assert.ok(r.capacity > r.flow);
  assert.equal(ok.problems.length, 0);
  // uphill to a shallow basin on higher ground
  const up = drainageReport({
    swales: [],
    drains: [planDrain({ x: 50, y: 0, depth: 0.5 })],
    runs: [
      planDrainRun({
        points: [
          { x: 0, y: 0 },
          { x: 50, y: 0 },
        ],
      }),
    ],
    groundAt: (x) => 100 + 0.03 * x,
    areas: areas(),
    intensity: 4,
  });
  assert.match(up.problems.join(' '), /runs uphill/);
  // a big roof on a small pipe
  const small = drainageReport({
    swales: [],
    drains,
    runs: [
      planDrainRun({
        size: 3,
        serves: 20000,
        points: [
          { x: 0, y: 0 },
          { x: 50, y: 0 },
        ],
      }),
    ],
    groundAt: ground,
    areas: areas(),
    intensity: 4,
  });
  assert.match(small.problems.join(' '), /use a larger pipe/);
});

test('runoff goes up when roofs and paving replace natural ground', () => {
  const r = drainageReport({ swales: [], drains: [], runs: [], groundAt: null, areas: areas({ roof: 2000, paving: 1000, lawn: 3000 }), intensity: 4 });
  assert.ok(r.runoff.after > r.runoff.before);
  assert.ok(r.runoff.extraCuFt > 0);
  assert.match(r.notes.join(' '), /local stormwater rules/);
});
