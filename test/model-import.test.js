// Reading makers' models (OBJ, GLB) and top-view drawings (DXF) for items.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseObj, parseGlb, fitModel, topOutline, dxfTopView, MAX_TRIANGLES } from '../src/core/modelImport.js';
import { boxMesh, buildGlb } from '../src/export/gltf.js';
import { parseDxf } from '../src/core/dxf.js';

const close = (a, b, e = 1e-3) => Math.abs(a - b) < e;

test('OBJ: vertices, polygon faces fanned into triangles, v/vt/vn and negative indices', () => {
  const obj = [
    '# a 2 x 1 x 3 box, y up',
    'v 0 0 0',
    'v 2 0 0',
    'v 2 3 0',
    'v 0 3 0',
    'v 0 0 -1',
    'v 2 0 -1',
    'v 2 3 -1',
    'v 0 3 -1',
    'f 1/1/1 2/2/1 3/3/1 4/4/1',
    'f -4 -3 -2 -1',
  ].join('\n');
  const m = parseObj(obj);
  assert.equal(m.indices.length, 12);
  const f = fitModel(m, { unit: 'ft', up: 'y' });
  assert.deepEqual([f.w, f.d, f.h], [2, 1, 3]);
  assert.throws(() => parseObj('v 0 0 0\nf 1 2 3'), /refers to a vertex/);
  assert.throws(() => parseObj('v 0 0 0'), /No faces/);
});

test('GLB: reads back what the app exports, with node transforms; sizes in feet from metres', () => {
  const glb = buildGlb([{ name: 'Box', mesh: boxMesh(24, 12, 36) }]);
  const m = parseGlb(glb);
  assert.equal(m.indices.length, 36);
  const f = fitModel(m, { unit: 'm', up: 'y' });
  assert.ok(close(f.w, 2) && close(f.d, 1) && close(f.h, 3), JSON.stringify([f.w, f.d, f.h]));
  const outline = topOutline(f);
  assert.equal(outline.length, 4);
  assert.throws(() => parseGlb(new Uint8Array(30)), /not a binary glTF/);
});

test('a model too big for an item is refused, a flat one too', () => {
  const n = MAX_TRIANGLES + 1;
  assert.throws(() => fitModel({ positions: [0, 0, 0, 1, 0, 0, 0, 1, 1], indices: new Array(n * 3).fill(0) }), /Simplify it/);
  assert.throws(() => fitModel({ positions: [0, 0, 0, 1, 0, 0, 0, 0, 1], indices: [0, 1, 2] }, { up: 'z' }), /flat/);
});

test('DXF top view: lines and polylines moved to the origin and scaled to feet', () => {
  const dxf = [
    '0',
    'SECTION',
    '2',
    'ENTITIES',
    '0',
    'LINE',
    '8',
    'A',
    '10',
    '100',
    '20',
    '50',
    '30',
    '0',
    '11',
    '160',
    '21',
    '50',
    '31',
    '0',
    '0',
    'LINE',
    '8',
    'A',
    '10',
    '160',
    '20',
    '50',
    '30',
    '0',
    '11',
    '160',
    '21',
    '74',
    '31',
    '0',
    '0',
    'ENDSEC',
    '0',
    'EOF',
  ].join('\n');
  const t = dxfTopView(parseDxf(dxf), { scale: 1 / 12 });
  assert.equal(t.lines.length, 2);
  assert.deepEqual(t.lines[0], [0, 0, 5, 0]);
  assert.equal(t.w, 5);
  assert.equal(t.d, 2);
});
