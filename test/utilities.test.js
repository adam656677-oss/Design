// Site utilities: length, easement band, structures in an easement or over a line.
import test from 'node:test';
import assert from 'node:assert/strict';
import { planUtility, utilityChecks, normalizeUtility, UTILITY_KINDS } from '../src/site/utilities.js';

const box = (x0, y0, x1, y1) => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

test('a sewer line with a 10 ft easement: length, band, and the checks', () => {
  const u = planUtility({
    kind: 'sewer',
    name: 'Sewer lateral',
    size: 4,
    depth: 5,
    easement: 10,
    points: [
      { x: 0, y: 0 },
      { x: 30, y: 0 },
      { x: 30, y: 40 },
    ],
  });
  assert.equal(u.length, 70);
  assert.equal(u.easementBands.length, 2);
  assert.equal(UTILITY_KINDS[u.utility.kind].letter, 'SS');
  assert.match(utilityChecks([u], [{ name: 'Shed', poly: box(10, 3, 20, 12) }]).join(), /Shed stands in the Sewer lateral easement \(10 ft wide\)/);
  assert.deepEqual(utilityChecks([u], [{ name: 'Shed', poly: box(10, 6, 20, 12) }]), [], 'clear of the 5 ft half-width');
  const bare = planUtility({
    kind: 'gas',
    points: [
      { x: 0, y: 0 },
      { x: 30, y: 0 },
    ],
  });
  assert.match(utilityChecks([bare], [{ name: 'Deck', poly: box(10, -2, 20, 2) }]).join(), /Deck is built over the Gas line/);
  assert.equal(normalizeUtility({ kind: 'plasma' }).kind, 'water');
});
