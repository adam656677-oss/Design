import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCabinetMesh, buildCabinetNodes } from '../src/export/cabinetMesh.js';
import { buildProjectNodes, exportProjectGlb } from '../src/export/projectExport.js';
import { meshVolume } from '../src/export/wallMesh.js';
import { detectRooms } from '../src/core/rooms.js';
import { createRunsForRoom } from '../src/cabinets/link.js';
import { createCodeRegistry, addReference } from '../src/core/codeRefs.js';
const near = (a, b, e = 1e-4) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
const T = 0.5;
const walls = {
  S: { id: 'S', level: 'L1', start: { x: 0, y: 0 }, end: { x: 12, y: 0 }, thickness: T, height: 8 },
  E: { id: 'E', level: 'L1', start: { x: 12, y: 0 }, end: { x: 12, y: 10 }, thickness: T, height: 8 },
  N: { id: 'N', level: 'L1', start: { x: 12, y: 10 }, end: { x: 0, y: 10 }, thickness: T, height: 8 },
  W: { id: 'W', level: 'L1', start: { x: 0, y: 0 }, end: { x: 0, y: 10 }, thickness: T, height: 8 },
};
const project = (extra = {}) => ({ units: 'imperial', levels: [{ id: 'L1', name: 'Level 1', elevation: 0 }], walls, openings: {}, ...extra });
const room = detectRooms(Object.values(walls))[0];
const makeRuns = () => createRunsForRoom(room, walls, []);
const item = (id, u, o = {}) => ({
  id,
  sku: 'B24',
  type: 'base',
  u,
  width: 24,
  depth: 24,
  bottom: 0,
  top: 34.5,
  priceCents: 10000,
  snapshot: { name: 'Base 24' },
  ...o,
});
const withItems = (runs, wallId, items) => runs.map((r) => (r.wallId === wallId ? { ...r, items } : r));
const box = (m) => ({
  min: [0, 1, 2].map((k) => Math.min(...m.positions.filter((_, i) => i % 3 === k))),
  max: [0, 1, 2].map((k) => Math.max(...m.positions.filter((_, i) => i % 3 === k))),
});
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
    assert.equal(n, 1);
    assert.equal(edges.get(`${b}>${a}`), 1);
  }
}
const run = (id) => makeRuns().find((r) => r.wallId === id);

test('a base cabinet is a closed box of the right volume', () => {
  const m = buildCabinetMesh(item('c1', 0), run('S'));
  near(meshVolume(m), 24 * 24 * 34.5, 1e-2);
  checkClosed(m);
});
test('south run: cabinet sits against the finished face and extends into the room', () => {
  const b = box(buildCabinetMesh(item('c1', 0), run('S')));
  near(b.min[0], 3);
  near(b.max[0], 27);
  near(b.min[1], 3);
  near(b.max[1], 27);
  near(b.min[2], 0);
  near(b.max[2], 34.5);
});
test('west run runs against the wall direction but still faces the room', () => {
  const b = box(buildCabinetMesh(item('c1', 0), run('W')));
  near(b.min[0], 3);
  near(b.max[0], 27);
  near(b.max[1], 117);
  near(b.min[1], 93);
});
test('north and east runs also face inward', () => {
  const n = box(buildCabinetMesh(item('c1', 0), run('N'))),
    e = box(buildCabinetMesh(item('c1', 0), run('E')));
  near(n.max[1], 117);
  near(n.min[1], 93);
  near(n.max[0], 141);
  near(e.max[0], 141);
  near(e.min[0], 117);
  near(e.min[1], 3);
});
test('every cabinet at the ends of every run stays inside the room', () => {
  for (const r of makeRuns())
    for (const u of [0, r.lengthIn - 24]) {
      const b = box(buildCabinetMesh(item('c', u), r));
      assert.ok(b.min[0] >= 3 - 1e-6 && b.max[0] <= 141 + 1e-6 && b.min[1] >= 3 - 1e-6 && b.max[1] <= 117 + 1e-6, `${r.wallId} u=${u}`);
    }
});
test('detailed cabinets also stay inside the room, bodies and fronts alike', () => {
  const nodes = [];
  for (const r of makeRuns())
    nodes.push(...buildCabinetNodes({ ...r, items: [item('a', 0), item('b', r.lengthIn - 24, { width: 24 })] }).filter((n) => n.extras.part !== 'hardware'));
  assert.ok(nodes.length >= 16);
  for (const n of nodes) {
    const b = box(n.mesh);
    assert.ok(b.min[0] >= 3 - 1e-6 && b.max[0] <= 141 + 1e-6 && b.min[1] >= 3 - 1e-6 && b.max[1] <= 117 + 1e-6, n.name);
  }
});
test('wall cabinets are lifted and level elevation is added', () => {
  const m = buildCabinetMesh(item('w1', 0, { type: 'wall', bottom: 54, top: 84, depth: 12 }), run('S'), { elevation: 9 });
  const b = box(m);
  near(b.min[2], 54 + 108);
  near(b.max[2], 84 + 108);
  near(b.max[1], 15);
});
test('nodes carry sku, size and runId', () => {
  const r = { ...run('S'), items: [item('c1', 0), item('c2', 24, { sku: 'B30', width: 30 })] };
  const nodes = buildCabinetNodes(r, { detail: 'box' });
  assert.equal(nodes.length, 2);
  assert.equal(nodes[1].extras.sku, 'B30');
  assert.equal(nodes[1].extras.widthIn, 30);
  assert.equal(nodes[0].extras.runId, r.id);
});
test('bad runs and items are rejected', () => {
  assert.throws(() => buildCabinetMesh(item('c', 0), { id: 'R', items: [] }), /no plan link/);
  assert.throws(() => buildCabinetMesh(item('c', 0), { ...run('S'), link: { origin: { x: 0, y: 0 }, dir: { x: 2, y: 0 } } }), /unit vector/);
  assert.throws(() => buildCabinetMesh(item('c', 0, { width: 0 }), run('S')), /invalid size/);
  assert.throws(() => buildCabinetMesh(item('c', 0, { top: 0 }), run('S')), /invalid size/);
});
test('project export includes cabinets, labels them and counts them once each', () => {
  const runs = withItems(makeRuns(), 'S', [item('c1', 0), item('c2', 24)]);
  const r = exportProjectGlb(project(), { runs });
  assert.deepEqual(r.counts, { walls: 4, floors: 1, ceilings: 0, cabinets: 2 });
  assert.deepEqual(r.unlabeled, ['cabinet', 'floor', 'wall']);
  assert.equal(r.glb.readUInt32LE(0), 0x46546c67);
  assert.equal(buildProjectNodes(project(), { runs }).nodes.filter((n) => n.extras.kind === 'cabinet').length, 4);
  assert.equal(buildProjectNodes(project(), { runs, cabinetDetail: 'box' }).nodes.filter((n) => n.extras.kind === 'cabinet').length, 2);
});
test('runs stored on the project are used, and cabinet references appear in the node data', () => {
  const reg = createCodeRegistry();
  addReference(reg, 'cabinet', { section: 'X1', title: 'Test ref' });
  const runs = withItems(makeRuns(), 'W', [item('c1', 0)]);
  const { nodes } = buildProjectNodes(project({ runs }), { registry: reg, floors: false });
  const cab = nodes.find((n) => n.extras.kind === 'cabinet');
  assert.deepEqual(cab.extras.codeRefs, ['IRC 2024 X1 - Test ref']);
  assert.equal(cab.extras.level, 'Level 1');
});
test('cabinets follow the level elevation', () => {
  const p = project({ levels: [{ id: 'L1', name: 'Level 1', elevation: 9 }] });
  const { nodes } = buildProjectNodes(p, { runs: withItems(makeRuns(), 'S', [item('c1', 0)]), floors: false });
  near(box(nodes.find((n) => n.extras.kind === 'cabinet').mesh).min[2], 108);
});
test('a run on a missing level or with a bad cabinet names itself in the error', () => {
  assert.throws(() => buildProjectNodes(project(), { runs: [{ ...run('S'), levelId: 'nope' }] }), /missing level nope/);
  assert.throws(() => buildProjectNodes(project(), { runs: withItems(makeRuns(), 'S', [item('c1', 0, { depth: 0 })]) }), /Run run-\d: Cabinet c1/);
});
test('without runs nothing changes', () => {
  assert.equal(exportProjectGlb(project()).counts.cabinets, 0);
});
