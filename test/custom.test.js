
import test from 'node:test'; import assert from 'node:assert/strict';
import { buildCabinet, cutList, bandingLength, estimateSheets, costCabinet } from '../src/cabinets/custom.js';
const get = (c, n) => c.parts.find((p) => p.name === n);
test('base 24 one door', () => {
  const c = buildCabinet({ type: 'base', width: 24, doors: 1 });
  assert.equal(get(c, 'Door').width, 23.875);
  assert.equal(get(c, 'Door').length, 34.5 - 4.5 - 0.125);
  assert.equal(get(c, 'Bottom').length, 22.5);
  assert.ok(get(c, 'Front stretcher') && get(c, 'Toe kick'));
});
test('resize regenerates', () => {
  const c = buildCabinet({ type: 'base', width: 30, doors: 2 });
  assert.equal(get(c, 'Door').width, 14.9375);
  assert.equal(get(c, 'Door').qty, 2);
  assert.equal(get(c, 'Bottom').length, 28.5);
});
test('wall has top, no toe', () => {
  const c = buildCabinet({ type: 'wall', width: 18, shelves: 2, doors: 1 });
  assert.ok(get(c, 'Top')); assert.ok(!get(c, 'Toe kick'));
  assert.equal(c.hardware.shelfPins, 8);
  assert.equal(c.hardware.hinges, 2);
});
test('tall door gets 4 hinges', () => {
  const c = buildCabinet({ type: 'tall', width: 24, doors: 1 });
  assert.equal(c.hardware.hinges, 4);
});
test('back has no grain', () => {
  const c = buildCabinet({ type: 'base', width: 24 });
  assert.equal(get(c, 'Back').grain, 'none');
  assert.equal(cutList(c).length, c.parts.length);
});
test('drawers', () => {
  const c = buildCabinet({ type: 'base', width: 18, drawerFronts: [6, 6, 8] });
  assert.equal(c.hardware.slidePairs, 3);
  assert.equal(c.hardware.slideLength, 21);
  assert.equal(c.hardware.pulls, 3);
});
test('shallow depth rejected for drawers', () => {
  assert.throws(() => buildCabinet({ type: 'wall', width: 18, depth: 8, drawerFronts: [6] }), /shallow/);
});
test('drawer fronts too tall', () => {
  assert.throws(() => buildCabinet({ type: 'base', width: 18, drawerFronts: [20, 20] }), /taller/);
});
test('drawers plus door', () => {
  const c = buildCabinet({ type: 'base', width: 18, drawerFronts: [6], doors: 1 });
  assert.equal(get(c, 'Door').length, 30 - 6 - 0.125 * 1.5);
});
test('invalid inputs', () => {
  assert.throws(() => buildCabinet({ type: 'base', width: 0 }));
  assert.throws(() => buildCabinet({ type: 'base', width: 24, shelves: -1 }));
  assert.throws(() => buildCabinet({ type: 'base', width: 6 }), /minimum/);
  assert.throws(() => buildCabinet({ type: 'bogus', width: 24 }));
  assert.throws(() => buildCabinet({ type: 'base', width: 24, construction: 'face-frame' }), /not implemented/);
});
test('warnings', () => {
  const c = buildCabinet({ type: 'base', width: 48, doors: 1, shelves: 1 });
  assert.equal(c.warnings.length, 2);
});
test('banding positive', () => {
  assert.ok(bandingLength(buildCabinet({ type: 'base', width: 24, doors: 1, shelves: 1 })) > 0);
});
test('sheets and cost', () => {
  const c = buildCabinet({ type: 'base', width: 24, doors: 1, shelves: 1 });
  const s = estimateSheets(c);
  assert.ok(s.plywood >= 1 && s.back === 1);
  const prices = { sheets: { plywood: 8000, back: 3000 }, hardware: { hinges: 300, shelfPins: 20, pulls: 500 } };
  const k = costCabinet(c, prices);
  assert.equal(k.cents, s.plywood * 8000 + 3000 + 2 * 300 + 4 * 20 + 500);
  assert.throws(() => costCabinet(c, { sheets: {}, hardware: {} }), /Missing/);
});
