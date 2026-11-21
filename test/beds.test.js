import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeBed, planBed, massPositions, pointInPolygon } from '../src/landscape/beds.js';

const rect = (w, l) => [
  { x: 0, y: 0 },
  { x: w, y: 0 },
  { x: w, y: l },
  { x: 0, y: l },
];

test('a mulched bed: area and mulch volume', () => {
  const b = planBed({ points: rect(10, 6), price: 40 });
  assert.equal(b.bed.cover, 'shreddedMulch');
  assert.equal(b.area, 60);
  // 60 sq ft x 3 in = 15 cu ft = 0.56 cu yd
  assert.equal(b.coverCy, 0.56);
  assert.equal(b.cost, 22.22);
  assert.match(planBed({ points: rect(10, 6), depth: 6 }).notes.join(' '), /starve roots/);
});

test('a sod lawn counts rolls and pallets; a seeded lawn counts pounds', () => {
  const sod = planBed({ kind: 'lawn', points: rect(30, 50), price: 0.6 });
  assert.equal(normalizeBed({ kind: 'lawn' }).cover, 'none');
  assert.deepEqual(
    sod.rows.map((r) => r.qty),
    [150, 4],
  );
  assert.equal(sod.cost, 900);
  const seed = planBed({ kind: 'lawn', lawn: 'seed', seed: 'tallFescue', points: rect(30, 50) });
  assert.equal(seed.rows[0].qty, 12);
});

test('mass planting fills the bed on a staggered grid, half a spacing in from the edge', () => {
  const at = massPositions(rect(10, 6), 1);
  assert.equal(at.length, 57);
  assert.ok(at.every((q) => q.x >= 0.5 - 1e-9 && q.x <= 9.5 + 1e-9 && q.y >= 0.5 - 1e-9 && q.y <= 5.5 + 1e-9));
  const b = planBed({ points: rect(10, 6), species: 'creeping-phlox', spacing: 12, plantPrice: 4 });
  assert.equal(b.mass.length, 57);
  assert.equal(b.rows.at(-1).qty, 57);
  assert.equal(b.cost, Math.round((0.5556 * 0 + 57 * 4) * 100) / 100);
  assert.match(planBed({ points: rect(10, 6), species: 'creeping-phlox', spacing: 6 }).notes.join(' '), /crowd/);
});

test('an L-shaped bed keeps plants inside', () => {
  const L = [
    { x: 0, y: 0 },
    { x: 8, y: 0 },
    { x: 8, y: 3 },
    { x: 3, y: 3 },
    { x: 3, y: 8 },
    { x: 0, y: 8 },
  ];
  const at = massPositions(L, 1.5);
  assert.ok(at.length > 5);
  assert.ok(at.every((q) => pointInPolygon(q, L)));
  assert.ok(!at.some((q) => q.x > 3 && q.y > 3));
});
