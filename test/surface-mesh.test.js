import test from 'node:test';
import assert from 'node:assert/strict';
import { prismMesh, buildSurfaceNodes } from '../src/export/surfaceMesh.js';
import { meshVolume } from '../src/export/wallMesh.js';

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
const rect = (w, d) => [
  { x: 0, y: 0 },
  { x: w, y: 0 },
  { x: w, y: d },
  { x: 0, y: d },
];

test('prismMesh of a rectangle has volume area x height and valid indices', () => {
  const m = prismMesh(rect(48, 25), 34.5, 36);
  near(meshVolume(m), 48 * 25 * 1.5);
  assert.equal(m.positions.length % 3, 0);
  assert.equal(m.indices.length % 3, 0);
  assert.ok(m.indices.every((i) => i >= 0 && i < m.positions.length / 3));
  assert.equal(m.normals.length, m.positions.length);
});

test('a clockwise polygon gives the same solid (it is reordered)', () => {
  near(meshVolume(prismMesh(rect(10, 10).reverse(), 0, 2)), 200);
});

test('prismMesh of a mitred trapezoid and a triangle has the right volume', () => {
  const trap = [
    { x: 0, y: 0 },
    { x: 60, y: 0 },
    { x: 35, y: 25 },
    { x: 25, y: 25 },
  ];
  near(meshVolume(prismMesh(trap, 0, 1.5)), ((60 + 10) / 2) * 25 * 1.5);
  near(
    meshVolume(
      prismMesh(
        [
          { x: 0, y: 0 },
          { x: 10, y: 0 },
          { x: 0, y: 10 },
        ],
        0,
        1,
      ),
    ),
    50,
  );
});

test('degenerate input is refused', () => {
  assert.throws(
    () =>
      prismMesh(
        [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
        ],
        0,
        1,
      ),
    /three/i,
  );
  assert.throws(() => prismMesh(rect(1, 1), 2, 2), /height/i);
});

test('buildSurfaceNodes makes a slab per piece under the counter height and a strip per backsplash interval, in inches', () => {
  const surfaces = {
    settings: { thickness: 1.5, counterHeight: 36 },
    tops: [
      {
        id: 'top-1',
        kind: 'L',
        areaSqFt: 1,
        polygons: [
          [
            { x: 0, y: 0 },
            { x: 4, y: 0 },
            { x: 4, y: 2 },
            { x: 0, y: 2 },
          ],
          [
            { x: 4, y: 0 },
            { x: 5, y: 0 },
            { x: 5, y: 2 },
            { x: 4, y: 2 },
          ],
        ],
      },
    ],
    backsplashes: [
      {
        runId: 'r',
        wall: 1,
        strips: [
          {
            polygon: [
              { x: 0, y: 0 },
              { x: 4, y: 0 },
              { x: 4, y: 0.0625 },
              { x: 0, y: 0.0625 },
            ],
            z0: 36,
            z1: 40,
          },
        ],
      },
    ],
  };
  const nodes = buildSurfaceNodes(surfaces);
  assert.equal(nodes.length, 3);
  const [a, b, c] = nodes;
  near(meshVolume(a.mesh), 48 * 24 * 1.5);
  near(meshVolume(b.mesh), 12 * 24 * 1.5); // feet -> inches
  near(meshVolume(c.mesh), 48 * 0.75 * 4);
  assert.equal(a.extras.kind, 'countertop');
  assert.equal(a.extras.id, 'top-1');
  assert.equal(c.extras.kind, 'backsplash');
  const zs = a.mesh.positions.filter((_, i) => i % 3 === 2);
  near(Math.min(...zs), 34.5);
  near(Math.max(...zs), 36);
  assert.equal(buildSurfaceNodes(null).length, 0);
});
