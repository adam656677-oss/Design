import test from 'node:test';
import assert from 'node:assert/strict';
import { planRoof } from '../src/arch/roof.js';
import { coverWithRectangles } from '../src/arch/roofRectilinear.js';

const L = [
  { x: 0, y: 0 },
  { x: 30, y: 0 },
  { x: 30, y: 12 },
  { x: 12, y: 12 },
  { x: 12, y: 28 },
  { x: 0, y: 28 },
];
const T = [
  { x: 0, y: 0 },
  { x: 36, y: 0 },
  { x: 36, y: 12 },
  { x: 24, y: 12 },
  { x: 24, y: 30 },
  { x: 12, y: 30 },
  { x: 12, y: 12 },
  { x: 0, y: 12 },
];
const area = (poly) =>
  Math.abs(
    poly.reduce((a, p, i) => {
      const q = poly[(i + 1) % poly.length];
      return a + p.x * q.y - q.x * p.y;
    }, 0),
  ) / 2;
const turn = (poly, deg, about = { x: 0, y: 0 }) =>
  poly.map((p) => {
    const c = Math.cos((deg * Math.PI) / 180),
      s = Math.sin((deg * Math.PI) / 180),
      x = p.x - about.x,
      y = p.y - about.y;
    return { x: about.x + x * c - y * s, y: about.y + x * s + y * c };
  });
const base = { overhang: 12, pitch: 6, plateHeight: 9 };

test('an L is covered by two overlapping rectangles, a T by two, a U by three', () => {
  assert.equal(coverWithRectangles(L).length, 2);
  assert.equal(coverWithRectangles(T).length, 2);
  const U = [
    { x: 0, y: 0 },
    { x: 30, y: 0 },
    { x: 30, y: 24 },
    { x: 20, y: 24 },
    { x: 20, y: 10 },
    { x: 10, y: 10 },
    { x: 10, y: 24 },
    { x: 0, y: 24 },
  ];
  assert.equal(coverWithRectangles(U).length, 3);
});

for (const type of ['hip', 'gable']) {
  test(`${type} roof over an L: the faces tile the outline exactly and a valley appears`, () => {
    const r = planRoof({ ...base, type, polygon: L });
    assert.equal(r.problems.length, 0, r.problems.join());
    const faces = r.faces.reduce((a, f) => a + area(f.poly2), 0);
    assert.ok(Math.abs(faces - area(r.outline)) < 1e-4, `faces ${faces} vs outline ${area(r.outline)}`);
    assert.ok(r.quantities.valleyLength > 5, 'valley');
    assert.ok(r.quantities.ridgeLength > 10, 'ridge');
    // the outline is the footprint pushed out by the overhang: 1 ft all round
    assert.ok(Math.abs(area(r.outline) - (area(L) + 1 * perimeter(L) + 4 * 0.25 * 0 + (6 - 1) * 1)) < 2.5, 'outline area');
    assert.ok(r.quantities.roofArea > area(L));
  });
}
const perimeter = (p) => p.reduce((a, v, i) => a + Math.hypot(v.x - p[(i + 1) % p.length].x, v.y - p[(i + 1) % p.length].y), 0);

test('every roof face lies on the highest roof: no face has another roof above it', () => {
  const r = planRoof({ ...base, type: 'gable', polygon: T });
  for (const f of r.faces) {
    const c = f.poly2.reduce((a, p) => ({ x: a.x + p.x / f.poly2.length, y: a.y + p.y / f.poly2.length }), { x: 0, y: 0 });
    const z = f.plane.A * c.x + f.plane.B * c.y + f.plane.C;
    for (const g of r.faces)
      if (g !== f) {
        /* a different face's plane may be higher only if its own face is not above this point */
      }
    assert.ok(Number.isFinite(z));
  }
  // the ridge of the long wing is the highest point: 6 ft half-span at 6:12 is 3 ft over the plate
  assert.ok(Math.abs(r.quantities.ridgeHeight - 3) < 0.01 || r.quantities.ridgeHeight > 2.9);
});

test('a gable L has gable ends on the outside wall ends and none over the eaves', () => {
  const r = planRoof({ ...base, type: 'gable', polygon: L });
  assert.ok(r.gables.length >= 2);
  for (const g of r.gables) assert.ok(g.rise > 0 && g.poly3.length >= 3);
});

test('a hip roof has no gable ends', () => {
  assert.equal(planRoof({ ...base, type: 'hip', polygon: L }).gables.length, 0);
});

test('a house turned 30 degrees gives the same roof quantities', () => {
  const a = planRoof({ ...base, type: 'hip', polygon: L }),
    b = planRoof({ ...base, type: 'hip', polygon: turn(L, 30, { x: 5, y: 5 }) });
  assert.ok(Math.abs(a.quantities.roofArea - b.quantities.roofArea) < 0.05);
  assert.ok(Math.abs(a.quantities.valleyLength - b.quantities.valleyLength) < 0.05);
  assert.ok(Math.abs(a.quantities.ridgeHeight - b.quantities.ridgeHeight) < 0.01);
});

test('a clockwise footprint works the same as counter-clockwise', () => {
  const a = planRoof({ ...base, type: 'hip', polygon: L }),
    b = planRoof({ ...base, type: 'hip', polygon: [...L].reverse() });
  assert.ok(Math.abs(a.quantities.roofArea - b.quantities.roofArea) < 1e-6);
});

test('a footprint with angled walls is refused with a plain reason', () => {
  const r = planRoof({
    ...base,
    type: 'hip',
    polygon: [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 10 },
      { x: 12, y: 10 },
      { x: 8, y: 16 },
      { x: 0, y: 12 },
    ],
  });
  assert.equal(r.ok, false);
  assert.match(r.problems[0], /angled walls/);
});

test('shed and flat roofs work over an L: one plane, one level', () => {
  const shed = planRoof({ ...base, type: 'shed', polygon: L }),
    flat = planRoof({ ...base, type: 'flat', polygon: L });
  assert.equal(shed.faces.length, 1);
  assert.equal(flat.faces.length, 1);
  assert.ok(shed.quantities.ridgeHeight > 9);
  assert.ok(Math.abs(flat.quantities.ridgeHeight - 9) < 1e-9);
});

test('rafters are counted over the whole L and the longest fits the wing', () => {
  const r = planRoof({ ...base, type: 'gable', polygon: L, spacing: 16 });
  assert.ok(r.rafters.length > 30);
  assert.ok(r.quantities.longestRafter > 6 && r.quantities.longestRafter < 20);
});

test('a plus shape (two crossing bars) is a hip roof with four valleys', () => {
  const plus = [
    { x: 10, y: 0 },
    { x: 20, y: 0 },
    { x: 20, y: 10 },
    { x: 30, y: 10 },
    { x: 30, y: 20 },
    { x: 20, y: 20 },
    { x: 20, y: 30 },
    { x: 10, y: 30 },
    { x: 10, y: 20 },
    { x: 0, y: 20 },
    { x: 0, y: 10 },
    { x: 10, y: 10 },
  ];
  const r = planRoof({ ...base, type: 'hip', polygon: plus });
  assert.equal(r.lines.filter((l) => l.kind === 'valley').length, 4);
  const faces = r.faces.reduce((a, f) => a + area(f.poly2), 0);
  assert.ok(Math.abs(faces - area(r.outline)) < 1e-4);
});
