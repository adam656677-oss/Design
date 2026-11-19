import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDxf, dxfToWalls, dxfToPoints, feetPerUnit } from '../src/core/dxf.js';

const dxf = (entities, { units = 2 } = {}) =>
  [
    '0',
    'SECTION',
    '2',
    'HEADER',
    '9',
    '$INSUNITS',
    '70',
    String(units),
    '0',
    'ENDSEC',
    '0',
    'SECTION',
    '2',
    'ENTITIES',
    ...entities.flat(),
    '0',
    'ENDSEC',
    '0',
    'EOF',
  ].join('\n');
const line = (layer, x0, y0, x1, y1, z = 0) => ['0', 'LINE', '8', layer, '10', x0, '20', y0, '30', z, '11', x1, '21', y1, '31', z];
const lw = (layer, pts, closed = false, elev = null) => [
  '0',
  'LWPOLYLINE',
  '8',
  layer,
  '90',
  String(pts.length),
  '70',
  closed ? '1' : '0',
  ...(elev === null ? [] : ['38', String(elev)]),
  ...pts.flatMap(([x, y]) => ['10', String(x), '20', String(y)]),
];
const point = (layer, x, y, z) => ['0', 'POINT', '8', layer, '10', x, '20', y, '30', z];

test('lines on layers are read, with the drawing units', () => {
  const p = parseDxf(dxf([line('WALLS', 0, 0, 20, 0), line('WALLS', 20, 0, 20, 10), line('DIMS', 0, 0, 5, 5)], { units: 1 }));
  assert.equal(p.entities.length, 3);
  assert.deepEqual(p.layers, { WALLS: 2, DIMS: 1 });
  assert.equal(p.unit, 'in');
  assert.ok(Math.abs(feetPerUnit('in') - 1 / 12) < 1e-12);
  assert.deepEqual(p.bbox, { x0: 0, y0: 0, x1: 20, y1: 10 });
});
test('a closed light polyline gives four walls, and walls shrink to feet by the unit', () => {
  const p = parseDxf(
    dxf(
      [
        lw(
          'A-WALL',
          [
            [0, 0],
            [240, 0],
            [240, 144],
            [0, 144],
          ],
          true,
        ),
      ],
      { units: 1 },
    ),
  );
  const { walls } = dxfToWalls(p, { scale: feetPerUnit('in') });
  assert.equal(walls.length, 4);
  const len = (w) => Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);
  assert.deepEqual(
    walls.map(len).sort((a, b) => a - b),
    [12, 12, 20, 20],
  );
});
test('millimetres and metres convert, an unknown unit is reported as none', () => {
  assert.ok(Math.abs(feetPerUnit('mm') * 304.8 - 1) < 1e-9);
  assert.ok(Math.abs(feetPerUnit('m') - 3.28084) < 1e-4);
  assert.equal(parseDxf(dxf([line('0', 0, 0, 1, 1)], { units: 0 })).unit, null);
});
test('a heavy polyline with vertices is read, and its closing flag too', () => {
  const text = [
    '0',
    'SECTION',
    '2',
    'ENTITIES',
    '0',
    'POLYLINE',
    '8',
    'W',
    '66',
    '1',
    '70',
    '1',
    '0',
    'VERTEX',
    '8',
    'W',
    '10',
    '0',
    '20',
    '0',
    '0',
    'VERTEX',
    '8',
    'W',
    '10',
    '10',
    '20',
    '0',
    '0',
    'VERTEX',
    '8',
    'W',
    '10',
    '10',
    '20',
    '5',
    '0',
    'SEQEND',
    '0',
    'ENDSEC',
    '0',
    'EOF',
  ].join('\n');
  const p = parseDxf(text);
  assert.equal(p.entities.length, 1);
  assert.equal(p.entities[0].points.length, 3);
  assert.equal(p.entities[0].closed, true);
  assert.equal(dxfToWalls(p).walls.length, 3);
});
test('only the chosen layers become walls, and the plan moves to the origin', () => {
  const p = parseDxf(dxf([line('WALLS', 100, 200, 120, 200), line('WALLS', 120, 200, 120, 210), line('FURN', 100, 200, 101, 201)]));
  const w = dxfToWalls(p, { layers: ['WALLS'] });
  assert.equal(w.walls.length, 2);
  assert.deepEqual(w.walls[0].start, { x: 0, y: 0 });
  assert.equal(dxfToWalls(p, { layers: ['WALLS'], moveToOrigin: false }).walls[0].start.x, 100);
});
test('walls that end on another wall are split there, and tiny lines are dropped', () => {
  const p = parseDxf(dxf([line('W', 0, 0, 20, 0), line('W', 10, 0, 10, 8), line('W', 3, 3, 3.05, 3)]));
  const r = dxfToWalls(p);
  assert.equal(r.walls.length, 3, 'the long wall is cut where the other meets it');
  assert.equal(r.dropped, 1);
});
test('survey points come from POINT entities and from polylines drawn at an elevation', () => {
  const p = parseDxf(
    dxf([
      point('TOPO', 0, 0, 100),
      point('TOPO', 10, 0, 101.5),
      lw(
        'CONTOUR',
        [
          [0, 5],
          [10, 5],
          [20, 5],
        ],
        false,
        102,
      ),
      line('W', 0, 0, 5, 0),
    ]),
  );
  assert.equal(p.hasElevation, true);
  const pts = dxfToPoints(p).points;
  assert.equal(pts.length, 5);
  assert.deepEqual(pts[1], { x: 10, y: 0, z: 101.5 });
  assert.equal(pts.filter((q) => q.z === 102).length, 3);
  assert.equal(dxfToPoints(p, { layers: ['TOPO'] }).points.length, 2);
  assert.equal(dxfToPoints(parseDxf(dxf([point('T', 1, 1, 5), point('T', 1, 1, 5)]))).points.length, 1, 'the same point twice is one');
});
test('things that are not read are counted, not guessed at', () => {
  const p = parseDxf(
    dxf([
      line('W', 0, 0, 5, 0),
      ['0', 'ARC', '8', 'W', '10', '0', '20', '0', '40', '5', '50', '0', '51', '90'],
      ['0', 'CIRCLE', '8', 'W', '10', '0', '20', '0', '40', '2'],
      ['0', 'TEXT', '8', 'T', '10', '0', '20', '0', '1', 'hello'],
    ]),
  );
  assert.deepEqual(p.skipped, { ARC: 1, CIRCLE: 1, TEXT: 1 });
  assert.equal(p.entities.length, 1);
});
test('binary and non-DXF files are refused with a plain reason', () => {
  assert.throws(() => parseDxf('AutoCAD Binary DXF\r\n\x1a\x00'), /binary DXF/);
  assert.throws(() => parseDxf('hello\nworld'), /does not look like a DXF/);
  assert.throws(() => parseDxf(''), /does not look like a DXF/);
});
test('a drawing with nothing usable gives no walls and no points', () => {
  const p = parseDxf(dxf([]));
  assert.deepEqual(dxfToWalls(p), { walls: [], dropped: 0 });
  assert.deepEqual(dxfToPoints(p), { points: [] });
});
