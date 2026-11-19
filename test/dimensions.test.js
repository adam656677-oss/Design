import test from 'node:test';
import assert from 'node:assert/strict';
import { DOOR_GAP } from '../src/cabinets/dimensions.js';
import { buildCabinet } from '../src/cabinets/custom.js';
import { cabinetParts } from '../src/export/cabinetMesh.js';

// The cut list rounds to 1/16 in, so the exact 3D sizes can differ by up to 1/32 in.
const TOL = 1 / 32 + 1e-9;
const meshItem = (width, fronts) => ({ id: 'c', type: 'base', u: 0, width, depth: 24, bottom: 0, top: 34.5, fronts });
const meshDoors = (it, o) =>
  cabinetParts(it, o)
    .parts.filter((p) => /^Door \d$/.test(p.name))
    .map((p) => ({ w: p.box.u1 - p.box.u0, h: p.box.v1 - p.box.v0 }));
const cutDoor = (cab) => cab.parts.find((p) => p.name === 'Door');

test('the shared default door gap is 1/16 in', () => {
  assert.equal(DOOR_GAP, 0.0625);
});
test('door widths and heights agree between the cut list and the 3D parts', () => {
  for (const [width, doors] of [
    [24, 1],
    [30, 2],
    [36, 3],
    [48, 2],
  ]) {
    const cut = cutDoor(buildCabinet({ type: 'base', width, doors }));
    const mesh = meshDoors(meshItem(width, { doors }));
    assert.equal(mesh.length, cut.qty, `${width} in / ${doors} doors`);
    for (const d of mesh) {
      assert.ok(Math.abs(d.w - cut.width) <= TOL, `width ${width}/${doors}: ${d.w} vs ${cut.width}`);
      assert.ok(Math.abs(d.h - cut.length) <= TOL, `height ${width}/${doors}: ${d.h} vs ${cut.length}`);
    }
  }
});
test('a drawer above a door gives the same door height in both models', () => {
  const cut = cutDoor(buildCabinet({ type: 'base', width: 18, drawerFronts: [6], doors: 1 }));
  const [mesh] = meshDoors(meshItem(18, { drawers: [6], doors: 1 }));
  assert.ok(Math.abs(mesh.h - cut.length) <= TOL);
  assert.equal(cut.length, 23.8125);
});
test('overriding the gap moves both models together', () => {
  const cut = cutDoor(buildCabinet({ type: 'base', width: 30, doors: 2 }, { doorGap: 0.125 }));
  const [mesh] = meshDoors(meshItem(30, { doors: 2 }), { gap: 0.125 });
  assert.equal(cut.width, 14.875);
  assert.ok(Math.abs(mesh.w - 14.875) < 1e-9);
});
