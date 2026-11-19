import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { buildArchNodes } from '../src/arch/archMesh.js';
const catalog = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));

test('wall framing and foundation are in the view when switched on, with 3D meshes', () => {
  const app = createApp({ catalog });
  app.newRoom(20, 14);
  assert.equal(app.view.arch.wallFraming, null);
  assert.equal(app.view.arch.foundation, null);
  app.setWallFraming({ on: true });
  app.setFoundation({ on: true, type: 'stem' });
  assert.equal(app.view.arch.wallFraming.walls.length, 4);
  assert.ok(app.view.arch.wallFraming.totals.studs > 40);
  assert.ok(app.view.arch.foundation.quantities.totalYards > 5);
  const nodes = buildArchNodes(app.view.arch, { levels: app.view.project.levels });
  assert.equal(nodes.filter((n) => n.extras.kind === 'wallFraming').length, 4);
  for (const k of ['footing', 'stem', 'slab'])
    assert.ok(
      nodes.some((n) => n.extras.kind === k),
      k,
    );
  const stem = nodes.find((n) => n.extras.kind === 'stem'),
    z = stem.mesh.positions.filter((_, i) => i % 3 === 2);
  assert.equal(Math.max(...z), 0);
  assert.ok(Math.abs(Math.min(...z) + 24) < 1e-6);
  for (const n of nodes) {
    assert.ok(n.mesh.positions.every(Number.isFinite));
    assert.ok(n.mesh.indices.every((i) => i < n.mesh.positions.length / 3));
  }
});

test('an opening in a wall shows up in the framing; deleting it takes the header away; undo and save keep the settings', () => {
  const app = createApp({ catalog });
  app.newRoom(20, 14);
  app.setWallFraming({ on: true, size: '2x6', spacing: 24 });
  const wid = Object.keys(app.view.project.walls)[0];
  app.addOpening(wid, 'window', 3, 3, 4, 3);
  const f = () => app.view.arch.wallFraming.walls.find((w) => w.wall.id === wid);
  assert.ok(f().pieces.some((p) => p.kind === 'header'));
  app.removeOpening(Object.keys(app.view.project.openings)[0]);
  assert.ok(!f().pieces.some((p) => p.kind === 'header'));
  app.undo();
  assert.ok(f().pieces.some((p) => p.kind === 'header'));
  const again = createApp({ catalog });
  again.load(app.save());
  assert.equal(again.arch.wallFraming.size, '2x6');
  assert.equal(again.arch.wallFraming.spacing, 24);
  assert.ok(again.view.arch.wallFraming);
});

test('foundation problems reach Checks, and the foundation is under the ground level only', () => {
  const app = createApp({ catalog });
  app.newRoom(20, 14);
  app.addLevel({ name: 'Upper', copyWalls: true });
  app.setFoundation({ on: true, frostDepth: 60 });
  assert.ok(app.view.warnings.some((w) => /Foundation: .*frost depth/.test(w)));
  assert.ok(Math.abs(app.view.arch.foundation.quantities.exteriorLength - 68) < 1e-6, 'the ground floor only: 2 x (20 + 14)');
});
