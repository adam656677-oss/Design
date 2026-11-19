import test from 'node:test';
import assert from 'node:assert/strict';
import { lShapedTop } from '../src/cabinets/lcounter.js';
const A = { length: 96, depth: 25 },
  B = { length: 84, depth: 25 };
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
test('L outline, area and edges', () => {
  const r = lShapedTop(A, B, { seam: 'none' });
  assert.equal(r.areaSqIn, 3875);
  assert.deepEqual(r.insideCorner, { x: 25, y: 25 });
  assert.equal(r.finishedEdgeIn, 180);
  assert.equal(r.pieces.length, 1);
  assert.deepEqual(
    r.backsplashRuns.map((x) => x.lengthIn),
    [96, 84],
  );
});
test('miter pieces add up and seam is the diagonal', () => {
  const r = lShapedTop(A, B);
  assert.equal(r.pieces.length, 2);
  assert.ok(
    near(
      r.pieces.reduce((s, p) => s + p.areaSqIn, 0),
      3875,
      1e-3,
    ),
  );
  assert.ok(near(r.seamLengthIn, Math.hypot(25, 25), 1e-3));
});
test('butt seam follows the primary run', () => {
  const a = lShapedTop(A, B, { seam: 'butt', buttPrimary: 'a' });
  assert.equal(a.seamLengthIn, 25);
  assert.equal(a.pieces[0].areaSqIn, 2400);
  assert.equal(a.pieces[1].areaSqIn, 1475);
  const b = lShapedTop(A, B, { seam: 'butt', buttPrimary: 'b' });
  assert.equal(b.pieces[0].areaSqIn, 25 * 84);
  assert.equal(b.pieces[0].areaSqIn + b.pieces[1].areaSqIn, 3875);
});
test('long pieces are flagged', () => {
  const r = lShapedTop({ length: 130, depth: 25 }, B, { seam: 'butt' });
  assert.equal(r.problems.length, 1);
  assert.match(r.problems[0], /piece 1/);
});
test('pricing in cents', () => {
  assert.equal(lShapedTop(A, B, { pricePerSqFtCents: 7500 }).priceCents, Math.round((3875 / 144) * 7500));
});
test('bad input rejected', () => {
  assert.throws(() => lShapedTop({ length: 20, depth: 25 }, B), /extend past/);
  assert.throws(() => lShapedTop(A, { length: 20, depth: 25 }), /extend past/);
  assert.throws(() => lShapedTop(A, B, { seam: 'x' }), /Unknown seam/);
  assert.throws(() => lShapedTop({ length: 0, depth: 25 }, B));
  assert.throws(() => lShapedTop(A, B, { seam: 'butt', buttPrimary: 'z' }));
});
