import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { MATERIALS, materialById, materialFor, applyMaterials, normalizeMaterials, categoryOfKind } from '../src/core/materials.js';
import { buildGlb } from '../src/export/gltf.js';
import { buildArchNodes } from '../src/arch/archMesh.js';
const catalog = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));

test('every library material has a colour, a roughness and a group, and ids are unique', () => {
  assert.equal(new Set(MATERIALS.map((m) => m.id)).size, MATERIALS.length);
  for (const m of MATERIALS) {
    assert.equal(m.color.length, 4);
    assert.ok(m.color.slice(0, 3).every((v) => v >= 0 && v <= 1));
    assert.ok(m.roughness >= 0 && m.roughness <= 1);
    assert.ok(m.group);
    assert.ok(m.scale > 0);
  }
});
test('nothing changes until a material is chosen', () => {
  const nodes = [{ name: 'W', mesh: { positions: [], indices: [] }, color: [1, 0, 0, 1], extras: { kind: 'wall', id: 'a' } }];
  assert.equal(applyMaterials(nodes, normalizeMaterials()), nodes);
});
test('a default applies to its kind, an override to one piece, and gable ends follow the walls', () => {
  const m = normalizeMaterials({ defaults: { wall: 'brick-red', roof: 'metal-grey' }, overrides: { 'wall:b': 'stucco' } });
  assert.equal(materialFor(m, 'wall', 'a').id, 'brick-red');
  assert.equal(materialFor(m, 'wall', 'b').id, 'stucco');
  assert.equal(materialFor(m, 'gable', 'r1').id, 'brick-red');
  assert.equal(materialFor(m, 'floor', 'x'), null);
  assert.equal(materialFor(m, 'countertop', 'x'), null);
  const out = applyMaterials(
    [
      { name: 'A', mesh: {}, color: [0, 0, 0, 1], extras: { kind: 'roof', id: 'r' } },
      { name: 'C', mesh: {}, color: [0, 0, 0, 1], extras: { kind: 'countertop', id: 'c' } },
    ],
    m,
  );
  assert.deepEqual(out[0].color, materialById('metal-grey').color);
  assert.equal(out[0].material.pattern, 'metal');
  assert.deepEqual(out[1].color, [0, 0, 0, 1]);
});
test('unknown materials and junk are dropped, every 3D kind has a category', () => {
  assert.deepEqual(normalizeMaterials({ defaults: { wall: 'nope', sky: 'oak' }, overrides: { 'wall:a': 'nope', bad: 'oak' } }), {
    defaults: {},
    overrides: {},
  });
  for (const k of ['wall', 'floor', 'ceiling', 'roof', 'gable', 'stair', 'stair-risers', 'framing', 'wallFraming', 'terrain', 'footing', 'stem', 'slab'])
    assert.ok(categoryOfKind(k), k);
});
test('the store keeps materials in the document: one undo step for the defaults, saved and loaded', () => {
  const app = createApp({ catalog });
  app.newRoom(12, 10);
  const wid = Object.keys(app.view.project.walls)[0];
  app.setMaterialDefaults({ wall: 'paint-sage', floor: 'oak' });
  app.setMaterialFor('wall', wid, 'brick-red');
  assert.equal(app.view.materials.defaults.wall, 'paint-sage');
  assert.equal(app.view.materials.overrides[`wall:${wid}`], 'brick-red');
  app.undo();
  assert.equal(app.view.materials.overrides[`wall:${wid}`], undefined);
  app.redo();
  const again = createApp({ catalog });
  again.load(app.save());
  assert.equal(again.view.materials.defaults.floor, 'oak');
  assert.equal(again.view.materials.overrides[`wall:${wid}`], 'brick-red');
  assert.throws(() => app.setMaterialFor('wall', wid, 'nope'), /Unknown material/);
});
test('the GLB carries each material: colour, roughness and metal', () => {
  const app = createApp({ catalog });
  app.newRoom(12, 10);
  app.addArch('roofs', {
    polygon: [
      { x: 0, y: 0 },
      { x: 12, y: 0 },
      { x: 12, y: 10 },
      { x: 0, y: 10 },
    ],
    type: 'hip',
  });
  app.setMaterialDefaults({ roof: 'metal-grey', wall: 'paint-white' });
  const { glb } = app.exportGlb();
  const json = JSON.parse(Buffer.from(glb.slice(20, 20 + glb.readUInt32LE(12))).toString());
  const metal = json.materials.find((m) => m.pbrMetallicRoughness.metallicFactor === 0.6);
  assert.ok(metal, 'metal roof');
  assert.equal(metal.pbrMetallicRoughness.roughnessFactor, 0.4);
  void buildGlb;
  void buildArchNodes;
});
