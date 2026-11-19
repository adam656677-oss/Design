import test from 'node:test';
import assert from 'node:assert/strict';
import { buildJunctionWallMesh, buildJunctionProjectNodes, exportJunctionProjectGlb } from '../src/export/junctionProjectExport.js';
import { buildWallJoins } from '../src/core/joins.js';
import { meshVolume } from '../src/export/wallMesh.js';
const wall = (id, x1, y1, x2, y2) => ({ id, start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 0.5, height: 8 });
const project = (...walls) => ({ units: 'imperial', walls: Object.fromEntries(walls.map((w) => [w.id, w])), openings: {} });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} differs from ${b}`);
test('junction project T walls use the solver volume without legacy overlap', () => {
  const p = project(wall('a', 0, 0, 10, 0), wall('b', 5, 0, 5, 6));
  const r = buildJunctionProjectNodes(p, { floors: false });
  near(
    r.nodes.reduce((s, n) => s + meshVolume(n.mesh) / 1728, 0),
    (5 + 5.75 * 0.5) * 8,
  );
  assert.ok(r.nodes.every((n) => n.extras.wallGeometry === 'junction-cells'));
});
test('window and floor-level door subtract their volumes from a joined wall', () => {
  const a = wall('a', 0, 0, 10, 0),
    b = wall('b', 10, 0, 10, 8);
  const solved = buildWallJoins(project(a, b));
  const pieces = solved.pieces.filter((p) => p.wallId === 'a');
  const plain = buildJunctionWallMesh(a, pieces);
  const cut = buildJunctionWallMesh(a, pieces, [
    { kind: 'door', offset: 1, width: 2, height: 6, sill: 0 },
    { kind: 'window', offset: 5, width: 2, height: 2, sill: 3 },
  ]);
  near(meshVolume(plain) - meshVolume(cut), (2 * 6 + 2 * 2) * 0.5);
});
test('opening spanning a T split is cut from both pieces', () => {
  const a = wall('a', 0, 0, 10, 0),
    b = wall('b', 5, 0, 5, 6);
  const solved = buildWallJoins(project(a, b));
  const pieces = solved.pieces.filter((p) => p.wallId === 'a');
  const plain = buildJunctionWallMesh(a, pieces);
  const cut = buildJunctionWallMesh(a, pieces, [{ kind: 'window', offset: 4, width: 2, height: 2, sill: 3 }]);
  near(meshVolume(plain) - meshVolume(cut), 2);
});
test('junction exporter writes a GLB and preserves source project', () => {
  const p = project(wall('a', 0, 0, 10, 0), wall('b', 10, 0, 10, 8));
  const before = JSON.stringify(p);
  const r = exportJunctionProjectGlb(p, { floors: false });
  assert.equal(r.counts.walls, 2);
  assert.ok(r.glb.byteLength > 20);
  assert.equal(JSON.stringify(p), before);
  assert.throws(() => buildJunctionProjectNodes(p, { corners: false }), /requires corners/);
});
