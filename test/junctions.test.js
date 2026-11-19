import test from 'node:test';
import assert from 'node:assert/strict';
import { solveJunctions } from '../src/core/junctions.js';
const W = (id, x1, y1, x2, y2, t = 0.5) => ({ id, start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: t });
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
const has = (poly, x, y) => poly.some((p) => near(p.x, x) && near(p.y, y));
const total = (r) => r.pieces.reduce((s, p) => s + p.area, 0);
test('L corner is mitred', () => {
  const r = solveJunctions([W('A', 0, 0, 10, 0), W('B', 10, 0, 10, 8)]);
  const node = r.nodes.find((n) => n.armCount === 2);
  assert.equal(node.kind, 'corner');
  const a = r.pieces.find((p) => p.wallId === 'A');
  assert.ok(has(a.polygon, 9.75, 0.25) && has(a.polygon, 10.25, -0.25));
});
test('T junction trims the stem to the through wall face', () => {
  const r = solveJunctions([W('T', 0, 0, 10, 0), W('S', 5, 0, 5, 6)]);
  const node = r.nodes.find((n) => n.armCount === 3);
  assert.equal(node.kind, 'T');
  const stem = r.pieces.find((p) => p.wallId === 'S');
  for (const [x, y] of [
    [4.75, 0.25],
    [5.25, 0.25],
    [5.25, 6],
    [4.75, 6],
  ])
    assert.ok(has(stem.polygon, x, y));
  const left = r.pieces.find((p) => p.wallId === 'T' && p.to === node.id);
  assert.ok(has(left.polygon, 5, 0.25) && has(left.polygon, 5, -0.25));
  assert.ok(near(total(r), 5 + 5.75 * 0.5));
});
test('T with a thinner stem still seats on the face', () => {
  const r = solveJunctions([W('T', 0, 0, 10, 0), W('S', 5, 0, 5, 6, 0.33)]);
  const stem = r.pieces.find((p) => p.wallId === 'S');
  assert.ok(has(stem.polygon, 5 - 0.165, 0.25) && has(stem.polygon, 5 + 0.165, 0.25));
});
test('crossing walls make a four-arm node', () => {
  const r = solveJunctions([W('H', 0, 5, 10, 5), W('V', 5, 0, 5, 10)]);
  const node = r.nodes.find((n) => n.armCount === 4);
  assert.equal(node.kind, 'cross');
  assert.equal(r.pieces.length, 4);
  assert.ok(near(total(r), 10 * 0.5 + 10 * 0.5 - 0.25));
});
test('three walls at 120 degrees meet cleanly', () => {
  const c = (deg) => [Math.cos((deg * Math.PI) / 180) * 5, Math.sin((deg * Math.PI) / 180) * 5];
  const r = solveJunctions([W('a', 0, 0, ...c(90)), W('b', 0, 0, ...c(210)), W('c', 0, 0, ...c(330))]);
  const node = r.nodes.find((n) => n.armCount === 3);
  assert.equal(node.kind, 'multi');
  for (const k of node.corners) assert.ok(near(Math.hypot(k.point.x, k.point.y), 0.25 / Math.sin(Math.PI / 3), 1e-6));
  assert.equal(r.warnings.length, 0);
});
test('sharp angle falls back to a bevel with a warning', () => {
  const a = (10 * Math.PI) / 180;
  const r = solveJunctions([W('a', 0, 0, 10, 0), W('b', 0, 0, 10 * Math.cos(a), 10 * Math.sin(a))]);
  assert.ok(r.warnings.length >= 1);
  assert.ok(r.nodes.some((n) => n.corners.some((k) => k.kind === 'bevel')));
});
test('collinear walls of different thickness make a step', () => {
  const r = solveJunctions([W('a', 0, 0, 5, 0, 0.5), W('b', 5, 0, 10, 0, 0.75)]);
  const node = r.nodes.find((n) => n.armCount === 2);
  assert.equal(node.kind, 'straight');
  assert.ok(node.corners.some((k) => k.kind === 'step'));
});
test('free ends get flat caps', () => {
  const r = solveJunctions([W('a', 0, 0, 10, 0)]);
  assert.equal(r.nodes.filter((n) => n.kind === 'end').length, 2);
  assert.ok(near(r.pieces[0].area, 5));
});
test('near-miss endpoints are clustered', () => {
  const r = solveJunctions([W('A', 0, 0, 10, 0), W('B', 10 + 1e-7, 0, 10, 8)]);
  assert.equal(r.nodes.filter((n) => n.armCount === 2).length, 1);
});
test('bad input rejected', () => {
  assert.throws(() => solveJunctions([W('A', 0, 0, 0, 0)]), /zero length/);
  assert.throws(() => solveJunctions([W('A', 0, 0, 5, 0, 0)]), /thickness/);
  assert.throws(() => solveJunctions([W('A', 0, 0, 10, 0), W('B', 0, 0, 5, 0)]), /Overlapping/);
});
test('accepts a project-style walls object', () => {
  const r = solveJunctions({ x: W('A', 0, 0, 10, 0), y: W('B', 10, 0, 10, 8) });
  assert.equal(r.pieces.length, 2);
});
test('thicker wall is the through wall in a crossing', () => {
  const r = solveJunctions([W('thin', 0, 5, 10, 5, 0.25), W('thick', 5, 0, 5, 10, 0.75)]);
  const thick = r.pieces.filter((p) => p.wallId === 'thick');
  assert.ok(
    near(
      thick.reduce((s, p) => s + p.area, 0),
      10 * 0.75,
    ),
  );
  const thin = r.pieces.filter((p) => p.wallId === 'thin');
  assert.ok(
    near(
      thin.reduce((s, p) => s + p.area, 0),
      (10 - 0.75) * 0.25,
    ),
  );
});
test('angled stem meets the through face', () => {
  const r = solveJunctions([W('T', 0, 0, 10, 0), W('S', 5, 0, 8, 4)]);
  const stem = r.pieces.find((p) => p.wallId === 'S');
  assert.ok(stem.polygon.filter((q) => near(q.y, 0.25)).length === 2);
});
