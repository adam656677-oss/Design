import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createRun,
  placeCabinet,
  removeCabinet,
  moveCabinet,
  resizeCabinet,
  packLeft,
  analyzeGaps,
  bestFit,
  bomLines,
  quote,
  openingToInches,
} from '../src/cabinets/run.js';
const cat = JSON.parse(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
const base = (width, finish = 'white') => ({ width, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish, hardware: 'none' } });
const wallCab = (width, height = 30) => ({ width, height, depth: 12, options: { doorStyle: 'glass', finish: 'white' } });
const fill = () => {
  let r = createRun('r1', 'wall1', 100);
  r = placeCabinet(r, cat, 'B-STD', base(36));
  r = placeCabinet(r, cat, 'B-STD', base(36));
  return placeCabinet(r, cat, 'B-STD', base(24));
};

test('cabinets auto-place side by side', () => {
  const r = fill();
  assert.deepEqual(
    r.items.map((i) => [i.u, i.width]),
    [
      [0, 36],
      [36, 36],
      [72, 24],
    ],
  );
});
test('out-of-run, overlapping, and catalog-invalid placements are rejected', () => {
  const r = fill();
  assert.throws(() => placeCabinet(r, cat, 'B-STD', base(9)), /does not fit/);
  assert.throws(() => placeCabinet(r, cat, 'B-STD', base(12), { u: 30 }), /overlaps/);
  assert.throws(() => placeCabinet(createRun('x', 'w', 100), cat, 'B-STD', base(25)), /width 25/);
  assert.throws(() => placeCabinet(createRun('x', 'w', 100), cat, 'B-STD', base(12), { u: -1 }), /does not fit/);
});
test('placement does not mutate the original run', () => {
  const r = createRun('r', 'w', 100);
  const r2 = placeCabinet(r, cat, 'B-STD', base(24));
  assert.equal(r.items.length, 0);
  assert.equal(r2.items.length, 1);
});
test('wall cabinets sit above base cabinets in the same span', () => {
  let r = fill();
  r = placeCabinet(r, cat, 'W-GLS', wallCab(30), { u: 0 });
  const w = r.items.find((i) => i.sku === 'W-GLS');
  assert.equal(w.bottom, 54);
  assert.equal(w.top, 84);
});
test('tall cabinet blocks wall cabinet above it', () => {
  let r = createRun('r', 'w', 100);
  r = placeCabinet(r, cat, 'T-OLD', { width: 24, height: 90, depth: 24, options: { finish: 'white' } }, { u: 0 });
  assert.throws(() => placeCabinet(r, cat, 'W-GLS', wallCab(24), { u: 0 }), /overlaps/);
  assert.ok(placeCabinet(r, cat, 'W-GLS', wallCab(24), { u: 30 }));
});
test('opening collisions use vertical position', () => {
  const door = openingToInches({ id: 'd', offset: 40 / 12, width: 3, sill: 0, height: 6.67 });
  const win = openingToInches({ id: 'w', offset: 40 / 12, width: 3, sill: 3, height: 4 });
  const r = createRun('r', 'w', 100);
  assert.throws(() => placeCabinet(r, cat, 'B-STD', base(36), { u: 30, openings: [door] }), /collides/);
  assert.ok(placeCabinet(r, cat, 'B-STD', base(36), { u: 30, openings: [win] }));
  assert.throws(() => placeCabinet(r, cat, 'W-GLS', wallCab(30), { u: 30, openings: [win] }), /collides/);
  assert.ok(placeCabinet(r, cat, 'B-STD', base(12), { u: 0, openings: [door] }));
});
test('resize reprices, enforces catalog sizes and neighbours', () => {
  let r = fill();
  const id = r.items[2].id;
  const r2 = resizeCabinet(r, cat, id, 27);
  assert.equal(r2.items[2].priceCents, 30000 + 3 * 1200);
  assert.throws(() => resizeCabinet(r, cat, id, 25), /width 25/);
  let t = createRun('t', 'w', 100);
  t = placeCabinet(t, cat, 'B-STD', base(24));
  t = placeCabinet(t, cat, 'B-STD', base(24));
  assert.throws(() => resizeCabinet(t, cat, t.items[0].id, 27), /overlaps/);
  assert.equal(resizeCabinet(t, cat, t.items[1].id, 27).items[1].width, 27);
});
test('move, remove, and packLeft', () => {
  let r = fill();
  r = removeCabinet(r, r.items[1].id);
  assert.deepEqual(
    analyzeGaps(r)
      .filter((g) => g.layer === 'floor')
      .map((g) => [g.u, g.width, g.status]),
    [
      [36, 36, 'open'],
      [96, 4, 'open'],
    ],
  );
  r = packLeft(r);
  assert.deepEqual(
    r.items.map((i) => i.u),
    [0, 36],
  );
  assert.throws(() => moveCabinet(r, r.items[1].id, 20), /overlaps/);
  assert.equal(moveCabinet(r, r.items[1].id, 50).items[1].u, 50);
  assert.throws(() => removeCabinet(r, 'nope'), /No cabinet/);
});
test('gap analysis classifies filler, tooSmall, open', () => {
  let r = createRun('r', 'w', 100);
  r = placeCabinet(r, cat, 'B-STD', base(36), { u: 0.5 });
  r = placeCabinet(r, cat, 'B-STD', base(36), { u: 39.5 });
  const g = analyzeGaps(r)
    .filter((x) => x.layer === 'floor')
    .map((x) => [x.width, x.status]);
  assert.deepEqual(g, [
    [0.5, 'tooSmall'],
    [3, 'filler'],
    [24.5, 'open'],
  ]);
});
test('bestFit chooses fewest cabinets then smallest filler', () => {
  assert.deepEqual(bestFit(cat, 'B-STD', 36), { widths: [36], filler: 0, count: 1, spread: 0 });
  const f = bestFit(cat, 'B-STD', 40);
  assert.equal(f.count, 2);
  assert.equal(f.filler, 1);
  assert.equal(
    f.widths.reduce((a, b) => a + b, 0),
    39,
  );
  assert.equal(bestFit(cat, 'B-STD', 5), null);
  assert.throws(() => bestFit(cat, 'NOPE', 30));
});
test('BOM groups identical cabinets and quote uses integer cents', () => {
  let r = createRun('r', 'w', 200);
  for (let i = 0; i < 3; i++) r = placeCabinet(r, cat, 'B-STD', base(24));
  r = placeCabinet(r, cat, 'B-STD', base(24, 'oak'));
  r = placeCabinet(r, cat, 'W-GLS', wallCab(30), { u: 0 });
  const lines = bomLines([r]);
  assert.equal(lines.length, 3);
  const white = lines.find((l) => l.sku === 'B-STD' && l.options.finish === 'white');
  assert.equal(white.qty, 3);
  assert.equal(white.totalCents, 90000);
  const q = quote([r]);
  assert.equal(q.subtotalCents, 90000 + 34500 + 28000);
  const m = quote([r], { markupBp: 2500 });
  assert.equal(m.totalCents, Math.round(q.subtotalCents * 1.25));
  assert.equal(m.markupCents, m.totalCents - m.subtotalCents);
});
