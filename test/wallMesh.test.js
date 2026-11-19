import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWallMesh, meshVolume, wallToGlbNode } from '../src/export/wallMesh.js';
import { wallProfile, makeOpening } from '../src/core/openings.js';
import { buildGlb } from '../src/export/gltf.js';
const wall = { id: 'w1', start: { x: 0, y: 0 }, end: { x: 120, y: 0 }, thickness: 4.5, height: 96 };
const near = (a, b, e = 1e-3) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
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
test('plain wall is one closed box', () => {
  const m = buildWallMesh(wall);
  assert.equal(m.positions.length / 3, 24);
  near(meshVolume(m), 120 * 4.5 * 96, 1e-2);
  checkClosed(m);
});
test('window hole: volume matches wall profile', () => {
  const o = [makeOpening('window', 30, { width: 36, sill: 36, height: 48 })];
  const m = buildWallMesh(wall, o);
  near(meshVolume(m), wallProfile(wall, o).netArea * 4.5, 1e-2);
  checkClosed(m);
});
test('door notch: volume matches wall profile', () => {
  const o = [makeOpening('door', 12, { width: 36, height: 80 })];
  const m = buildWallMesh(wall, o);
  near(meshVolume(m), wallProfile(wall, o).netArea * 4.5, 1e-2);
  checkClosed(m);
});
test('door plus two windows', () => {
  const o = [
    makeOpening('door', 6, { width: 32, height: 80 }),
    makeOpening('window', 50, { width: 24, sill: 30, height: 40 }),
    makeOpening('window', 90, { width: 24, sill: 30, height: 40 }),
  ];
  const m = buildWallMesh(wall, o);
  near(meshVolume(m), wallProfile(wall, o).netArea * 4.5, 1e-2);
  checkClosed(m);
});
test('stacked openings at the same offset', () => {
  const o = [makeOpening('door', 40, { width: 30, height: 30 }), makeOpening('window', 40, { width: 30, sill: 50, height: 30 })];
  const m = buildWallMesh(wall, o);
  near(meshVolume(m), (120 * 96 - 900 - 900) * 4.5, 1e-2);
  checkClosed(m);
});
test('vertical and diagonal walls keep the same volume and sit on the footprint', () => {
  const v = { ...wall, start: { x: 10, y: 10 }, end: { x: 10, y: 130 } };
  const m = buildWallMesh(v);
  near(meshVolume(m), 120 * 4.5 * 96, 1e-2);
  const xs = m.positions.filter((_, i) => i % 3 === 0),
    ys = m.positions.filter((_, i) => i % 3 === 1);
  near(Math.min(...xs), 7.75);
  near(Math.max(...xs), 12.25);
  near(Math.min(...ys), 10);
  near(Math.max(...ys), 130);
  const d = { ...wall, start: { x: 0, y: 0 }, end: { x: 60, y: 80 } };
  near(meshVolume(buildWallMesh(d, [makeOpening('window', 20, { width: 20, sill: 30, height: 30 })])), (100 * 96 - 600) * 4.5, 1e-1);
});
test('base elevation lifts the wall', () => {
  const m = buildWallMesh({ ...wall, baseElevation: 108 });
  near(Math.min(...m.positions.filter((_, i) => i % 3 === 2)), 108);
  near(Math.max(...m.positions.filter((_, i) => i % 3 === 2)), 204);
});
test('end extensions cover corner gaps', () => {
  const m = buildWallMesh(wall, [], { extendStart: 2.25, extendEnd: 2.25 });
  near(meshVolume(m), 124.5 * 4.5 * 96, 1e-1);
  checkClosed(m);
});
test('normals point away from the wall volume', () => {
  const m = buildWallMesh(wall, [makeOpening('window', 30, { width: 36, sill: 36, height: 48 })]);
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
  assert.throws(() => buildWallMesh({ ...wall, end: wall.start }), /Zero-length/);
  assert.throws(() => buildWallMesh({ ...wall, thickness: 0 }), /positive/);
  assert.throws(() => buildWallMesh(wall, [], { extendStart: -1 }), /extensions/);
  assert.throws(() => buildWallMesh(wall, [makeOpening('window', 110, { width: 36 })]), /outside wall length/);
  assert.throws(() => buildWallMesh(wall, [makeOpening('door', 10), makeOpening('door', 11)]), /overlap/);
});
test('wall node exports to a valid glb in meters', () => {
  const node = wallToGlbNode({ ...wall }, [], { extras: { codeRefs: [] } });
  assert.equal(node.extras.kind, 'wall');
  assert.equal(node.extras.id, 'w1');
  const glb = buildGlb([node]);
  const jl = glb.readUInt32LE(12),
    json = JSON.parse(glb.subarray(20, 20 + jl).toString('utf8'));
  near(json.accessors[0].max[0], 3.048, 1e-5);
  near(json.accessors[0].max[1], 2.4384, 1e-5);
});
