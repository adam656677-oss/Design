import test from 'node:test';
import assert from 'node:assert/strict';
import * as dim from '../src/cabinets/dimensions.js';
import { DEFAULTS, buildCabinet } from '../src/cabinets/custom.js';
import { PART_DEFAULTS, cabinetParts } from '../src/export/cabinetMesh.js';

const get = (parts, name) => parts.find((p) => p.name === name);
const item = { id: 'c', type: 'base', u: 0, width: 24, depth: 24, bottom: 0, top: 34.5 };

test('the shared carcass dimensions have the expected defaults', () => {
  assert.deepEqual([dim.PANEL_THICKNESS, dim.BACK_THICKNESS, dim.TOE_KICK_HEIGHT, dim.STRETCHER_WIDTH, dim.FRONT_THICKNESS], [0.75, 0.25, 4.5, 3, 0.75]);
});
test('the cut list and the 3D parts start from the same defaults', () => {
  assert.equal(DEFAULTS.thickness, PART_DEFAULTS.panel);
  assert.equal(DEFAULTS.backThickness, PART_DEFAULTS.back);
  assert.equal(DEFAULTS.toeKick, PART_DEFAULTS.toeKick);
  assert.equal(DEFAULTS.stretcherWidth, PART_DEFAULTS.stretcher);
  assert.equal(DEFAULTS.reveal, PART_DEFAULTS.reveal);
  assert.equal(DEFAULTS.doorGap, PART_DEFAULTS.gap);
});
test('side, back, toe kick and stretcher sizes agree between the cut list and the 3D parts', () => {
  const cut = buildCabinet({ type: 'base', width: 24, doors: 1 }).parts;
  const mesh = cabinetParts(item).parts;
  const side = get(mesh, 'Side L').box,
    back = get(mesh, 'Back').box,
    kick = get(mesh, 'Toe kick').box,
    str = get(mesh, 'Stretcher front').box;
  assert.equal(side.u1 - side.u0, get(cut, 'Side').thickness);
  assert.equal(back.w1 - back.w0, get(cut, 'Back').thickness);
  assert.equal(kick.v1 - kick.v0, get(cut, 'Toe kick').width);
  assert.equal(str.w1 - str.w0, get(cut, 'Front stretcher').width);
});
test('the 3D carcass stops one front thickness short of the item depth', () => {
  const side = get(cabinetParts(item).parts, 'Side L').box;
  assert.equal(side.w1, item.depth - dim.FRONT_THICKNESS);
});
