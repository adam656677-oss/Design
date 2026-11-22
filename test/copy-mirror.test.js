// Copy, mirror and repeated copies of walls (with their doors and windows), furniture and other drawn objects.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
const catalog = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));

test('a room copied twice 20 ft apart brings its door; undo takes the copies back', () => {
  const app = createApp({ catalog });
  app.newRoom(14, 10);
  const ids = Object.keys(app.view.project.walls);
  const w0 = app.view.project.walls[ids[0]];
  app.addOpening(ids[0], 'door', 2, 3, 6.75);
  const made = app.copyGroup({ walls: ids }, { dx: 20, dy: 0, count: 2 });
  assert.equal(made.walls.length, 8);
  assert.equal(Object.keys(app.view.project.walls).length, 12);
  assert.equal(Object.values(app.view.project.openings).length, 3);
  const last = app.view.project.walls[made.walls[4]];
  assert.equal(last.start.x, w0.start.x + 40);
  assert.equal(app.view.rooms.length, 3);
  app.undo();
  assert.equal(Object.keys(app.view.project.walls).length, 4);
});

test('mirror in place flips the group about its centre; a furniture piece keeps facing across the flip', () => {
  const app = createApp({ catalog });
  const a = app.addArch('furniture', { template: 'sofa', x: 2, y: 0, rotation: 30 });
  const b = app.addArch('furniture', { template: 'table', x: 10, y: 4, rotation: 0 });
  app.copyGroup({ furniture: [a, b] }, { mirror: 'x', inPlace: true });
  const A = app.arch.furniture[a],
    B = app.arch.furniture[b];
  // the group runs from x 2 to 10: centre 6
  assert.equal(A.x, 10);
  assert.equal(B.x, 2);
  assert.equal(A.rotation, -30);
  assert.equal(Object.keys(app.arch.furniture).length, 2);
});

test('outline and rectangle objects copy too, and missing ones are refused', () => {
  const app = createApp({ catalog });
  const bed = app.addArch('beds', {
    name: 'Front bed',
    points: [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 3 },
    ],
  });
  const made = app.copyGroup({ arch: [{ kind: 'beds', id: bed }] }, { dx: 0, dy: 10, count: 3 });
  assert.equal(made.arch.length, 3);
  assert.deepEqual(app.arch.beds[made.arch[2].id].points[2], { x: 4, y: 33 });
  assert.throws(() => app.copyGroup({ arch: [{ kind: 'beds', id: 'gone' }] }, { dx: 1 }), /not there any more/);
  assert.throws(() => app.copyGroup({}, { dx: 1 }), /Select something/);
});
