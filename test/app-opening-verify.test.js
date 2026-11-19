// Doors and windows put on a wall traced over a photo are flagged until they are measured.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';

const catalog = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));
const traced = () => {
  const app = createApp({ catalog });
  app.addWalls([{ start: { x: 0, y: 0 }, end: { x: 12, y: 0 } }], { fromPhoto: true });
  return app;
};
const wallOf = (app) => Object.keys(app.view.project.walls)[0];
const opOf = (app) => Object.values(app.view.project.openings)[0];

test('an opening on a photo-traced wall is unverified and raises a check', () => {
  const app = traced();
  app.addOpening(wallOf(app), 'door', 2);
  assert.equal(opOf(app).verified, false);
  assert.equal(opOf(app).source, 'photo');
  assert.equal(app.view.unverifiedOpenings.length, 1);
  assert.ok(app.view.warnings.some((w) => /door .* placed over a photo/.test(w)));
});
test('an opening on a measured wall is not flagged', () => {
  const app = createApp({ catalog });
  app.newRoom(12, 10);
  app.addOpening(Object.keys(app.view.project.walls)[0], 'window', 2);
  assert.equal(opOf(app).verified, undefined);
  assert.equal(app.view.unverifiedOpenings.length, 0);
});
test('typing a measured size confirms the opening, and so does the Confirm action', () => {
  const app = traced();
  const w = wallOf(app);
  app.addOpening(w, 'door', 2);
  app.addOpening(w, 'window', 6);
  const [d, win] = Object.values(app.view.project.openings);
  app.resizeOpening(d.id, { width: 2.75 });
  assert.equal(app.view.project.openings[d.id].verified, true);
  assert.equal(app.view.project.openings[d.id].width, 2.75);
  assert.equal(app.view.unverifiedOpenings.length, 1);
  app.confirmOpening(win.id);
  assert.equal(app.view.unverifiedOpenings.length, 0);
  app.undo();
  assert.equal(app.view.unverifiedOpenings.length, 1);
});
test('confirming the wall does not confirm its openings; a resize that does not fit is refused', () => {
  const app = traced();
  const w = wallOf(app);
  app.addOpening(w, 'door', 2);
  app.confirmWall(w);
  assert.equal(app.view.unverified.length, 0);
  assert.equal(app.view.unverifiedOpenings.length, 1);
  const id = opOf(app).id;
  assert.throws(() => app.resizeOpening(id, { width: 20 }), /fit/);
  assert.throws(() => app.resizeOpening(id, { width: -1 }), /positive/);
});
test('the flag survives save and load', () => {
  const app = traced();
  app.addOpening(wallOf(app), 'door', 2);
  const other = createApp({ catalog });
  other.load(app.save());
  assert.equal(other.view.unverifiedOpenings.length, 1);
});
