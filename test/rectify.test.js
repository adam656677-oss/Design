import test from 'node:test';
import assert from 'node:assert/strict';
import { homography, applyH, convexQuad, rectify } from '../src/core/rectify.js';

const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} is not near ${b}`);

test('a homography takes the four corners where they go, and lines stay straight', () => {
  const src = [
      { x: 10, y: 20 },
      { x: 200, y: 40 },
      { x: 230, y: 180 },
      { x: 0, y: 150 },
    ],
    dst = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 60 },
      { x: 0, y: 60 },
    ];
  const H = homography(src, dst);
  src.forEach((p, i) => {
    const q = applyH(H, p);
    near(q.x, dst[i].x, 1e-6);
    near(q.y, dst[i].y, 1e-6);
  });
  // the midpoint of a photo edge lands on the matching rectangle edge (projective maps keep lines straight)
  const m = applyH(H, { x: 105, y: 30 });
  near(m.y, 0, 1e-6);
  assert.throws(
    () =>
      homography(
        [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
          { x: 2, y: 2 },
          { x: 3, y: 3 },
        ],
        dst,
      ),
    /one line/,
  );
});

test('the corners must go round the rectangle in order', () => {
  const sq = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ];
  assert.ok(convexQuad(sq));
  assert.ok(!convexQuad([sq[0], sq[2], sq[1], sq[3]]));
});

test('a photo of a square floor taken at an angle comes out square, at the scale asked', () => {
  // a 200 x 150 photo: white, with a dark trapezoid that is really a 10 x 10 ft square seen in perspective
  const w = 200,
    h = 150,
    data = new Uint8ClampedArray(w * h * 4).fill(255);
  const corners = [
    { x: 60, y: 30 },
    { x: 140, y: 30 },
    { x: 180, y: 130 },
    { x: 20, y: 130 },
  ];
  // fill the trapezoid dark
  for (let y = 30; y <= 130; y++) {
    const t = (y - 30) / 100,
      x0 = 60 - 40 * t,
      x1 = 140 + 40 * t;
    for (let x = Math.ceil(x0); x <= Math.floor(x1); x++) for (let ch = 0; ch < 3; ch++) data[(y * w + x) * 4 + ch] = 0;
  }
  const r = rectify({ data, width: w, height: h }, corners, { widthFt: 10, lengthFt: 10, pxPerFt: 10, margin: 0.2 });
  // 10 ft at 10 px a foot plus 2 ft of margin each side
  assert.equal(r.width, 140);
  assert.equal(r.height, 140);
  near(r.feetPerPixel, 0.1);
  const dark = (x, y) => r.data[(y * r.width + x) * 4] < 128;
  // inside the square: dark; just outside it on every side: light
  assert.ok(dark(70, 70) && dark(25, 25) && dark(114, 114) && dark(25, 114) && dark(114, 25));
  assert.ok(!dark(70, 16) && !dark(70, 124) && !dark(16, 70) && !dark(124, 70));
  assert.throws(() => rectify({ data, width: w, height: h }, corners, { widthFt: 0, lengthFt: 10 }), /width and length/);
});
