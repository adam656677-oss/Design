
import test from 'node:test'; import assert from 'node:assert/strict';
import { buildFaceFrame } from '../src/cabinets/faceframe.js';
const get = (f, n) => f.parts.find((p) => p.name === n);
test('base 24 one door overlay', () => {
  const f = buildFaceFrame({ type: 'base', width: 24, doors: 1 });
  assert.equal(f.frameHeight, 30);
  assert.deepEqual([get(f, 'Stile').length, get(f, 'Stile').qty], [30, 2]);
  assert.equal(get(f, 'Top/bottom rail').length, 21);
  assert.deepEqual(f.openings[0], { kind: 'door', count: 1, width: 21, height: 27 });
  assert.deepEqual(f.doors[0], { width: 22, height: 28 });
});
test('inset door', () => {
  const f = buildFaceFrame({ type: 'base', width: 24, doors: 1, style: 'inset' });
  assert.deepEqual(f.doors[0], { width: 20.875, height: 26.875 });
});
test('two overlay doors share center stile', () => {
  const f = buildFaceFrame({ type: 'base', width: 36, doors: 2 });
  assert.equal(get(f, 'Center stile').qty, 1);
  assert.equal(f.openings[0].width, 15.75);
  assert.equal(f.doors[0].width, 16.9375);
  assert.equal(2 * f.doors[0].width + 0.125, 34);
});
test('drawer plus door', () => {
  const f = buildFaceFrame({ type: 'base', width: 18, doors: 1, drawerOpenings: [6] });
  assert.equal(get(f, 'Intermediate rail').qty, 1);
  assert.equal(f.openings.find((o) => o.kind === 'door').height, 19.5);
  assert.deepEqual(f.drawerFronts[0], { width: 16, height: 7 });
});
test('three drawers no door', () => {
  const f = buildFaceFrame({ type: 'base', width: 18, drawerOpenings: [5, 7, 9] });
  assert.equal(get(f, 'Intermediate rail').qty, 2);
  assert.equal(f.doors.length, 0);
});
test('wall cabinet has no toe kick deduction', () => {
  assert.equal(buildFaceFrame({ type: 'wall', width: 18, doors: 1 }).frameHeight, 30);
});
test('pocket screw count', () => {
  const f = buildFaceFrame({ type: 'base', width: 36, doors: 2, drawerOpenings: [6] });
  assert.equal(f.joints, 4 + 2 + 2);
  assert.equal(f.pocketScrews, 16);
});
test('rejects bad input', () => {
  assert.throws(() => buildFaceFrame({ type: 'base', width: 24, doors: 1, drawerOpenings: [30] }), /no room/);
  assert.throws(() => buildFaceFrame({ type: 'base', width: 24, drawerOpenings: [40] }), /taller/);
  assert.throws(() => buildFaceFrame({ type: 'base', width: 4, doors: 1 }), /narrow/);
  assert.throws(() => buildFaceFrame({ type: 'bogus', width: 24 }));
  assert.throws(() => buildFaceFrame({ type: 'base', width: 24, style: 'x' }));
  assert.throws(() => buildFaceFrame({ type: 'base', width: 24, doors: -1 }));
  assert.throws(() => buildFaceFrame({ type: 'base', width: 24, drawerOpenings: [1] }), /at least/);
  assert.throws(() => buildFaceFrame({ type: 'base', width: 8, doors: 2 }), /too narrow/);
});
