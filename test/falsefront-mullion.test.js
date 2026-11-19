import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCabinet } from '../src/cabinets/custom.js';
import { buildFaceFrame } from '../src/cabinets/faceframe.js';

const get = (c, n) => c.parts.find((p) => p.name === n);
const all = (c, n) => c.parts.filter((p) => p.name === n);

test('a frameless sink base with a false front has no slides or extra pull', () => {
  const c = buildCabinet({ type: 'base', width: 36, doors: 2, falseFronts: [6] });
  const f = get(c, 'False front 1');
  assert.deepEqual([f.length, f.width], [35.875, 6]);
  assert.equal(c.hardware.slidePairs, 0);
  assert.equal(c.hardware.pulls, 2);
  assert.equal(get(c, 'Door').length, 23.8125);
});
test('false fronts and drawers both reduce the door height', () => {
  const c = buildCabinet({ type: 'base', width: 18, doors: 1, drawerFronts: [6], falseFronts: [5] });
  assert.equal(c.hardware.slidePairs, 1);
  assert.equal(get(c, 'Door').length, 18.75);
  assert.ok(get(c, 'False front 1') && get(c, 'Drawer front 1'));
});
test('a face-frame layout puts the false front above the drawers and adds a rail', () => {
  const f = buildFaceFrame({ type: 'base', width: 36, doors: 2, falseFronts: [6] });
  assert.equal(f.openings[0].kind, 'false-front');
  assert.equal(f.parts.find((p) => p.name === 'Intermediate rail').qty, 1);
  assert.deepEqual(f.falseFronts[0], { width: 34, height: 7 });
  assert.equal(f.pocketScrews, 16);
});
test('a face-frame cabinet lists the false front and still has no slides', () => {
  const c = buildCabinet({ type: 'base', width: 36, doors: 2, falseFronts: [6], construction: 'face-frame' });
  const f = get(c, 'False front 1');
  assert.deepEqual([f.length, f.width], [34, 7]);
  assert.equal(c.hardware.slidePairs, 0);
  assert.equal(c.hardware.pocketScrews, 16);
});
test('bad false fronts are rejected', () => {
  assert.throws(() => buildCabinet({ type: 'base', width: 24, doors: 1, falseFronts: [0] }), /False front height/);
  assert.throws(() => buildCabinet({ type: 'base', width: 24, falseFronts: [40] }), /taller/);
  assert.throws(() => buildFaceFrame({ type: 'base', width: 24, falseFronts: [1] }), /False-front opening must be at least/);
});
test('mullions add hardwood bars sized from the door minus its frame', () => {
  const c = buildCabinet({ type: 'wall', width: 30, doors: 2, mullions: { vertical: 1, horizontal: 2 } });
  const v = get(c, 'Mullion (vertical)'),
    h = get(c, 'Mullion (horizontal)');
  assert.deepEqual([v.qty, v.length, v.width, v.material], [2, 25.375, 0.75, 'hardwood']);
  assert.deepEqual([h.qty, h.length, h.width], [8, 4.875, 0.75]);
});
test('mullions need doors and a door large enough for them', () => {
  assert.throws(() => buildCabinet({ type: 'base', width: 24, mullions: { vertical: 1 } }), /Mullions need doors/);
  assert.throws(() => buildCabinet({ type: 'wall', width: 9, doors: 1, mullions: { vertical: 3 } }), /too small/);
  assert.throws(() => buildCabinet({ type: 'wall', width: 24, doors: 1, mullions: { vertical: -1 } }), /non-negative/);
});
test('without the new inputs the cut list has no false fronts or mullions', () => {
  const c = buildCabinet({ type: 'base', width: 24, doors: 1, drawerFronts: [6] });
  assert.equal(all(c, 'False front 1').length, 0);
  assert.equal(all(c, 'Mullion (vertical)').length, 0);
});
