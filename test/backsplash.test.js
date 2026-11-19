import test from 'node:test';
import assert from 'node:assert/strict';
import { backsplashZones, tileCount } from '../src/cabinets/backsplash.js';
const seg = [{ index: 0, u0: 0, u1: 120 }];
const run = (extra = {}) => ({ id: 'r', lengthIn: 120, items: [], openings: [], ...extra });
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;
test('short splash area', () => {
  const r = backsplashZones(run(), seg);
  assert.ok(near(r.totalAreaSqFt, (120 * 4) / 144));
});
test('window above short splash makes no hole', () => {
  const r = backsplashZones(run({ openings: [{ id: 'w', u: 48, width: 36, bottom: 42, top: 78 }] }), seg);
  assert.equal(r.zones[0].holes.length, 0);
});
test('full splash stops at wall cabinets and subtracts a window', () => {
  const r = backsplashZones(
    run({
      items: [{ id: 'w1', u: 0, width: 30, bottom: 48, top: 78 }],
      openings: [{ id: 'win', u: 60, width: 36, bottom: 42, top: 78, kind: 'window' }],
    }),
    seg,
    { style: 'full' },
  );
  const z = r.zones[0];
  assert.deepEqual(
    z.intervals.map((i) => [i.u0, i.u1, i.top]),
    [
      [0, 30, 48],
      [30, 120, 54],
    ],
  );
  assert.equal(z.holes.length, 1);
  const expected = (30 * 12 + 90 * 18 - 36 * 12) / 144;
  assert.ok(near(z.areaSqFt, expected));
});
test('outlet cutouts reduce area and cost is in cents', () => {
  const a = backsplashZones(run(), seg, { pricePerSqFtCents: 3000 });
  const b = backsplashZones(run(), seg, { pricePerSqFtCents: 3000, cutouts: [{ id: 'o', kind: 'outlet', u: 10, width: 4, bottom: 37, top: 39 }] });
  assert.ok(near(a.totalAreaSqFt - b.totalAreaSqFt, 8 / 144));
  assert.ok(Number.isInteger(b.totalCents));
});
test('window starting below the counter is reported', () => {
  const r = backsplashZones(run({ openings: [{ id: 'w', u: 10, width: 20, bottom: 30, top: 50 }] }), seg);
  assert.equal(r.problems.length, 1);
});
test('wall cabinet too low leaves no room', () => {
  const r = backsplashZones(run({ items: [{ id: 'x', u: 0, width: 120, bottom: 36, top: 60 }] }), seg, { style: 'full' });
  assert.ok(r.problems.length >= 1);
  assert.equal(r.totalAreaSqFt, 0);
});
test('overlapping holes are reported', () => {
  const r = backsplashZones(run(), seg, {
    cutouts: [
      { id: 'a', u: 10, width: 4, bottom: 37, top: 39 },
      { id: 'b', u: 12, width: 4, bottom: 37, top: 39 },
    ],
  });
  assert.ok(r.problems.some((p) => /overlap/.test(p)));
});
test('tile count with waste', () => {
  assert.equal(tileCount(15, 3, 6), 132);
  assert.throws(() => tileCount(5, 0, 6));
  assert.throws(() => backsplashZones(run(), seg, { style: 'x' }));
});
