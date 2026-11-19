import test from 'node:test';
import assert from 'node:assert/strict';
import { findJoints, buildWallJoins, mitreCorner } from '../src/core/joins.js';
const w = (id, x1, y1, x2, y2) => ({ id, start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 0.5 });
const project = (...walls) => ({ walls: Object.fromEntries(walls.map((a) => [a.id, a])) });

test('joins API preserves the legacy ordinary corner record', () => {
  const a = w('a', 0, 0, 10, 0),
    b = w('b', 10, 0, 10, 8);
  assert.deepEqual(findJoints(project(a, b)), [{ a: 'a', b: 'b', ...mitreCorner(a, b) }]);
});
test('joins API returns a T junction and split polygons', () => {
  const p = project(w('a', 0, 0, 10, 0), w('b', 5, 0, 5, 6));
  const joints = findJoints(p),
    geometry = buildWallJoins(p);
  assert.equal(joints.length, 1);
  assert.equal(joints[0].kind, 'T');
  assert.deepEqual(new Set(joints[0].wallIds), new Set(['a', 'b']));
  assert.equal(joints[0].pieceIds.length, 3);
  assert.equal(geometry.pieces.length, 3);
  assert.ok(geometry.pieces.every((piece) => piece.polygon.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y))));
});
test('joins API returns crossing and multi-arm junctions', () => {
  const cross = project(w('a', 0, 5, 10, 5), w('b', 5, 0, 5, 10));
  assert.equal(findJoints(cross)[0].kind, 'cross');
  const multi = project(
    ...[90, 210, 330].map((deg, i) => {
      const angle = (deg * Math.PI) / 180;
      return w(String(i), 0, 0, 5 * Math.cos(angle), 5 * Math.sin(angle));
    }),
  );
  assert.equal(findJoints(multi)[0].kind, 'multi');
});
test('free ends and straight continuations do not become legacy joints', () => {
  const p = project(w('a', 0, 0, 5, 0), w('b', 5, 0, 10, 0));
  assert.deepEqual(findJoints(p), []);
  assert.ok(buildWallJoins(p).nodes.some((n) => n.kind === 'straight'));
  assert.deepEqual(findJoints(project()), []);
});
test('joins forwards bevel warnings and does not mutate the project', () => {
  const angle = (10 * Math.PI) / 180;
  const p = project(w('a', 0, 0, 10, 0), w('b', 0, 0, 10 * Math.cos(angle), 10 * Math.sin(angle)));
  const before = JSON.stringify(p);
  assert.ok(buildWallJoins(p).warnings.length > 0);
  assert.ok(findJoints(p)[0].corners.some((c) => c.kind === 'bevel'));
  assert.equal(JSON.stringify(p), before);
});
