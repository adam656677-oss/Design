import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeHardscape, planHardscape, hardscapeTakeoff, equivalentWidth, stonesAlong, hardscapeGrade, longAxis } from '../src/landscape/hardscape.js';

const rect = (w, l) => [
  { x: 0, y: 0 },
  { x: w, y: 0 },
  { x: w, y: l },
  { x: 0, y: l },
];

test('equivalent width is exact for a rectangle', () => {
  assert.ok(Math.abs(equivalentWidth(4 * 30, 2 * (4 + 30)) - 4) < 1e-9);
  assert.ok(Math.abs(equivalentWidth(144, 48) - 12) < 1e-9);
});

test('a concrete patio: area, slab and base volumes, no edging', () => {
  const p = planHardscape({ type: 'patio', material: 'concrete', points: rect(12, 18), price: 10 });
  assert.equal(p.area, 216);
  assert.equal(p.perimeter, 60);
  const slab = p.rows.find((r) => r.unit === 'cu yd' && /Concrete/.test(r.item));
  // 216 sq ft x 4 in = 2.667 cu yd, plus 10 %
  assert.equal(slab.qty, 2.93);
  assert.equal(p.baseCy, 2.67);
  assert.equal(p.edgingFt, undefined);
  assert.equal(p.cost, 2160);
});

test('a paver patio counts pavers with waste, sand and edging', () => {
  const p = planHardscape({ type: 'patio', material: 'pavers', points: rect(10, 10) });
  // 100 sq ft = 14400 sq in / 32 sq in = 450, plus 10 % = 495
  assert.equal(p.units, 495);
  assert.ok(p.rows.some((r) => /Bedding sand/.test(r.item)));
  assert.equal(p.edgingFt, 40);
});

test('a driveway takes a deeper slab and base and is checked for width', () => {
  const d = normalizeHardscape({ type: 'driveway' });
  assert.equal(d.material, 'concrete');
  assert.equal(d.thickness, 5);
  assert.equal(d.base, 6);
  const p = planHardscape({ type: 'driveway', points: rect(8, 40) });
  assert.match(p.notes.join(' '), /about 8\.0 ft wide/);
  assert.equal(planHardscape({ type: 'driveway', points: rect(12, 40) }).notes.length, 0);
  assert.match(planHardscape({ type: 'driveway', material: 'pavers', thickness: 2.375, points: rect(12, 40) }).notes.join(' '), /80 mm/);
});

test('stepping stones are spaced along the path', () => {
  const at = stonesAlong(
    [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ],
    2,
  );
  assert.equal(at.length, 5);
  assert.deepEqual(at[0], { x: 1, y: 0 });
  assert.deepEqual(at[4], { x: 9, y: 0 });
  // round a corner
  const bent = stonesAlong(
    [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 4 },
    ],
    2,
  );
  assert.equal(bent.length, 4);
  assert.deepEqual(bent[2], { x: 4, y: 1 });
  const p = planHardscape({
    type: 'stones',
    points: [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ],
    price: 25,
  });
  assert.equal(p.stones.length, 5);
  assert.equal(p.cost, 125);
  assert.match(planHardscape({ type: 'stones', stone: 24, stride: 20 }).problems.join(' '), /overlap/);
});

test('a curb has a length and concrete volume; edging has a length', () => {
  const c = planHardscape({
    type: 'curb',
    points: [
      { x: 0, y: 0 },
      { x: 54, y: 0 },
    ],
  });
  assert.equal(c.length, 54);
  // 54 ft x 0.5 x 1 = 27 cu ft = 1 cu yd, plus 10 %
  assert.equal(c.rows.find((r) => r.item === 'Curb concrete').qty, 1.1);
  const e = planHardscape({
    type: 'edging',
    edge: 'steel',
    points: [
      { x: 0, y: 0 },
      { x: 3, y: 4 },
    ],
  });
  assert.equal(e.length, 5);
  assert.equal(e.rows[0].item, 'Steel edging');
});

test('the takeoff adds the same items together', () => {
  const t = hardscapeTakeoff([
    planHardscape({ type: 'walk', material: 'pavers', points: rect(4, 20), price: 12 }),
    planHardscape({ type: 'patio', material: 'pavers', points: rect(10, 10), price: 12 }),
  ]);
  const pav = t.rows.find((r) => r.unit === 'sq ft');
  assert.equal(pav.qty, 180);
  assert.equal(t.cost, 2160);
});

test('the long axis of a strip runs along it', () => {
  const a = longAxis(rect(30, 4));
  assert.ok(Math.abs(Math.abs(a.u.x) - 1) < 1e-9);
  const b = longAxis(rect(4, 30));
  assert.ok(Math.abs(Math.abs(b.u.y) - 1) < 1e-9);
});

test('a driveway reads its slope from the ground and notes a steep one', () => {
  const steep = hardscapeGrade(planHardscape({ type: 'driveway', points: rect(12, 40) }), (x, y) => 0.2 * y);
  assert.equal(steep.running, 20);
  assert.equal(steep.cross, 0);
  assert.match(steep.notes.join(' '), /20 % at its steepest/);
  const ok = hardscapeGrade(planHardscape({ type: 'driveway', points: rect(12, 40) }), (x, y) => 0.08 * y);
  assert.equal(ok.notes.length, 0);
  assert.equal(
    hardscapeGrade(planHardscape({ type: 'edging' }), () => 0),
    null,
  );
});

test('an accessible walk is checked against the ADA slopes', () => {
  const walk = (f) => hardscapeGrade(planHardscape({ type: 'walk', accessible: true, points: rect(30, 4) }), f);
  const gentle = walk((x) => 0.04 * x);
  assert.equal(gentle.running, 4);
  assert.equal(gentle.problems.length + gentle.notes.length, 0);
  const ramp = walk((x) => 0.06 * x);
  assert.match(ramp.notes.join(' '), /so it is a ramp/);
  assert.equal(ramp.problems.length, 0);
  assert.match(walk((x) => 0.1 * x).problems.join(' '), /not allowed even as a ramp/);
  assert.match(walk((x, y) => 0.05 * y).problems.join(' '), /across/);
  // a long ramp rises more than 30 in
  const long = hardscapeGrade(planHardscape({ type: 'walk', accessible: true, points: rect(60, 4) }), (x) => 0.07 * x);
  assert.match(long.problems.join(' '), /rises 50 in/);
  // a walk that is not accessible only gets a note past 1:12
  assert.match(hardscapeGrade(planHardscape({ type: 'walk', points: rect(30, 4) }), (x) => 0.1 * x).notes.join(' '), /usually needs steps/);
});
