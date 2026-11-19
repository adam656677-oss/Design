import test from 'node:test';
import assert from 'node:assert/strict';
import { doorLeaves } from '../src/cabinets/swing.js';
import { cabinetParts } from '../src/export/cabinetMesh.js';
import { DOOR_GAP, EDGE_REVEAL } from '../src/cabinets/dimensions.js';

const item = (width) => ({ id: 'c', type: 'base', u: 0, width, depth: 24, bottom: 0, top: 34.5 });
const meshDoor = (width) => {
  const b = cabinetParts(item(width)).parts.find((p) => p.name === 'Door 1').box;
  return b.u1 - b.u0;
};

test('shared reveal and gap are 1/16 in', () => {
  assert.equal(DOOR_GAP, 0.0625);
  assert.equal(EDGE_REVEAL, 0.0625);
});
test('door leaf radius equals the 3D door width for one and two doors', () => {
  for (const w of [18, 24, 30, 36]) {
    const leaves = doorLeaves(item(w)).leaves;
    assert.ok(Math.abs(leaves[0].r - meshDoor(w)) < 1e-9, `width ${w}`);
  }
  assert.equal(doorLeaves(item(30)).leaves[0].r, 14.90625);
});
test('the gap can be overridden per cabinet', () => {
  assert.equal(doorLeaves(item(30), { count: 2, gap: 0.125 }).leaves[0].r, 14.875);
});
