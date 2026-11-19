import test from 'node:test';
import assert from 'node:assert/strict';
import { makeOpening, validateOpenings, wallProfile, toWorld, moveOpening } from '../src/core/openings.js';
const wall = { start: { x: 0, y: 0 }, end: { x: 12, y: 0 }, thickness: 0.5, height: 8 };
const close = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);

test('window becomes a hole; net area reduced', () => {
  const p = wallProfile(wall, [makeOpening('window', 4)]);
  assert.equal(p.holes.length, 1);
  assert.equal(p.outline.length, 4);
  close(p.openingArea, 12);
  close(p.netArea, 96 - 12);
});
test('floor-level door becomes a notch, not a hole', () => {
  const p = wallProfile(wall, [makeOpening('door', 2)]);
  assert.equal(p.holes.length, 0);
  assert.equal(p.outline.length, 8);
  close(p.openingArea, 3 * (6 + 8 / 12));
});
test('door and window together', () => {
  const p = wallProfile(wall, [makeOpening('window', 8), makeOpening('door', 1)]);
  assert.equal(p.holes.length, 1);
  assert.equal(p.outline.length, 8);
  close(p.openingArea, 20 + 12);
});
test('two doors keep outline ordered along the wall', () => {
  const p = wallProfile(wall, [makeOpening('door', 7), makeOpening('door', 1)]);
  assert.deepEqual(p.outline.map((q) => q.x).slice(0, 9), [0, 1, 1, 4, 4, 7, 7, 10, 10]);
});
test('out-of-bounds, overlapping, header, and size problems are reported', () => {
  assert.ok(validateOpenings(wall, [makeOpening('window', 10)]).length);
  assert.ok(validateOpenings(wall, [makeOpening('window', 0)]).length);
  assert.ok(validateOpenings(wall, [makeOpening('window', 2, { id: 'a' }), makeOpening('window', 4, { id: 'b' })]).some((m) => m.includes('overlap')));
  assert.ok(validateOpenings(wall, [makeOpening('window', 2, { sill: 5 })]).some((m) => m.includes('header')));
  assert.ok(validateOpenings(wall, [makeOpening('window', 2, { width: 0 })]).length);
  assert.throws(() => wallProfile(wall, [makeOpening('window', 11)]));
});
test('touching but non-overlapping openings are allowed; stacked vertically ok', () => {
  assert.deepEqual(validateOpenings(wall, [makeOpening('window', 1), makeOpening('window', 4)]), []);
  assert.deepEqual(validateOpenings(wall, [makeOpening('window', 1, { sill: 1, height: 1 }), makeOpening('window', 1, { sill: 3, height: 1 })]), []);
});
test('unknown kind', () => assert.throws(() => makeOpening('skylight', 1)));
test('toWorld maps along and across wall', () => {
  const w2 = { start: { x: 0, y: 0 }, end: { x: 0, y: 10 }, thickness: 1, height: 8, baseElevation: 2 };
  const p = toWorld(w2, 4, 3, 1);
  close(p.x, -0.5);
  close(p.y, 4);
  close(p.z, 5);
  const q = toWorld(wall, 5, 0);
  close(q.x, 5);
  close(q.y, 0);
});
test('moveOpening validates and does not mutate', () => {
  const ops = [makeOpening('window', 2, { id: 'w' })];
  const out = moveOpening(wall, ops, 'w', 6);
  close(out[0].offset, 6);
  close(ops[0].offset, 2);
  assert.throws(() => moveOpening(wall, ops, 'w', 11));
});
