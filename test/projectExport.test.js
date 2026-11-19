import test from 'node:test';
import assert from 'node:assert/strict';
import { buildProjectNodes, exportProjectGlb, openingsByWall, cornerExtensions } from '../src/export/projectExport.js';
import { createCodeRegistry, addReference } from '../src/core/codeRefs.js';
import { meshVolume } from '../src/export/wallMesh.js';
const near = (a, b, e = 1e-4) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
const T = 0.375;
const room = (extra = {}) => ({
  units: 'imperial',
  levels: [{ id: 'L1', name: 'Level 1', elevation: 0 }],
  walls: {
    w1: { id: 'w1', level: 'L1', start: { x: 0, y: 0 }, end: { x: 10, y: 0 }, thickness: T, height: 8 },
    w2: { id: 'w2', level: 'L1', start: { x: 10, y: 0 }, end: { x: 10, y: 8 }, thickness: T, height: 8 },
    w3: { id: 'w3', level: 'L1', start: { x: 10, y: 8 }, end: { x: 0, y: 8 }, thickness: T, height: 8 },
    w4: { id: 'w4', level: 'L1', start: { x: 0, y: 8 }, end: { x: 0, y: 0 }, thickness: T, height: 8 },
  },
  openings: {
    d1: { id: 'd1', wallId: 'w1', kind: 'door', offset: 2, width: 3, height: 6.5 },
    n1: { id: 'n1', wallId: 'w3', kind: 'window', offset: 3, width: 4, height: 4, sill: 3 },
  },
  ...extra,
});
const bounds = (nodes) => {
  const b = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  for (const n of nodes)
    for (let i = 0; i < n.mesh.positions.length; i++) {
      const v = n.mesh.positions[i] / 12,
        k = i % 3;
      b.min[k] = Math.min(b.min[k], v);
      b.max[k] = Math.max(b.max[k], v);
    }
  return b;
};
test('a room becomes 4 walls and a floor', () => {
  const r = exportProjectGlb(room());
  assert.deepEqual(r.counts, { walls: 4, floors: 1, ceilings: 0, cabinets: 0 });
  assert.equal(r.glb.readUInt32LE(0), 0x46546c67);
});
test('openings are found through wallId and cut the right wall', () => {
  const { nodes } = buildProjectNodes(room());
  const vol = (id) => meshVolume(nodes.find((n) => n.name === `Wall ${id}`).mesh) / 1728;
  near(vol('w1'), ((10 + T) * 8 - 3 * 6.5) * T, 1e-3);
  near(vol('w3'), ((10 + T / 2) * 8 - 4 * 4) * T, 1e-3);
  near(vol('w2'), (8 + T / 2) * 8 * T, 1e-3);
  const w1 = nodes.find((n) => n.name === 'Wall w1').extras;
  assert.deepEqual(
    w1.openings.map((o) => o.kind),
    ['door'],
  );
  assert.ok(w1.openings[0].codeRefs.some((l) => l.includes('R311.2')));
});
test('door sill defaults to the preset when missing', () => {
  const m = openingsByWall(room());
  assert.equal(m.get('w1')[0].sill, 0);
  assert.equal(m.get('w3')[0].sill, 3);
});
test('legacy "wall" field still works but warns', () => {
  const p = room();
  p.openings = { d1: { id: 'd1', wall: 'w1', kind: 'door', offset: 2, width: 3, height: 6.5 } };
  const r = buildProjectNodes(p);
  assert.equal(r.warnings.length, 1);
  assert.match(r.warnings[0], /wallId/);
});
test('orphan or missing wallId is an error', () => {
  const p = room();
  p.openings.d1.wallId = 'nope';
  assert.throws(() => buildProjectNodes(p), /missing wall nope/);
  const q = room();
  delete q.openings.d1.wallId;
  assert.throws(() => buildProjectNodes(q), /no wallId/);
});
test('an invalid opening names its wall', () => {
  const p = room();
  p.openings.d1.offset = 9;
  assert.throws(() => buildProjectNodes(p), /Wall w1: .*outside wall length/);
});
test('corner extensions close the outer corners', () => {
  const { nodes } = buildProjectNodes(room(), { floors: false });
  const b = bounds(nodes);
  near(b.min[0], -T / 2);
  near(b.max[0], 10 + T / 2);
  near(b.min[1], -T / 2);
  near(b.max[1], 8 + T / 2);
  const off = bounds(buildProjectNodes(room(), { floors: false, corners: false }).nodes);
  near(off.min[0], -T / 2);
  near(off.max[1], 8 + T / 2);
  const ext = cornerExtensions(Object.values(room().walls));
  near(ext.get('w1').extendEnd, T / 2);
  near(ext.get('w1').extendStart, T / 2);
  assert.equal(ext.get('w4').extendStart, 0);
});
test('units: a 10 ft room is about 3.05 m wide in the glb', () => {
  const { nodes } = buildProjectNodes(room(), { floors: false });
  const glb = exportProjectGlb(room(), { floors: false }).glb;
  const jl = glb.readUInt32LE(12),
    json = JSON.parse(glb.subarray(20, 20 + jl).toString('utf8'));
  const xs = json.accessors.filter((a) => a.min).flatMap((a) => [a.min[0], a.max[0]]);
  near(Math.max(...xs) - Math.min(...xs), (10 + T) * 0.3048, 1e-4);
  assert.equal(nodes.length, 4);
});
test('floor sits at the level elevation and has the room area', () => {
  const p = room({ levels: [{ id: 'L1', name: 'Level 1', elevation: 9 }] });
  const { nodes } = buildProjectNodes(p);
  const floor = nodes.find((n) => n.extras.kind === 'floor');
  near(Math.max(...floor.mesh.positions.filter((_, i) => i % 3 === 2)) / 12, 9);
  near(floor.extras.area, (10 - T) * (8 - T), 1e-6);
});
test('two levels each get walls and a floor', () => {
  const p = room();
  p.levels.push({ id: 'L2', name: 'Level 2', elevation: 9 });
  for (const [id, w] of Object.entries(room().walls)) p.walls[id + 'b'] = { ...w, id: id + 'b', level: 'L2' };
  const r = exportProjectGlb(p);
  assert.deepEqual(r.counts, { walls: 8, floors: 2, ceilings: 0, cabinets: 0 });
});
test('ceilings are optional and use the wall height', () => {
  const { nodes } = buildProjectNodes(room(), { ceilings: true });
  const c = nodes.find((n) => n.extras.kind === 'ceiling');
  near(Math.min(...c.mesh.positions.filter((_, i) => i % 3 === 2)) / 12, 8);
});
test('labels and unlabeled kinds are reported', () => {
  const reg = createCodeRegistry();
  const first = buildProjectNodes(room(), { registry: reg });
  assert.deepEqual(first.unlabeled, ['floor', 'wall']);
  addReference(reg, 'wall', { section: 'R602.3', title: 'Design and construction' });
  addReference(reg, 'floor', { section: 'R502', title: 'Wood floor framing' });
  const second = buildProjectNodes(room(), { registry: reg });
  assert.deepEqual(second.unlabeled, []);
  assert.deepEqual(second.nodes[0].extras.codeRefs, ['IRC 2024 R602.3 - Design and construction']);
});
test('metric and empty projects are rejected', () => {
  assert.throws(() => buildProjectNodes(room({ units: 'metric' })), /imperial/);
  assert.throws(() => buildProjectNodes({ units: 'imperial', levels: [], walls: {}, openings: {} }), /nothing to export/);
});
