import test from 'node:test';
import assert from 'node:assert/strict';
import { planStair, stairBoxes, normalizeStair, STAIR_RULES } from '../src/arch/stairs.js';
const near = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) < tol, `${a} is not ${b}`);

test('a straight stair for a 108 in rise: fewest risers under the limit, a minimum tread, and the numbers add up', () => {
  const p = planStair({ totalRise: 108, width: 36 });
  assert.equal(p.risers, 14);
  near(p.riserHeight, 7.714);
  assert.equal(p.treads, 13);
  assert.equal(p.treadDepth, 10);
  near(p.totalRun, 130);
  assert.equal(p.ok, true, p.problems.join('; '));
  near(p.riserHeight * p.risers, 108);
  assert.ok(
    p.notes.some((n) => /2 x riser/.test(n)),
    'the comfort rule is a note, not a problem',
  );
});
test('a taller rise gets a deeper tread when that keeps 2 x riser + tread near 25 in', () => {
  const p = planStair({ totalRise: 96 });
  assert.equal(p.risers, 13);
  assert.equal(p.treadDepth, 10.125);
  near(2 * p.riserHeight + p.treadDepth, 24.9, 0.05);
  assert.equal(p.notes.length, 0);
});
test('headroom: the floor opening has to reach back to where there is 6 ft 8 in clear', () => {
  const p = planStair({ totalRise: 108, floorThickness: 10 });
  near(p.openingLength, 130 - ((98 - 80) * 10) / p.riserHeight, 0.01);
  const thick = planStair({ totalRise: 108, floorThickness: 14 });
  assert.ok(thick.openingLength > p.openingLength, 'a thicker floor needs a longer opening');
});
test('limits: too many inches per riser, too shallow, too narrow and too tall a flight are problems', () => {
  assert.match(planStair({ totalRise: 108, risers: 12 }).problems.join(), /9 in, over the 7.75/);
  assert.match(planStair({ totalRise: 108, treadDepth: 8.5 }).problems.join(), /under the 10 in minimum/);
  assert.match(planStair({ totalRise: 108, width: 30 }).problems.join(), /30 in wide/);
  assert.match(planStair({ totalRise: 160 }).problems.join(), /without a landing/);
  assert.equal(
    planStair({ totalRise: 160, shape: 'L' }).problems.some((p) => /without a landing/.test(p)),
    false,
    'a landing splits the rise',
  );
  assert.equal(STAIR_RULES.maxRiser, 7.75);
});
test('an L stair: first flight, a square landing, then a flight to the side', () => {
  const p = planStair({ totalRise: 108, shape: 'L', width: 36, turn: 'left' });
  assert.equal(p.flights.length, 2);
  assert.equal(p.flights[0].risers + p.flights[1].risers, 14);
  assert.equal(p.flights[0].treads + 1 + p.flights[1].treads, p.treads, 'the landing stands in for one tread');
  assert.deepEqual(p.footprint, { width: 96, length: 96 });
  assert.equal(p.bounds.x0, -60);
  near(p.flights[1].startRise, 7 * p.riserHeight);
  const right = planStair({ totalRise: 108, shape: 'L', turn: 'right' });
  assert.equal(right.bounds.x0, 0);
  assert.equal(right.bounds.x1, 96);
});
test('a U stair: the second flight comes back beside the first on a landing two flights wide', () => {
  const p = planStair({ totalRise: 108, shape: 'U', width: 36 });
  assert.deepEqual(p.footprint, { width: 72, length: 96 });
  assert.deepEqual(p.flights[1].dir, [0, -1]);
  assert.equal(p.rects.length, 3);
});
test('too few steps for a landing is reported', () => assert.match(planStair({ totalRise: 20, shape: 'L' }).problems.join(), /Too few steps/));
test('boxes: a tread and a riser for every step but the top one, landing slab on turns', () => {
  const b = stairBoxes({ totalRise: 108 });
  assert.equal(b.length, 26);
  near(Math.max(...b.map((x) => x.z1)), 13 * (108 / 14));
  const l = stairBoxes({ totalRise: 108, shape: 'L' });
  assert.equal(l.filter((x) => x.kind === 'landing').length, 1);
  assert.ok(
    l.every((x) => x.x1 > x.x0 && x.y1 > x.y0 && x.z1 > x.z0),
    'every box has volume',
  );
});
test('lumber: stringers every 16 in plus one, sized to the slope', () => {
  const p = planStair({ totalRise: 108, width: 36 });
  assert.equal(p.lumber.stringers, 4);
  assert.equal(p.lumber.risers, 14);
  assert.equal(p.lumber.treads, 13);
  near(p.lumber.stringerLength, Math.hypot(140, 108) + 12, 0.2);
});
test('normalizing keeps bad input in range and ignores unknown shapes', () => {
  const s = normalizeStair({ shape: 'spiral', width: 'x', totalRise: 5000, turn: 'up' });
  assert.equal(s.shape, 'straight');
  assert.equal(s.width, 36);
  assert.equal(s.totalRise, 300);
  assert.equal(s.turn, 'left');
});
import { stairOpening } from '../src/arch/stairs.js';
test('the floor opening: straight stairs open back from the top by the opening length, as wide as the stair', () => {
  const p = planStair({ totalRise: 108, width: 36 }),
    o = stairOpening(p);
  near(o.x1 - o.x0, 36);
  near(o.y1, 130);
  near(o.y1 - o.y0, p.openingLength);
});
test('the opening of an L stair is over its second flight, to the side of the first', () => {
  const p = planStair({ totalRise: 108, shape: 'L', width: 36, turn: 'left' }),
    o = stairOpening(p);
  near(o.y1 - o.y0, 36);
  near(o.x0, -60);
  assert.ok(o.x1 - o.x0 <= p.openingLength + 0.01 && o.x1 - o.x0 > 0);
});
