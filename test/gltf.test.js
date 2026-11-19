import test from 'node:test';
import assert from 'node:assert/strict';
import { boxMesh, buildGlb } from '../src/export/gltf.js';
const parse = (b) => {
  assert.equal(b.readUInt32LE(0), 0x46546c67);
  assert.equal(b.readUInt32LE(4), 2);
  assert.equal(b.readUInt32LE(8), b.length);
  const jl = b.readUInt32LE(12);
  assert.equal(b.readUInt32LE(16), 0x4e4f534a);
  const json = JSON.parse(b.subarray(20, 20 + jl).toString('utf8'));
  const bo = 20 + jl;
  assert.equal(b.readUInt32LE(bo + 4), 0x004e4942);
  return { json, bin: b.subarray(bo + 8, bo + 8 + b.readUInt32LE(bo)), jl, bl: b.readUInt32LE(bo) };
};
test('box mesh winding matches normals', () => {
  const m = boxMesh(2, 3, 4);
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = m.indices.slice(t, t + 3).map((i) => m.positions.slice(3 * i, 3 * i + 3));
    const u = b.map((v, k) => v - a[k]),
      w = c.map((v, k) => v - a[k]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const e = m.normals.slice(3 * m.indices[t], 3 * m.indices[t] + 3);
    assert.ok(n[0] * e[0] + n[1] * e[1] + n[2] * e[2] > 0);
  }
  assert.equal(m.positions.length / 3, 24);
  assert.equal(m.indices.length, 36);
});
test('glb header, chunks and alignment are valid', () => {
  const b = buildGlb([{ name: 'Box', mesh: boxMesh(24, 24, 34.5) }]);
  const p = parse(b);
  assert.equal(p.jl % 4, 0);
  assert.equal(p.bl % 4, 0);
  assert.equal(p.json.asset.version, '2.0');
  assert.equal(p.json.buffers[0].byteLength <= p.bl, true);
});
test('inches become meters with Y up', () => {
  const p = parse(buildGlb([{ name: 'Box', mesh: boxMesh(24, 12, 36) }]));
  const a = p.json.accessors[0];
  const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-6, `${x} vs ${y}`);
  close(a.max[0], 0.6096);
  close(a.max[1], 0.9144);
  close(a.min[2], -0.3048);
  close(a.min[1], 0);
});
test('accessor counts and index range', () => {
  const p = parse(
    buildGlb([
      { name: 'A', mesh: boxMesh(1, 1, 1) },
      { name: 'B', mesh: boxMesh(2, 2, 2) },
    ]),
  );
  assert.equal(p.json.nodes.length, 2);
  assert.equal(p.json.accessors[0].count, 24);
  const iv = p.json.bufferViews[p.json.accessors[2].bufferView];
  const idx = new Uint32Array(p.bin.buffer.slice(p.bin.byteOffset + iv.byteOffset, p.bin.byteOffset + iv.byteOffset + iv.byteLength));
  assert.equal(Math.max(...idx), 23);
});
test('extras and colors carry through, materials are shared', () => {
  const p = parse(
    buildGlb([
      { name: 'A', mesh: boxMesh(1, 1, 1), color: [1, 0, 0, 1], extras: { kind: 'cabinet', codeRefs: ['IRC 2024 E3901.4'] } },
      { name: 'B', mesh: boxMesh(1, 1, 1), color: [1, 0, 0, 1] },
    ]),
  );
  assert.equal(p.json.nodes[0].extras.kind, 'cabinet');
  assert.equal(p.json.materials.length, 1);
});
test('bad input is rejected', () => {
  assert.throws(() => buildGlb([]), /Nothing/);
  assert.throws(() => boxMesh(0, 1, 1), /positive/);
  assert.throws(() => buildGlb([{ name: 'X', mesh: { positions: [0, 0, 0], indices: [0, 0, 1] } }]), /out of range/);
  assert.throws(() => buildGlb([{ name: 'X', mesh: { positions: [0, 0], indices: [] } }]), /bad mesh/);
});
