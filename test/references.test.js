import test from 'node:test'; import assert from 'node:assert/strict';
import { normalizeReference, imageToPlan, planToImage, referenceCorners, placeReference, calibrateReference, REFERENCE_LIMITS } from '../src/core/references.js';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const ref = (o = {}) => placeReference({ id: 'ref-1', name: 'Kitchen', dataUrl: PNG, widthPx: 1000, heightPx: 500, ...o });
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);

test('a new photo is centred on the point, 16 feet wide unless told otherwise, and not calibrated', () => {
  const r = ref();
  assert.deepEqual([r.cx, r.cy, r.calibration, r.visible, r.locked, r.opacity], [0, 0, null, true, false, 0.5]);
  near(r.feetPerPixel * r.widthPx, 16);
  const c = referenceCorners(r);
  near(c[0].x, -8); near(c[0].y, 4); near(c[2].x, 8); near(c[2].y, -4);        // top left is up and to the left: plan y points up, image y points down
});

test('image and plan coordinates convert both ways, with a rotation', () => {
  const r = { ...ref(), rotation: 30, cx: 5, cy: 3 };
  for (const p of [{ x: 0, y: 0 }, { x: 1000, y: 500 }, { x: 321, y: 77 }]) { const q = planToImage(r, imageToPlan(r, p)); near(q.x, p.x, 1e-7); near(q.y, p.y, 1e-7); }
  const c = imageToPlan({ ...ref(), rotation: 90 }, { x: 1000, y: 250 });          // the right-hand middle turned a quarter turn counter-clockwise points up
  near(c.x, 0, 1e-9); near(c.y, 8);
});

test('calibrating scales the photo about the first point so that point stays put', () => {
  const r = ref();                                                                 // 16 ft across
  const a = { x: -8, y: 0 }, b = { x: 8, y: 0 };                                   // the full width, which the user says is 20 ft
  const c = calibrateReference(r, a, b, 20);
  near(c.feetPerPixel * 1000, 20);
  near(imageToPlan(c, planToImage(r, a)).x, a.x); near(imageToPlan(c, planToImage(r, a)).y, a.y);    // the point under the first click did not move
  const q = referenceCorners(c); near(q[0].x, -8); near(q[2].x, 12);               // grew to the right of the first point
  assert.deepEqual([c.calibration.distanceFt, Math.round(c.calibration.a.x), Math.round(c.calibration.b.x)], [20, 0, 1000]);
  assert.equal(r.calibration, null);                                               // the original is unchanged
});

test('calibrating a rotated photo still makes the two points the right distance apart', () => {
  const r = { ...ref(), rotation: 20, cx: 3, cy: -2 };
  const a = imageToPlan(r, { x: 100, y: 100 }), b = imageToPlan(r, { x: 700, y: 400 });
  const c = calibrateReference(r, a, b, 11.5);
  const pa = imageToPlan(c, c.calibration.a), pb = imageToPlan(c, c.calibration.b);
  near(Math.hypot(pb.x - pa.x, pb.y - pa.y), 11.5, 1e-7);
});

test('nonsense calibrations are refused', () => {
  const r = ref();
  assert.throws(() => calibrateReference(r, { x: 1, y: 1 }, { x: 1, y: 1 }, 5), /Invalid calibration/);
  assert.throws(() => calibrateReference(r, { x: 0, y: 0 }, { x: 1, y: 0 }, -3), /Invalid calibration/);
  assert.throws(() => calibrateReference(r, { x: 0, y: 0 }, { x: 0.001, y: 0 }, 50), /factor/);
});

test('a photo is checked: type, size, scale, opacity, calibration', () => {
  const ok = ref();
  assert.throws(() => normalizeReference({ ...ok, dataUrl: 'http://x/y.png' }), /PNG, JPEG or WebP/);
  assert.throws(() => normalizeReference({ ...ok, dataUrl: 'data:image/svg+xml;base64,AAAA' }), /PNG, JPEG or WebP/);
  assert.throws(() => normalizeReference({ ...ok, dataUrl: PNG + 'A'.repeat(REFERENCE_LIMITS.maxDataUrlChars) }), /too large/);
  assert.throws(() => normalizeReference({ ...ok, widthPx: 0 }), /pixels/);
  assert.throws(() => normalizeReference({ ...ok, feetPerPixel: 0 }), /scale/);
  assert.throws(() => normalizeReference({ ...ok, opacity: 0 }), /Opacity/);
  assert.throws(() => normalizeReference({ ...ok, calibration: { distanceFt: 0 } }), /calibration/);
  assert.throws(() => normalizeReference({ ...ok, id: '' }), /id/);
});
