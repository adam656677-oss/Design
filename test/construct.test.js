import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCabinet, cutList, sheetEstimate, costCabinet, frac } from '../src/cabinets/construct.js';
const base = { type: 'base', width: 24, height: 34.5, depth: 24, doors: 1 };
const part = (c, n) => c.parts.find((p) => p.name === n);
test('frac formats', () => { assert.equal(frac(23.875), '23 7/8"'); assert.equal(frac(0.75), '3/4"'); assert.equal(frac(5), '5"'); });
test('base has sides, stretchers, toe kick', () => {
  const c = buildCabinet(base);
  assert.equal(part(c, 'Side').qty, 2); assert.equal(part(c, 'Side').length, 30);
  assert.ok(part(c, 'Stretcher front') && part(c, 'Toe kick'));
});
test('wall cabinet has top and no toe kick', () => {
  const c = buildCabinet({ type: 'wall', width: 24, height: 30, depth: 12, doors: 1 });
  assert.ok(part(c, 'Top')); assert.equal(part(c, 'Toe kick'), undefined); assert.equal(part(c, 'Side').length, 30);
});
test('back is no grain', () => assert.equal(part(buildCabinet(base), 'Back').grain, 'none'));
test('resize 24 -> 30 with two doors', () => {
  const c = buildCabinet({ ...base, width: 30, doors: 2 });
  assert.equal(part(c, 'Door').qty, 2); assert.equal(part(c, 'Door').width, 14.875);
  assert.equal(part(c, 'Bottom').length, 28.5);
});
test('single 24 door width', () => assert.equal(part(buildCabinet(base), 'Door').width, 23.875));
test('shelves add pins', () => { const c = buildCabinet({ ...base, shelves: 2 }); assert.equal(c.hardware.shelfPins, 8); assert.equal(part(c, 'Shelf').qty, 2); });
test('hinge counts by door height', () => {
  assert.equal(buildCabinet(base).hardware.hinges, 2);
  assert.equal(buildCabinet({ type: 'wall', width: 24, height: 42, depth: 12, doors: 1 }).hardware.hinges, 3);
  assert.equal(buildCabinet({ type: 'tall', width: 24, height: 84, depth: 24, doors: 1 }).hardware.hinges, 4);
});
test('drawers get slides sized to depth', () => {
  const c = buildCabinet({ type: 'base', width: 24, height: 34.5, depth: 24, drawerFronts: [6, 8] });
  assert.equal(c.hardware.slidePairs, 2); assert.equal(c.hardware.pulls, 2);
  assert.equal(part(c, 'Drawer box side').length, 21);
});
test('door plus drawer reduces door height', () => {
  const c = buildCabinet({ ...base, drawerFronts: [6] });
  assert.equal(part(c, 'Door').length, 30 - 6 - 0.125);
});
test('rejects bad input', () => {
  assert.throws(() => buildCabinet({ ...base, width: 0 }));
  assert.throws(() => buildCabinet({ ...base, shelves: -1 }));
  assert.throws(() => buildCabinet({ ...base, width: 6 }), /narrow/);
  assert.throws(() => buildCabinet({ ...base, depth: 10, drawerFronts: [6] }), /shallow/);
  assert.throws(() => buildCabinet({ ...base, drawerFronts: [20, 20] }), /taller/);
  assert.throws(() => buildCabinet({ ...base, type: 'floor' }));
});
test('face-frame not implemented', () => assert.throws(() => buildCabinet({ ...base, construction: 'faceFrame' }), /not implemented/));
test('warnings for wide door and long shelf', () => {
  const c = buildCabinet({ ...base, width: 40, shelves: 1 });
  assert.equal(c.warnings.length, 2);
});
test('cut list labels', () => assert.ok(cutList(buildCabinet(base)).every((p) => p.label.includes('grain'))));
test('sheet estimate and cost in cents', () => {
  const c = buildCabinet(base);
  const e = sheetEstimate(c); assert.ok(e.carcass >= 1);
  const prices = { sheet: { carcass: 5000, back: 3000, door: 6000 }, hardware: { hinges: 300, shelfPins: 10, slidePairs: 1500, pulls: 400 } };
  const r = costCabinet(c, prices);
  assert.equal(r.cents, e.carcass * 5000 + e.back * 3000 + e.door * 6000 + 2 * 300 + 400);
  assert.ok(Number.isInteger(r.cents));
  assert.throws(() => costCabinet(c, { sheet: {}, hardware: {} }), /Missing/);
});
