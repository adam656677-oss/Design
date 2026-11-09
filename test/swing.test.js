
import test from 'node:test'; import assert from 'node:assert/strict';
import { doorLeaves, sectorHitsRect, perpendicularObstacles, oppositeObstacles, swingConflicts, aisleCheck } from '../src/cabinets/swing.js';
const base = (id, u, width, depth = 24) => ({ id, type: 'base', u, width, depth, bottom: 0, top: 34.5 });
test('single and double door leaves', () => {
  const one = doorLeaves(base('a', 0, 30), { count: 1, hinge: 'right' });
  assert.equal(one.leaves[0].quadrant, '-x');
  assert.equal(one.leaves[0].r, 29.875);
  const two = doorLeaves(base('b', 0, 36), { count: 2 });
  assert.equal(two.leaves.length, 2);
  assert.equal(two.leaves[0].r, 17.90625);
  assert.throws(() => doorLeaves(base('c', 0, 36), { count: 3 }));
});
test('sector hit tests', () => {
  const s = { cx: 0, cy: 24, r: 10, quadrant: '+x' };
  assert.equal(sectorHitsRect(s, { x0: 5, x1: 8, y0: 26, y1: 30 }), true);
  assert.equal(sectorHitsRect(s, { x0: 8, x1: 20, y0: 33, y1: 40 }), false);
  assert.equal(sectorHitsRect(s, { x0: -20, x1: -1, y0: 24, y1: 40 }), false);
  assert.equal(sectorHitsRect(s, { x0: 0, x1: 20, y0: 0, y1: 24 }), false);
});
test('perpendicular run in an inside corner blocks the door', () => {
  const runA = { id: 'A', items: [base('a1', 0, 30)] };
  const runB = { id: 'B', items: [base('b1', 24, 24)] };
  const r = swingConflicts(runA, perpendicularObstacles(runB), { a1: { count: 1, hinge: 'right' } });
  assert.deepEqual(r.conflicts, [{ cabinet: 'a1', leaf: 1, obstacle: 'b1' }]);
  assert.deepEqual(r.assumedDoorLayouts, []);
});
test('perpendicular cabinet beside the corner but out of reach is fine', () => {
  const runA = { id: 'A', items: [base('a1', 0, 30)] };
  const runB = { id: 'B', items: [base('b2', 60, 24)] };
  assert.equal(swingConflicts(runA, perpendicularObstacles(runB), { a1: { count: 1, hinge: 'right' } }).conflicts.length, 0);
});
test('opposite run conflicts depend on the gap', () => {
  const runA = { id: 'A', items: [base('a1', 90, 30)] };
  const opp = { id: 'O', lengthIn: 120, items: [base('o1', 0, 30)] };
  const cfg = { a1: { count: 1, hinge: 'left' } };
  assert.equal(swingConflicts(runA, oppositeObstacles(opp, 60), cfg).conflicts.length, 1);
  assert.equal(swingConflicts(runA, oppositeObstacles(opp, 100), cfg).conflicts.length, 0);
});
test('vertical separation avoids false conflicts', () => {
  const wall = { id: 'w1', type: 'wall', u: 0, width: 30, depth: 12, bottom: 54, top: 84 };
  const runA = { id: 'A', items: [wall] };
  const runB = { id: 'B', items: [base('b1', 12, 24)] };
  assert.equal(swingConflicts(runA, perpendicularObstacles(runB), { w1: { count: 1, hinge: 'right' } }).conflicts.length, 0);
});
test('inferred door layouts are flagged', () => {
  const r = swingConflicts({ id: 'A', items: [base('a1', 0, 36)] });
  assert.deepEqual(r.assumedDoorLayouts, ['a1']);
  const none = swingConflicts({ id: 'A', items: [base('a1', 0, 36)] }, [], { a1: { count: 0 } });
  assert.equal(none.assumedDoorLayouts.length, 0);
});
test('aisle width check', () => {
  assert.deepEqual(aisleCheck(24, 24, 100), { aisleIn: 52, ok: true, minAisle: 36 });
  assert.equal(aisleCheck(24, 24, 60).ok, false);
});
