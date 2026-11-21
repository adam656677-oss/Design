// Kept measurements: dimensions that stay on a wall, door, window or furniture piece and follow it when it moves.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { measureDims } from '../src/core/measure.js';
import { normalizeAnnotation } from '../src/arch/annotations.js';

const catalog = importCatalog(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
const close = (a, b, e = 1e-3) => Math.abs(a - b) < e;
function room() {
  const app = createApp({ catalog });
  app.newRoom(20, 14);
  const walls = () => Object.values(app.view.project.walls);
  const south = walls().find((w) => Math.abs(w.start.y) < 1e-9 && Math.abs(w.end.y) < 1e-9);
  const measures = () => app.view.arch.annotations.filter((a) => a.annotation.kind === 'measure');
  return { app, south, measures };
}

test('a wall: its length and the face-to-face distance to the wall across the room', () => {
  const { app, south, measures } = room();
  const [id] = app.keepMeasurements({ type: 'wall', id: south.id });
  assert.ok(id);
  const m = measures()[0];
  const byRole = Object.fromEntries(m.dims.map((d) => [d.role, d.length]));
  assert.ok(close(byRole.length, 20));
  const t = south.thickness;
  assert.ok(close(byRole['to wall left'], 14 - t), 'gap between the wall faces');
  assert.equal(m.ok, true);
});

test('the measurements follow the wall when it moves, and keeping them again does not double them', () => {
  const { app, south, measures } = room();
  app.keepMeasurements({ type: 'wall', id: south.id });
  app.keepMeasurements([{ type: 'wall', id: south.id }]);
  assert.equal(measures().length, 1);
  app.moveWall(south.id, -2, { along: 'left' }); // outward: the room gets 2 ft deeper
  const d = measures()[0].dims.find((x) => x.role === 'to wall left');
  assert.ok(close(d.length, 16 - south.thickness));
  assert.ok(close(d.a.y, -2 + south.thickness / 2), 'drawn from the wall where it is now');
});

test('furniture: width, depth and the distance from each side to the walls; it follows a move', () => {
  const { app, measures } = room();
  const fid = app.addArch('furniture', { template: 'table', x: 4, y: 3 });
  app.keepMeasurements({ type: 'furniture', id: fid });
  const f = app.view.arch.furniture.find((x) => x.piece.id === fid);
  const roles = (m) => Object.fromEntries(m.dims.map((d) => [d.role, d.length]));
  let r = roles(measures()[0]);
  const t = 0.375 / 2;
  assert.ok(close(r.width, f.footprint[1].x - f.footprint[0].x));
  assert.ok(close(r['front to wall'], 3 - t), 'front edge (y=3) to the south wall face');
  assert.ok(close(r['left to wall'], 4 - t));
  app.updateArch('furniture', fid, { x: 6 });
  r = roles(measures()[0]);
  assert.ok(close(r['left to wall'], 6 - t), 'the measurement moved with the table');
});

test('a door: its width and its distance from each end of the wall', () => {
  const { app, south, measures } = room();
  app.addOpening(south.id, 'door', 3, 3, 6.67);
  const op = Object.values(app.view.project.openings)[0];
  app.keepMeasurements({ type: 'opening', id: op.id });
  const r = Object.fromEntries(measures()[0].dims.map((d) => [d.role, d.length]));
  assert.ok(close(r.width, 3) && close(r['from start'], 3) && close(r['from end'], 14));
});

test('deleting the item deletes its measurements; clearMeasurements removes them; undo brings them back', () => {
  const { app, south, measures } = room();
  const fid = app.addArch('furniture', { template: 'table', x: 4, y: 3 });
  app.keepMeasurements([
    { type: 'wall', id: south.id },
    { type: 'furniture', id: fid },
  ]);
  assert.equal(measures().length, 2);
  assert.deepEqual(
    app.measuredItems().map((t) => t.type),
    ['wall', 'furniture'],
  );
  app.removeArch('furniture', fid);
  assert.equal(measures().length, 1);
  app.clearMeasurements({ type: 'wall', id: south.id });
  assert.equal(measures().length, 0);
  app.undo();
  assert.equal(measures().length, 1);
  app.removeWalls(south.id);
  assert.equal(measures().length, 0);
  assert.throws(() => app.keepMeasurements({ type: 'wall', id: 'nope' }), /No wall/);
});

test('measureDims on its own: a gone item reports not ok; the annotation keeps only a valid target', () => {
  assert.equal(measureDims({ type: 'wall', id: 'x' }, {}).ok, false);
  assert.equal(normalizeAnnotation({ kind: 'measure', target: { type: 'roof', id: 'r' } }).target, null);
  assert.deepEqual(normalizeAnnotation({ kind: 'measure', target: { type: 'wall', id: 'w1' } }).target, { type: 'wall', id: 'w1' });
  assert.equal(normalizeAnnotation({ kind: 'text', target: { type: 'wall', id: 'w1' } }).target, null);
});
