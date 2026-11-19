import test from 'node:test';
import assert from 'node:assert/strict';
import { buildManufacturing } from '../src/cabinets/manufacturing.js';
const find = (parts, name) => parts.find((p) => p.name === name);

test('manufacturing applies bottom and back allowances without changing design parts', () => {
  const r = buildManufacturing({ type: 'base', width: 24, doors: 1 });
  assert.equal(find(r.cabinet.parts, 'Bottom').length, 22.5);
  assert.equal(find(r.cutList, 'Bottom').length, 23);
  assert.equal(find(r.cutList, 'Back').length, 23.125);
  assert.notEqual(r.cabinet.parts, r.machiningCabinet.parts);
  assert.equal(r.cost, null);
});
test('wall and tall tops include dado allowances', () => {
  for (const type of ['wall', 'tall']) {
    const r = buildManufacturing({ type, width: 24 });
    assert.equal(find(r.cutList, 'Top').length, 23);
    assert.equal(find(r.cabinet.parts, 'Top').length, 22.5);
  }
});
test('shop override is applied once and caller input is unchanged', () => {
  const input = { type: 'base', width: 24, doors: 1 };
  const snapshot = JSON.stringify(input);
  const options = { joinery: { dadoDepth: 0.125 } };
  const a = buildManufacturing(input, options);
  const b = buildManufacturing(input, options);
  assert.equal(find(a.cutList, 'Bottom').length, 22.75);
  assert.deepEqual(a.cutList, b.cutList);
  assert.equal(JSON.stringify(input), snapshot);
});
test('face-frame fronts stay at design size while carcass allowances change', () => {
  const r = buildManufacturing({ type: 'base', construction: 'face-frame', width: 24, doors: 1 });
  assert.deepEqual(find(r.cutList, 'Door'), {
    name: 'Door',
    qty: find(r.cabinet.parts, 'Door').qty,
    length: find(r.cabinet.parts, 'Door').length,
    width: find(r.cabinet.parts, 'Door').width,
    thickness: find(r.cabinet.parts, 'Door').thickness,
    material: find(r.cabinet.parts, 'Door').material,
    grain: find(r.cabinet.parts, 'Door').grain,
  });
  assert.equal(find(r.cutList, 'Bottom').length, 23);
});
test('invalid joinery overrides are rejected', () => {
  assert.throws(() => buildManufacturing({ type: 'base', width: 24 }, { joinery: { dadoDepth: 1 } }), /Dado depth/);
});
