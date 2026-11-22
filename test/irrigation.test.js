import test from 'node:test';
import assert from 'node:assert/strict';
import { planHead, planIrrPipe, pipeHydraulics, irrigationZones, normalizeIrrigation, throwOutline } from '../src/landscape/irrigation.js';

const square = (zone, r, type = 'spray') =>
  [
    [0, 0],
    [r, 0],
    [r, r],
    [0, r],
  ].map(([x, y]) => planHead({ type, zone, x, y, radius: r }));

test('a head flows from its precipitation rate over its share of the spacing', () => {
  assert.equal(planHead({ type: 'spray', radius: 12 }).gpm, 2.39);
  assert.equal(planHead({ type: 'spray', radius: 12, arc: 180 }).gpm, 1.2);
  assert.equal(planHead({ type: 'rotor', radius: 35 }).gpm, 6.36);
  assert.equal(planHead({ type: 'spray', radius: 12, gpm: 2.6 }).gpm, 2.6);
  assert.equal(planHead({ type: 'drip' }).gpm, 0.02);
});

test('velocity and Hazen-Williams friction in a pipe', () => {
  const h = pipeHydraulics(10, 1, 'pvc');
  assert.equal(h.velocity, 2.88);
  assert.ok(h.psiPer100 > 1.2 && h.psiPer100 < 1.4, String(h.psiPer100));
  assert.ok(pipeHydraulics(10, 1, 'poly').psiPer100 > h.psiPer100);
  assert.ok(pipeHydraulics(10, '0.5').velocity > 5);
});

test('a good spray zone: flow, pressure left, head to head, weekly minutes', () => {
  const heads = square(1, 12),
    pipe = planIrrPipe({
      zone: 1,
      size: 1,
      points: [
        { x: -10, y: 0 },
        { x: 12, y: 0 },
      ],
    });
  const r = irrigationZones(heads, [pipe], normalizeIrrigation({ staticPsi: 60, supplyGpm: 12 }));
  const z = r.zones[0];
  assert.equal(z.heads, 4);
  assert.equal(z.gpm, 9.56);
  assert.equal(r.problems.length, 0, r.problems.join(' | '));
  assert.ok(z.pressureLeft > 30);
  // 1.5 in/week ET x 0.8 lawn / 0.65 efficiency = 1.85 in; at 1.6 in/h that is about 69 minutes a week
  assert.equal(z.depth, 1.85);
  assert.equal(z.minutesPerWeek, 69);
  assert.equal(z.gallonsPerWeek, Math.round(9.56 * 69));
  assert.ok(!r.notes.some((t) => /does not reach/.test(t)));
});

test('problems: mixed heads, too much flow, a fast pipe, too little pressure, gaps', () => {
  const mixed = [...square(1, 12), planHead({ type: 'rotor', zone: 1, x: 40, y: 0 })];
  assert.match(irrigationZones(mixed, [], null).problems.join(' '), /mixes spray and rotor/);
  const big = [...square(2, 12), ...square(2, 12).map((h) => ({ ...h, head: { ...h.head, x: h.head.x + 24 } }))];
  assert.match(irrigationZones(big, [], normalizeIrrigation({ supplyGpm: 10 })).problems.join(' '), /needs 19\.12 gpm/);
  const fast = irrigationZones(
    square(3, 12),
    [
      planIrrPipe({
        zone: 3,
        size: '0.5',
        points: [
          { x: 0, y: 0 },
          { x: 50, y: 0 },
        ],
      }),
    ],
    null,
  );
  assert.match(fast.problems.join(' '), /ft\/s; keep it under 5/);
  const low = irrigationZones(square(4, 35, 'rotor'), [], normalizeIrrigation({ staticPsi: 40 }));
  assert.match(low.problems.join(' '), /the heads need 45 psi/);
  const sparse = [planHead({ zone: 5, x: 0, y: 0, radius: 10 }), planHead({ zone: 5, x: 30, y: 0, radius: 10 })];
  assert.match(irrigationZones(sparse, [], null).notes.join(' '), /2 heads do not reach the next head/);
});

test('a drip zone gets a budget without a precipitation rate, and a part circle has a wedge outline', () => {
  const drip = Array.from({ length: 30 }, (_, i) => planHead({ type: 'drip', zone: 6, x: i, y: 0 }));
  const z = irrigationZones(drip, [], null).zones[0];
  assert.ok(z.minutesPerWeek > 0);
  assert.equal(z.types[0], 'drip');
  const w = throwOutline({ x: 0, y: 0, radius: 10, arc: 90, start: 0 });
  assert.deepEqual(w[0], { x: 0, y: 0 });
  assert.deepEqual(w[1], { x: 10, y: 0 });
  assert.deepEqual(w.at(-1), { x: 0, y: 10 });
  assert.equal(throwOutline({ x: 0, y: 0, radius: 10, arc: 360, start: 0 }), null);
});
