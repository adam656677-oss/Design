import test from 'node:test';
import assert from 'node:assert/strict';
import { triangulate, buildSlabMesh } from '../src/export/slabMesh.js';
import { meshVolume } from '../src/export/wallMesh.js';
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
const rect = (x0, y0, x1, y1) => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];
const area = (p) =>
  Math.abs(
    p.reduce((s, a, i) => {
      const b = p[(i + 1) % p.length];
      return s + a.x * b.y - b.x * a.y;
    }, 0) / 2,
  );
const key = (m, i) =>
  m.positions
    .slice(3 * i, 3 * i + 3)
    .map((x) => Math.round(x * 1e4))
    .join(',');
function checkClosed(m) {
  const edges = new Map();
  for (let t = 0; t < m.indices.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = key(m, m.indices[t + k]),
        b = key(m, m.indices[t + ((k + 1) % 3)]);
      edges.set(`${a}>${b}`, (edges.get(`${a}>${b}`) ?? 0) + 1);
    }
  for (const [e, n] of edges) {
    const [a, b] = e.split('>');
    assert.equal(n, 1, `edge ${e} used ${n} times`);
    assert.equal(edges.get(`${b}>${a}`), 1, `edge ${e} has no opposite`);
  }
}
const slab = (outline, holes = [], t = 0.5) => ({ outline, holes, topElevation: 0, bottomElevation: -t });
test('square: two triangles, closed prism of the right volume', () => {
  const m = buildSlabMesh(slab(rect(0, 0, 10, 10)));
  near(meshVolume(m), 50);
  checkClosed(m);
  assert.equal(triangulate(rect(0, 0, 10, 10)).triangles.length, 2);
});
test('triangle areas add up for an L shape', () => {
  const L = [
    { x: 0, y: 0 },
    { x: 12, y: 0 },
    { x: 12, y: 5 },
    { x: 5, y: 5 },
    { x: 5, y: 10 },
    { x: 0, y: 10 },
  ];
  const { points, triangles } = triangulate(L);
  const sum = triangles.reduce((s, [a, b, c]) => s + area([points[a], points[b], points[c]]), 0);
  near(sum, 85, 1e-6);
  const m = buildSlabMesh(slab(L));
  near(meshVolume(m), 85 * 0.5);
  checkClosed(m);
});
test('concave U shape', () => {
  const U = [
    { x: 0, y: 0 },
    { x: 9, y: 0 },
    { x: 9, y: 9 },
    { x: 6, y: 9 },
    { x: 6, y: 3 },
    { x: 3, y: 3 },
    { x: 3, y: 9 },
    { x: 0, y: 9 },
  ];
  const m = buildSlabMesh(slab(U));
  near(meshVolume(m), (81 - 18) * 0.5);
  checkClosed(m);
});
test('a hole is cut out', () => {
  const m = buildSlabMesh(slab(rect(0, 0, 20, 20), [rect(8, 8, 12, 12)]));
  near(meshVolume(m), (400 - 16) * 0.5);
  checkClosed(m);
});
test('hole near a corner and two holes', () => {
  const m = buildSlabMesh(slab(rect(0, 0, 10, 10), [rect(1, 1, 3, 3), rect(6, 5, 9, 8)]));
  near(meshVolume(m), (100 - 4 - 9) * 0.5);
  checkClosed(m);
});
test('input winding does not matter', () => {
  const m = buildSlabMesh(slab(rect(0, 0, 20, 20).reverse(), [rect(8, 8, 12, 12)]));
  near(meshVolume(m), (400 - 16) * 0.5);
  checkClosed(m);
});
test('elevations are respected and normals point out', () => {
  const m = buildSlabMesh({ outline: rect(0, 0, 4, 4), holes: [], topElevation: 108.5, bottomElevation: 108 });
  const zs = m.positions.filter((_, i) => i % 3 === 2);
  near(Math.min(...zs), 108);
  near(Math.max(...zs), 108.5);
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => m.positions.slice(3 * m.indices[t + k], 3 * m.indices[t + k] + 3));
    const u = b.map((x, i) => x - a[i]),
      w = c.map((x, i) => x - a[i]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const e = m.normals.slice(3 * m.indices[t], 3 * m.indices[t] + 3);
    assert.ok(n[0] * e[0] + n[1] * e[1] + n[2] * e[2] > 0);
  }
});
test('bad input is rejected', () => {
  assert.throws(
    () =>
      triangulate([
        { x: 0, y: 0 },
        { x: 1, y: 0 },
      ]),
    /at least 3/,
  );
  assert.throws(() => buildSlabMesh({ outline: rect(0, 0, 4, 4), topElevation: 0, bottomElevation: 0 }), /above its bottom/);
});
