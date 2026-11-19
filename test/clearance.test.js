// Furniture clearances: overlaps between pieces, pieces in walls and door swings, room round beds and dining tables.
import test from 'node:test';
import assert from 'node:assert/strict';
import { planFurniture } from '../src/furniture/furniture.js';
import { furnitureClearances, overlapDepth } from '../src/furniture/clearance.js';
import { buildArch, normalizeArch } from '../src/arch/arch.js';

const P = (x, y) => ({ x, y });
const sq = (x0, y0, x1, y1) => [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)];
// a 20 x 16 ft room, walls 0.5 ft thick on the lines
const box = (W = 20, D = 16) => {
  const c = [P(0, 0), P(W, 0), P(W, D), P(0, D)],
    walls = {};
  c.forEach((p, i) => (walls[`w${i}`] = { id: `w${i}`, start: p, end: c[(i + 1) % 4], thickness: 0.5, height: 8, level: 'L1' }));
  return walls;
};
const levels = [{ id: 'L1' }];
const run = (pieces, extra = {}) =>
  furnitureClearances({ furniture: pieces.map((p) => planFurniture({ levelId: 'L1', ...p })), walls: box(), levels, ...extra });

test('overlap depth of convex polygons: apart, touching and overlapping', () => {
  assert.equal(overlapDepth(sq(0, 0, 1, 1), sq(2, 0, 3, 1)), 0);
  assert.equal(overlapDepth(sq(0, 0, 1, 1), sq(1, 0, 2, 1)), 0, 'touching edges do not overlap');
  assert.ok(Math.abs(overlapDepth(sq(0, 0, 1, 1), sq(0.75, 0.5, 2, 2)) - 0.25) < 1e-9);
});
test('two pieces in the same place overlap; apart they do not; on different levels they never do', () => {
  assert.ok(
    run([
      { template: 'sofa', x: 5, y: 5 },
      { template: 'armchair', x: 6, y: 5.5 },
    ]).problems.some((t) => /overlap/.test(t)),
  );
  assert.deepEqual(
    run([
      { template: 'sofa', x: 2, y: 2 },
      { template: 'armchair', x: 14, y: 8 },
    ]).problems,
    [],
  );
  const r = furnitureClearances({
    furniture: [planFurniture({ template: 'sofa', x: 5, y: 5, levelId: 'L1' }), planFurniture({ template: 'armchair', x: 6, y: 5.5, levelId: 'L2' })],
    walls: box(),
    levels: [{ id: 'L1' }, { id: 'L2' }],
  });
  assert.ok(!r.problems.some((t) => /overlap/.test(t)));
});
test('a piece across a wall runs into it; one turned 90 degrees is measured by its turned outline', () => {
  assert.ok(run([{ template: 'bookcase', x: 19.5, y: 5 }]).problems.some((t) => /runs into a wall/.test(t)));
  assert.deepEqual(run([{ template: 'bookcase', x: 17, y: 5 }]).problems, []);
  // a 30 x 12 in bookcase turned 90 degrees about its corner at x 19.5 stretches to x 18.5, clear of the wall at x 19.75
  assert.deepEqual(run([{ template: 'bookcase', x: 19.5, y: 5, rotation: 90 }]).problems, []);
});
test('a piece in a door swing is a problem; out of the swing, or by a sliding door, it is not', () => {
  const openings = { d1: { id: 'd1', wallId: 'w0', kind: 'door', offset: 8, width: 3, swing: 'left' } };
  assert.ok(run([{ template: 'armchair', x: 8.5, y: 0.5 }], { openings }).problems.some((t) => /door swings/.test(t)));
  assert.ok(!run([{ template: 'armchair', x: 13, y: 0.5 }], { openings }).problems.some((t) => /door swings/.test(t)));
  const sliding = { d1: { ...openings.d1, type: 'patio-slider' } };
  const op = (t) => (t === 'patio-slider' ? { operation: 'sliding' } : null);
  assert.ok(!run([{ template: 'armchair', x: 8.5, y: 0.5 }], { openings: sliding, openingType: op }).problems.some((t) => /door swings/.test(t)));
});
test('a bed against a side wall is noted; with room on both sides and at the foot it is not; nightstands by the head are fine', () => {
  // queen 62 x 82 in, headboard at the back (y = 16 wall): 5.17 x 6.83 ft
  const tight = run([{ template: 'bed', x: 0.3, y: 8.8 }]);
  assert.ok(tight.notes.some((t) => /left side/.test(t)));
  const ok = run([
    { template: 'bed', x: 7, y: 8.8 },
    { template: 'nightstand', x: 4.9, y: 14.2 },
    { template: 'nightstand', x: 12.4, y: 14.2 },
  ]);
  assert.deepEqual(ok.notes, [], JSON.stringify(ok));
  assert.deepEqual(ok.problems, []);
});
test('a dining table needs about 36 in round it, but its chairs may stand there', () => {
  assert.ok(run([{ template: 'table', x: 1, y: 6 }]).notes.some((t) => /chairs may not pull out/.test(t) && /left end/.test(t)));
  assert.deepEqual(
    run([
      { template: 'table', x: 7, y: 6 },
      { template: 'diningChair', x: 8, y: 4.5 },
    ]).notes,
    [],
  );
});
test('the checks reach the arch problems that the Checks panel lists', () => {
  const walls = box();
  const arch = {
    furniture: { a: { id: 'a', template: 'sofa', x: 5, y: 5, levelId: 'L1' }, b: { id: 'b', template: 'armchair', x: 6, y: 5.5, levelId: 'L1' } },
  };
  const out = buildArch(normalizeArch(arch), levels, { walls, openings: {}, rooms: [] });
  assert.ok(
    out.problems.some((t) => /^Furniture: .*overlap/.test(t)),
    out.problems.join('\n'),
  );
});
