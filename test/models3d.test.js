// Imported 3D models (GLB or OBJ) for furniture and plants: kept with the piece, drawn in 3D stretched to its size.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { buildArchNodes } from '../src/arch/archMesh.js';
import { parseObj, fitModel, cleanModel } from '../src/core/modelImport.js';
import { planFurniture } from '../src/furniture/furniture.js';
const catalog = importCatalog(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));

// a 1 x 1 x 1 m cube as OBJ
const cubeObj = `v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nv 0 0 1\nv 1 0 1\nv 1 1 1\nv 0 1 1\nf 1 2 3 4\nf 5 6 7 8\nf 1 2 6 5\nf 2 3 7 6\nf 3 4 8 7\nf 4 1 5 8\n`;
const model = () => ({ ...fitModel(parseObj(cubeObj), { unit: 'm', up: 'y' }), name: 'cube.obj' });

test('a bad model is refused; a good one is kept', () => {
  assert.equal(cleanModel({ positions: [0, 0], indices: [0], w: 1, d: 1, h: 1 }), null);
  assert.equal(cleanModel({ positions: [0, 0, 0], indices: [0, 0, 5], w: 1, d: 1, h: 1 }), null);
  assert.ok(cleanModel(model()));
});

test('a furniture piece with a model has no parts or cut list and draws the model at its size', () => {
  const app = createApp({ catalog });
  const id = app.addArch('furniture', { template: 'table', x: 0, y: 0 });
  const m = model();
  app.updateArch('furniture', id, { model3d: m, w: m.w * 12, d: m.d * 12, h: m.h * 12 });
  const fp = app.view.arch.furniture.find((x) => x.piece.id === id);
  assert.equal(fp.parts.length, 0);
  assert.match(fp.notes.join(' '), /maker's 3D model \(cube.obj\)/);
  assert.equal(planFurniture(fp.piece).bounds.w, Math.round(m.w * 12 * 100) / 100);
  const nodes = buildArchNodes(app.view.arch, { levels: app.view.project.levels }).filter((n) => n.extras?.kind === 'furniture' && n.extras.id === id);
  assert.equal(nodes.length, 1);
  // 8 corners of the cube, stretched to about 39.4 in (1 m)
  const zs = [];
  for (let i = 2; i < nodes[0].mesh.positions.length; i += 3) zs.push(nodes[0].mesh.positions[i]);
  assert.ok(Math.abs(Math.max(...zs) - 39.37) < 0.1);
  // it survives save and load
  const b = createApp({ catalog });
  b.load(app.save());
  assert.ok(b.arch.furniture[id].model3d);
});

test('a plant with a model is drawn stretched to its spread and height', () => {
  const app = createApp({ catalog });
  const id = app.addArch('plants', { species: 'red-maple', x: 10, y: 10 });
  app.updateArch('plants', id, { model3d: model() });
  const pp = app.view.arch.plants.find((x) => x.plant.id === id);
  const n = buildArchNodes(app.view.arch, { levels: app.view.project.levels }).find((x) => x.extras?.kind === 'plant' && x.extras.id === id);
  const zs = [];
  for (let i = 2; i < n.mesh.positions.length; i += 3) zs.push(n.mesh.positions[i]);
  assert.ok(Math.abs(Math.max(...zs) - pp.now.height * 12) < 1e-6);
});
