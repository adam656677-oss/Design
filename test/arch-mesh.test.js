import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildArchNodes } from '../src/arch/archMesh.js';
import { buildArch } from '../src/arch/arch.js';
import { normalizeArch } from '../src/arch/arch.js';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';

const rect = [
  { x: 0, y: 0 },
  { x: 30, y: 0 },
  { x: 30, y: 20 },
  { x: 0, y: 20 },
];
const arch = (parts) => buildArch(normalizeArch(parts));
const sane = (n) => {
  const m = n.mesh;
  assert.ok(m.positions.length % 3 === 0 && m.indices.length % 3 === 0 && m.indices.length > 0, n.name);
  assert.ok(
    m.indices.every((i) => i >= 0 && i < m.positions.length / 3),
    `${n.name}: an index is out of range`,
  );
  assert.ok(m.positions.every(Number.isFinite));
};

test('a gable roof: two faces with thickness, and the two gable end walls; heights in inches', () => {
  const nodes = buildArchNodes(arch({ roofs: { r: { polygon: rect, type: 'gable', pitch: 6, plateHeight: 9 } } }));
  assert.deepEqual(
    nodes.map((n) => n.extras.kind),
    ['roof', 'gable'],
  );
  nodes.forEach(sane);
  const z = nodes[0].mesh.positions.filter((_, i) => i % 3 === 2);
  assert.ok(Math.max(...z) > 13.9 * 12 && Math.max(...z) < 14.1 * 12, 'ridge at about 14 ft');
});
test('stairs: treads and risers as separate nodes, rotated about the stair origin', () => {
  const a = arch({ stairs: { s: { totalRise: 108, x: 10, y: 5, rotation: 90 } } }),
    nodes = buildArchNodes(a);
  nodes.forEach(sane);
  assert.deepEqual(
    nodes.map((n) => n.extras.kind),
    ['stair', 'stair-risers'],
  );
  const xs = nodes[0].mesh.positions.filter((_, i) => i % 3 === 0),
    ys = nodes[0].mesh.positions.filter((_, i) => i % 3 === 1);
  assert.ok(Math.min(...xs) < 10 * 12 - 100 && Math.max(...xs) <= 10 * 12 + 1, 'turned 90 degrees, the stair runs along -x from its origin');
  assert.ok(Math.min(...ys) >= 5 * 12 - 1 && Math.max(...ys) <= 5 * 12 + 37, 'and is 36 in wide along +y');
});
test('framing: a box for every piece, floor joists below the floor and ceiling joists at the wall height', () => {
  const f = arch({
    floors: { a: { rect: { x0: 0, y0: 0, x1: 12, y1: 20 }, size: '2x8' }, b: { rect: { x0: 0, y0: 0, x1: 12, y1: 20 }, size: '2x8', mode: 'ceiling' } },
  });
  const nodes = buildArchNodes(f, { ceilingHeightFt: 8 });
  nodes.forEach(sane);
  assert.equal(nodes.length, 2);
  const zs = (n) => n.mesh.positions.filter((_, i) => i % 3 === 2);
  assert.equal(Math.max(...zs(nodes[0])), 0);
  assert.equal(Math.min(...zs(nodes[0])), -7.25);
  assert.equal(Math.max(...zs(nodes[1])), 96);
  assert.equal(nodes[0].mesh.positions.length / 24, f.floors[0].pieces.length);
});
test('terrain: one triangle mesh facing up', () => {
  const pts = [];
  for (let x = 0; x <= 40; x += 20) for (let y = 0; y <= 40; y += 20) pts.push({ x, y, z: x / 10 });
  const nodes = buildArchNodes(arch({ site: { points: pts } }));
  nodes.forEach(sane);
  assert.equal(nodes[0].extras.kind, 'terrain');
  const m = nodes[0].mesh;
  for (let k = 0; k < m.indices.length; k += 3) {
    const [a, b, c] = [m.indices[k], m.indices[k + 1], m.indices[k + 2]];
    const cross =
      (m.positions[b * 3] - m.positions[a * 3]) * (m.positions[c * 3 + 1] - m.positions[a * 3 + 1]) -
      (m.positions[c * 3] - m.positions[a * 3]) * (m.positions[b * 3 + 1] - m.positions[a * 3 + 1]);
    assert.ok(cross > 0);
  }
});
test('nothing built, nothing drawn; and the GLB export carries the architecture', () => {
  assert.deepEqual(buildArchNodes(arch({})), []);
  assert.deepEqual(buildArchNodes(null), []);
  const catalog = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));
  const app = createApp({ catalog });
  app.newRoom(12, 10);
  const plain = app.exportGlb().glb.byteLength;
  app.addArch('roofs', { polygon: rect, type: 'hip' });
  app.addArch('stairs', { totalRise: 108 });
  assert.ok(app.exportGlb().glb.byteLength > plain);
});
