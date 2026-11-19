import test from 'node:test';
import assert from 'node:assert/strict';
import { buildProjectNodes, exportProjectGlb } from '../src/export/projectExport.js';
const T = 0.5;
const walls = {
  S: { id: 'S', level: 'L1', start: { x: 0, y: 0 }, end: { x: 12, y: 0 }, thickness: T, height: 8 },
  E: { id: 'E', level: 'L1', start: { x: 12, y: 0 }, end: { x: 12, y: 10 }, thickness: T, height: 8 },
  N: { id: 'N', level: 'L1', start: { x: 12, y: 10 }, end: { x: 0, y: 10 }, thickness: T, height: 8 },
  W: { id: 'W', level: 'L1', start: { x: 0, y: 0 }, end: { x: 0, y: 10 }, thickness: T, height: 8 },
};
const project = (levels) => ({ units: 'imperial', levels: levels ?? [{ id: 'L1', name: 'Level 1', elevation: 0 }], walls, openings: {} });
const P = [
  { x: 0.25, y: 0.25 },
  { x: 11.75, y: 0.25 },
  { x: 11.75, y: 9.75 },
  { x: 0.25, y: 9.75 },
];
const cab = (id, u) => ({ id, sku: 'B24', type: 'base', u, width: 24, depth: 24, bottom: 0, top: 34.5, priceCents: 1, snapshot: { name: 'Base 24' } });
const runs = (spec, extra = {}) =>
  ['S', 'E', 'N', 'W'].map((id, i) => {
    const p = P[i],
      q = P[(i + 1) % 4],
      L = Math.hypot(q.x - p.x, q.y - p.y);
    return {
      id: `run-${id}`,
      wallId: id,
      lengthIn: L * 12,
      link: { origin: p, dir: { x: (q.x - p.x) / L, y: (q.y - p.y) / L } },
      items: spec[id] ?? [],
      ...extra,
    };
  });
const opts = (o = {}) => ({ floors: false, ...o });
const cornerSpec = () => ({ S: [cab('s1', 0)], W: [cab('w1', 114 - 24)] });

test('overlapping cabinets at a corner are reported as warnings and conflicts', () => {
  const r = buildProjectNodes(project(), opts({ runs: runs(cornerSpec()) }));
  assert.equal(r.conflicts.length, 1);
  assert.deepEqual([r.conflicts[0].itemA, r.conflicts[0].itemB, r.conflicts[0].level], ['s1', 'w1', 'Level 1']);
  assert.deepEqual(r.warnings, ['Level 1: cabinet s1 (B24) in run-S overlaps cabinet w1 (B24) in run-W by 24.00 in']);
});
test('the export still builds and counts both cabinets when they overlap', () => {
  const r = exportProjectGlb(project(), opts({ runs: runs(cornerSpec()) }));
  assert.equal(r.counts.cabinets, 2);
  assert.equal(r.conflicts.length, 1);
  assert.equal(r.glb.readUInt32LE(0), 0x46546c67);
});
test('cornerCheck error refuses to export and lists the overlap', () => {
  assert.throws(
    () => buildProjectNodes(project(), opts({ runs: runs(cornerSpec()), cornerCheck: 'error' })),
    /Cabinets overlap:\n- Level 1: cabinet s1 \(B24\) in run-S overlaps cabinet w1/,
  );
});
test('cornerCheck off skips the check', () => {
  const r = buildProjectNodes(project(), opts({ runs: runs(cornerSpec()), cornerCheck: 'off' }));
  assert.deepEqual(r.conflicts, []);
  assert.deepEqual(r.warnings, []);
});
test('a clean layout gives no warnings', () => {
  const r = buildProjectNodes(project(), opts({ runs: runs({ S: [cab('s1', 24)], W: [cab('w1', 114 - 24)] }) }));
  assert.deepEqual(r.conflicts, []);
  assert.deepEqual(r.warnings, []);
});
test('runs on different levels are not compared', () => {
  const p = project([
    { id: 'L1', name: 'Level 1', elevation: 0 },
    { id: 'L2', name: 'Level 2', elevation: 9 },
  ]);
  const all = [...runs({ S: [cab('s1', 0)] }), ...runs({ W: [cab('w1', 114 - 24)] }).map((r) => ({ ...r, id: `${r.id}-up`, levelId: 'L2' }))];
  const r = buildProjectNodes(p, opts({ runs: all.map((x) => ({ levelId: 'L1', ...x })) }));
  assert.deepEqual(r.conflicts, []);
});
test('an unknown cornerCheck value is rejected', () => {
  assert.throws(() => buildProjectNodes(project(), opts({ cornerCheck: 'maybe' })), /cornerCheck must be one of/);
});
test('a bad cabinet is still reported with its run name', () => {
  const bad = { ...cab('c1', 0), depth: 0 };
  assert.throws(() => buildProjectNodes(project(), opts({ runs: runs({ S: [bad] }) })), /Run run-S: Cabinet c1/);
});
