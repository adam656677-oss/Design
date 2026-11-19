import test from 'node:test';
import assert from 'node:assert/strict';
import { planRoof, normalizeRoof } from '../src/arch/roof.js';
const near = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) < tol, `${a} is not ${b}`);
const rect = (w, d) => [
  { x: 0, y: 0 },
  { x: w, y: 0 },
  { x: w, y: d },
  { x: 0, y: d },
];

test('a gable roof on 30 x 20 ft at 6:12 with a 12 in overhang: two planes, ridge over the middle, gable ends at the short sides', () => {
  const r = planRoof({ polygon: rect(30, 20), type: 'gable', pitch: 6, overhang: 12, plateHeight: 9 });
  assert.equal(r.ok, true, r.problems.join());
  assert.equal(r.faces.length, 2);
  assert.deepEqual(r.eaves, [0, 2]);
  assert.deepEqual(r.gableEdges, [1, 3]);
  const q = r.quantities;
  near(q.ridgeHeight, 14);
  near(q.riseOverPlate, 5);
  near(q.angle, 26.565, 0.01);
  near(q.roofArea, 2 * 32 * 11 * Math.sqrt(1.25), 0.01);
  near(q.squares, q.roofArea / 100);
  near(q.squaresWithWaste, q.squares * 1.1, 0.01);
  near(q.ridgeLength, 32);
  near(q.eaveLength, 64);
  near(q.rakeLength, 2 * 20 * Math.sqrt(1.25), 0.01);
  assert.equal(r.gables.length, 2);
  near(r.gables[0].rise, 5);
});
test('rafters: every two feet along each eave, as long as the slope from the eave tip to the ridge', () => {
  const r = planRoof({ polygon: rect(30, 20), type: 'gable', pitch: 6, overhang: 12, spacing: 24 });
  assert.equal(r.rafters.length, 32);
  near(r.quantities.longestRafter, 11 * Math.sqrt(1.25), 0.01);
  near(r.quantities.rafterFeet, 32 * 11 * Math.sqrt(1.25), 0.05);
});
test('a hip roof on the same footprint: four planes, a ridge as long as the difference of the sides, four hips, jack rafters of varying length', () => {
  const r = planRoof({ polygon: rect(30, 20), type: 'hip', pitch: 6, overhang: 12 });
  assert.equal(r.faces.length, 4);
  near(r.quantities.ridgeLength, 10);
  const hips = r.lines.filter((l) => l.kind === 'hip');
  assert.equal(hips.length, 4);
  near(hips[0].length, Math.hypot(11, 11, 5.5), 0.02);
  assert.ok(new Set(r.rafters.map((x) => x.length)).size > 3, 'jack rafters come in many lengths');
  assert.equal(r.gables.length, 0);
  near(r.quantities.ridgeHeight, 14);
});
test('a hip roof on a square comes to a point', () => {
  const r = planRoof({ polygon: rect(20, 20), type: 'hip', pitch: 6, overhang: 12 });
  assert.equal(r.faces.length, 4);
  assert.equal(r.lines.filter((l) => l.kind === 'ridge').length, 0);
  assert.equal(r.lines.filter((l) => l.kind === 'hip').length, 4);
  near(r.quantities.ridgeHeight, 9 + 5);
});
test('a shed roof rises across the footprint from the chosen low edge', () => {
  const r = planRoof({ polygon: rect(30, 20), type: 'shed', pitch: 3, overhang: 0, rakeOverhang: 0, shedLow: 0 });
  assert.equal(r.faces.length, 1);
  near(r.quantities.riseOverPlate, 20 * 0.25);
  near(r.quantities.ridgeHeight, 9 + 5);
});
test('a flat roof is one level face; no rafters, and a note about drainage', () => {
  const r = planRoof({ polygon: rect(30, 20), type: 'flat', overhang: 0 });
  assert.equal(r.faces.length, 1);
  assert.equal(r.rafters.length, 0);
  assert.ok(r.notes.some((n) => /fall/.test(n)));
  near(r.quantities.roofArea, 600);
});
test('footprints: clockwise input is accepted, an L is roofed, one with angled walls is refused with the way out', () => {
  const cw = planRoof({ polygon: [...rect(30, 20)].reverse(), type: 'gable', pitch: 6 });
  assert.equal(cw.faces.length, 2);
  const L = planRoof({
    polygon: [
      { x: 0, y: 0 },
      { x: 30, y: 0 },
      { x: 30, y: 10 },
      { x: 15, y: 10 },
      { x: 15, y: 20 },
      { x: 0, y: 20 },
    ],
    type: 'hip',
  });
  assert.equal(L.ok, true);
  assert.ok(L.faces.length >= 6);
  const angled = planRoof({
    polygon: [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 10 },
      { x: 12, y: 10 },
      { x: 8, y: 16 },
      { x: 0, y: 12 },
    ],
    type: 'hip',
  });
  assert.equal(angled.ok, false);
  assert.match(angled.problems[0], /angled walls/);
  assert.equal(planRoof({ polygon: [{ x: 0, y: 0 }] }).ok, false);
});
test('low pitch is a problem, a modest one a note, and a long rafter is flagged for checking', () => {
  assert.match(planRoof({ polygon: rect(30, 20), pitch: 1 }).problems.join(), /under 2:12/);
  assert.ok(planRoof({ polygon: rect(30, 20), pitch: 3 }).notes.some((n) => /double underlayment/.test(n)));
  assert.ok(planRoof({ polygon: rect(40, 36), pitch: 8 }).notes.some((n) => /longest rafter/.test(n)));
});
test('faces tile the outline: their areas add up to the outline with the overhang, for hip and gable', () => {
  for (const type of ['gable', 'hip']) {
    const r = planRoof({ polygon: rect(24, 16), type, pitch: 5, overhang: 18, rakeOverhang: 18 });
    const sum = r.faces.reduce(
      (a, f) =>
        a +
        Math.abs(
          f.poly2.reduce((s, p, i) => {
            const q = f.poly2[(i + 1) % f.poly2.length];
            return s + p.x * q.y - q.x * p.y;
          }, 0),
        ) /
          2,
      0,
    );
    near(sum, (24 + 3) * (16 + 3), 0.01);
  }
});
test('normalizing', () => {
  const n = normalizeRoof({ type: 'dome', pitch: 'x', overhang: -5 });
  assert.equal(n.type, 'gable');
  assert.equal(n.pitch, 6);
  assert.equal(n.overhang, 0);
});
test('a gable end wall is a triangle: the plate line corners and the apex at the ridge height', () => {
  const r = planRoof({ polygon: rect(30, 20), type: 'gable', pitch: 6, plateHeight: 9 }),
    g = r.gables[0].poly3;
  assert.equal(g.length, 3);
  assert.equal(Math.max(...g.map((p) => p.z)), 14);
  assert.equal(g.filter((p) => p.z === 9).length, 2);
});
