import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRun, placeCabinet } from '../src/cabinets/run.js';
import { buildCountertops } from '../src/cabinets/countertops.js';
const cat = JSON.parse(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
const base = (w) => ({ width: w, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' } });
const run = (len, spots) => spots.reduce((r, [u, w]) => placeCabinet(r, cat, 'B-STD', base(w), { u }), createRun('r', 'w', len));
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test('free end overhangs, wall end runs flush; depth includes front overhang', () => {
  const t = buildCountertops(
    run(120, [
      [0, 36],
      [36, 36],
      [72, 24],
    ]),
  );
  assert.equal(t.segments.length, 1);
  const s = t.segments[0];
  close(s.u0, 0);
  close(s.u1, 97.5);
  close(s.depthIn, 25);
  close(s.areaSqFt, (97.5 * 25) / 144);
  close(s.backsplashLengthIn, 97.5);
});
test('filler-sized gap to the wall is covered by the top', () => {
  const s = buildCountertops(
    run(99, [
      [0, 36],
      [36, 36],
      [72, 24],
    ]),
  ).segments[0];
  close(s.u1, 99);
});
test('large gap between cabinets splits into two tops', () => {
  const t = buildCountertops(
    run(150, [
      [0, 36],
      [66, 36],
    ]),
  );
  assert.equal(t.segments.length, 2);
  close(t.segments[0].u1, 37.5);
  close(t.segments[1].u0, 64.5);
  close(t.segments[1].u1, 103.5);
});
test('tall cabinets and wall cabinets do not carry a countertop', () => {
  let r = createRun('r', 'w', 100);
  r = placeCabinet(r, cat, 'T-OLD', { width: 24, height: 84, depth: 24, options: { finish: 'white' } }, { u: 0 });
  r = placeCabinet(r, cat, 'B-STD', base(36), { u: 24 });
  r = placeCabinet(r, cat, 'W-GLS', { width: 30, height: 30, depth: 12, options: { doorStyle: 'glass', finish: 'white' } }, { u: 24 });
  const t = buildCountertops(r);
  assert.equal(t.segments.length, 1);
  close(t.segments[0].u0, 22.5);
});
test('long top is split at cabinet boundaries; cutout blocks a seam', () => {
  const r = run(200, [
    [0, 36],
    [36, 36],
    [72, 36],
    [108, 36],
  ]);
  const plain = buildCountertops(r);
  assert.deepEqual(
    plain.segments[0].pieces.map((p) => [p.u0, p.u1]),
    [
      [0, 108],
      [108, 145.5],
    ],
  );
  const sink = buildCountertops(r, { cutouts: [{ kind: 'sink', u: 100, width: 16 }] });
  assert.deepEqual(
    sink.segments[0].pieces.map((p) => [p.u0, p.u1]),
    [
      [0, 72],
      [72, 145.5],
    ],
  );
  assert.deepEqual(sink.problems, []);
});
test('cutout too close to an end or over open space is reported', () => {
  const r = run(200, [
    [0, 36],
    [36, 36],
  ]);
  assert.ok(buildCountertops(r, { cutouts: [{ kind: 'sink', u: 1, width: 30 }] }).problems.some((p) => p.includes('within 3')));
  assert.ok(buildCountertops(r, { cutouts: [{ kind: 'cooktop', u: 60, width: 14 }] }).problems.some((p) => p.includes('not over a cabinet')));
  assert.deepEqual(buildCountertops(r, { cutouts: [{ kind: 'sink', u: 20, width: 30 }] }).problems, []);
});
test('unsplittable top is reported', () => {
  assert.ok(buildCountertops(run(100, [[0, 36]]), { maxPieceLen: 30 }).problems.some((p) => p.includes('no valid seam')));
});
test('price uses square feet and integer cents', () => {
  const t = buildCountertops(
    run(120, [
      [0, 36],
      [36, 36],
      [72, 24],
    ]),
    { pricePerSqFtCents: 6500 },
  );
  assert.equal(t.totalCents, Math.round(((97.5 * 25) / 144) * 6500));
  assert.ok(Number.isInteger(t.totalCents));
});
