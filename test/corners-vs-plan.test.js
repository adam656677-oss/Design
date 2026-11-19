import test from 'node:test';
import assert from 'node:assert/strict';
import { cornerConflicts, cornerStartOffset } from '../src/cabinets/corners.js';
import { planConflicts } from '../src/cabinets/planConflicts.js';
import { inchesToFeet } from '../src/core/scale.js';

const L = 120;
const cab = (id, u, width, depth, bottom = 0, top = 34.5) => ({ id, sku: id.toUpperCase(), u, width, depth, bottom, top });
// corners.js frame: A along +x, B along +y, both measured from the corner.
const frameA = (items) => ({ id: 'A', lengthIn: L, items });
const frameB = (items) => ({ id: 'B', lengthIn: L, items });
// Same corner for planConflicts.js: cabinets stand to the left of dir, so B starts at its far end and heads back to the corner.
const planA = (items) => ({ id: 'A', lengthIn: L, items, link: { origin: { x: 0, y: 0 }, dir: { x: 1, y: 0 } } });
const planB = (items) => ({
  id: 'B',
  lengthIn: L,
  link: { origin: { x: 0, y: inchesToFeet(L) }, dir: { x: 0, y: -1 } },
  items: items.map((i) => ({ ...i, u: L - (i.u + i.width) })),
});
const both = (a, b) => ({ corner: cornerConflicts(frameA(a), frameB(b)).length, plan: planConflicts([planA(a), planB(b)]).length });

let seed = 12345;
const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const randomCab = (id) => {
  const width = pick([9, 12, 15, 18, 24, 30, 36]),
    depth = pick([12, 24, 36]);
  const [bottom, top] = pick([
    [0, 34.5],
    [54, 84],
    [0, 84],
  ]);
  return cab(id, Math.floor(rnd() * (Math.floor((L - width) / 3) + 1)) * 3, width, depth, bottom, top);
};

test('touching cabinets do not conflict and a 1 in overlap does, in both checks', () => {
  assert.deepEqual(both([cab('a', 0, 36, 24)], [cab('b', 24, 36, 24)]), { corner: 0, plan: 0 });
  assert.deepEqual(both([cab('a', 0, 36, 24)], [cab('b', 23, 36, 24)]), { corner: 1, plan: 1 });
});
test('a wall cabinet on one run does not meet a base cabinet on the other, in both checks', () => {
  assert.deepEqual(both([cab('a', 0, 36, 24)], [cab('b', 0, 30, 12, 54, 84)]), { corner: 0, plan: 0 });
  assert.deepEqual(both([cab('a', 0, 24, 24, 0, 90)], [cab('b', 0, 30, 12, 54, 84)]), { corner: 1, plan: 1 });
});
test('cornerConflicts and planConflicts find the same number of overlaps on 300 random inside corners', () => {
  for (let n = 0; n < 300; n++) {
    const a = [randomCab('a1'), randomCab('a2')],
      b = [randomCab('b1'), randomCab('b2')];
    const r = both(a, b);
    assert.equal(r.corner, r.plan, JSON.stringify({ a, b }));
  }
});
test('starting run B at cornerStartOffset never conflicts with run A', () => {
  for (let n = 0; n < 200; n++) {
    const a = [randomCab('a1'), randomCab('a2')],
      depthB = pick([12, 24]);
    const offset = cornerStartOffset(frameA(a), depthB);
    const b = [cab('b', offset, 12, depthB)];
    assert.equal(planConflicts([planA(a), planB(b)]).length, 0, JSON.stringify({ a, depthB, offset }));
    assert.equal(cornerConflicts(frameA(a), frameB(b)).length, 0);
  }
});
