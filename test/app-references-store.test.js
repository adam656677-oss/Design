import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { imageToPlan } from '../src/core/references.js';

const catalog = importCatalog(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const photo = (o = {}) => ({ name: 'Kitchen.jpg', dataUrl: PNG, widthPx: 1200, heightPx: 800, ...o });
const app0 = () => createApp({ catalog });

test('a photo is added in the middle of the walls, uncalibrated, as one undoable step', () => {
  const app = app0();
  app.newRoom(12, 10);
  const id = app.addReference(photo());
  const r = app.references[0];
  assert.equal(r.id, id);
  assert.equal(r.dataUrl, PNG);
  assert.equal(r.calibration, null);
  assert.deepEqual([r.cx, r.cy], [6, 5]);
  assert.equal(app.history.labels.at(-1), 'Add photo');
  app.undo();
  assert.equal(app.references.length, 0);
  app.redo();
  assert.equal(app.references[0].dataUrl, PNG); // the picture comes back with it
});

test('the picture is not copied into every step of the history', () => {
  const app = app0();
  app.newRoom(12, 10);
  app.addReference(photo());
  for (let i = 0; i < 5; i++) app.updateReference(app.references[0].id, { opacity: 0.3 + i / 20 });
  const doc = JSON.parse(app.save());
  assert.equal(doc.references[0].dataUrl, PNG); // saved with the project ...
  assert.equal(Object.hasOwn(app.history, 'images'), false);
  assert.ok(app.references.every((r) => r.dataUrl === PNG));
});

test('calibrating sets the scale from two points and a distance; it is undoable and recorded', () => {
  const app = app0();
  app.newRoom(12, 10);
  const id = app.addReference(photo());
  const r0 = app.references[0];
  const a = imageToPlan(r0, { x: 0, y: 400 }),
    b = imageToPlan(r0, { x: 1200, y: 400 });
  app.calibrateReference(id, a, b, 24);
  const r = app.references[0];
  assert.ok(Math.abs(r.feetPerPixel * 1200 - 24) < 1e-9);
  assert.equal(r.calibration.distanceFt, 24);
  assert.equal(app.history.labels.at(-1), 'Calibrate photo');
  assert.throws(() => app.calibrateReference(id, a, a, 5), /Invalid calibration/);
  app.undo();
  assert.equal(app.references[0].calibration, null);
});

test('settings change; a locked photo cannot be moved, turned, scaled or calibrated, but can still be hidden', () => {
  const app = app0();
  app.newRoom(12, 10);
  const id = app.addReference(photo());
  app.updateReference(id, { opacity: 0.8, rotation: 3, cx: 2, name: 'Plan' });
  assert.deepEqual([app.references[0].opacity, app.references[0].rotation, app.references[0].cx, app.references[0].name], [0.8, 3, 2, 'Plan']);
  app.updateReference(id, { locked: true });
  assert.throws(() => app.updateReference(id, { rotation: 5 }), /locked/);
  assert.throws(() => app.calibrateReference(id, { x: 0, y: 0 }, { x: 1, y: 0 }, 5), /locked/);
  app.updateReference(id, { visible: false, opacity: 0.2 });
  assert.equal(app.references[0].visible, false);
  assert.throws(() => app.updateReference(id, { opacity: 5 }), /Opacity/);
  assert.throws(() => app.updateReference('nope', { opacity: 0.5 }), /No photo/);
});

test('removing a photo, the limit on how many, and a refused photo adds no step', () => {
  const app = app0();
  app.newRoom(12, 10);
  const ids = [1, 2, 3, 4].map(() => app.addReference(photo()));
  assert.throws(() => app.addReference(photo()), /at most 4/);
  const n = app.history.labels.length;
  assert.throws(() => createApp({ catalog }).addReference(photo({ dataUrl: 'http://example.com/x.png' })), /PNG, JPEG or WebP/);
  app.removeReference(ids[0]);
  assert.equal(app.references.length, 3);
  assert.equal(app.history.labels.length, n + 1);
  app.undo();
  assert.equal(app.references.length, 4);
});

test('save and load keep the photos and their calibration', () => {
  const app = app0();
  app.newRoom(12, 10);
  const id = app.addReference(photo());
  app.calibrateReference(id, { x: 5, y: 5 }, { x: 8, y: 5 }, 9);
  const b = app0();
  b.load(app.save());
  assert.equal(b.references.length, 1);
  assert.equal(b.references[0].dataUrl, PNG);
  assert.equal(b.references[0].calibration.distanceFt, 9);
  assert.equal(b.references[0].feetPerPixel, app.references[0].feetPerPixel);
  const old = JSON.parse(app.save());
  delete old.references;
  const c = app0();
  c.load(JSON.stringify(old));
  assert.deepEqual(c.references, []);
  assert.throws(() => c.load(JSON.stringify({ ...JSON.parse(app.save()), references: [{ id: 'x' }] })), /PNG|photo|scale|pixels/i);
});

test('walls traced over a photo are flagged until measured; typing the length or confirming clears the flag', () => {
  const app = app0();
  app.addWalls(
    [
      { start: { x: 0, y: 0 }, end: { x: 10, y: 0 } },
      { start: { x: 10, y: 0 }, end: { x: 10, y: 8 } },
      { start: { x: 10, y: 8 }, end: { x: 0, y: 8 } },
      { start: { x: 0, y: 8 }, end: { x: 0, y: 0 } },
    ],
    { fromPhoto: true },
  );
  assert.equal(app.view.unverified.length, 4);
  assert.equal(app.view.warnings.filter((w) => /traced from a photo/.test(w)).length, 4);
  assert.match(app.view.warnings[0], /A wall 10'.* long was traced from a photo/);
  const [first, second] = Object.keys(app.view.project.walls);
  app.resizeWall(first, 10.25); // measured: 10 ft 3 in
  assert.equal(app.view.unverified.length, 3);
  app.confirmWall(second);
  assert.equal(app.view.unverified.length, 2);
  assert.equal(app.history.labels.at(-1), 'Confirm wall measurement');
  const b = app0();
  b.load(app.save());
  assert.equal(b.view.unverified.length, 2);
  app.undo();
  assert.equal(app.view.unverified.length, 3);
});

test('walls drawn the ordinary way are never flagged', () => {
  const app = app0();
  app.newRoom(12, 10);
  app.addWalls([{ start: { x: 20, y: 0 }, end: { x: 30, y: 0 } }]);
  assert.equal(app.view.unverified.length, 0);
  assert.ok(!app.view.warnings.some((w) => /photo/.test(w)));
});
