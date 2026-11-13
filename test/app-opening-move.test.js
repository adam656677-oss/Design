import test from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { defaultConfig } from '../app/catalogUi.js';
import { importCatalog } from '../src/catalog/catalog.js';

const km = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));
const room = () => { const app = createApp({ catalog: km }); app.newRoom(14, 10); return app; };
const only = (app) => Object.values(app.view.project.openings)[0];

test('a door slides along its wall as one undoable step', () => {
  const app = room(); const wall = app.view.runs[1].wallId;
  app.addOpening(wall, 'door', 2, 3, 6.8, 0); const id = only(app).id;
  app.moveOpening(id, 4.5);
  assert.equal(only(app).offset, 4.5); assert.equal(app.history.labels.at(-1), 'Move opening');
  app.undo(); assert.equal(only(app).offset, 2);
});

test('it cannot leave the wall or overlap another opening', () => {
  const app = room(); const wall = app.view.runs[1].wallId;
  app.addOpening(wall, 'door', 1, 3, 6.8, 0); app.addOpening(wall, 'window', 6, 3, 3, 3);
  const [door, win] = Object.values(app.view.project.openings), n = app.history.labels.length;
  assert.throws(() => app.moveOpening(door.id, -0.5), /off the wall/);
  assert.throws(() => app.moveOpening(door.id, 100), /off the wall/);
  assert.throws(() => app.moveOpening(door.id, 5), /overlap/);                    // 5 to 8 against the window at 6 to 9
  assert.throws(() => app.moveOpening(door.id, NaN), /number/);
  assert.throws(() => app.moveOpening('nope', 1), /No opening/);
  assert.equal(app.history.labels.length, n); assert.equal(app.view.project.openings[door.id].offset, 1);
  app.moveOpening(door.id, 3);                                                    // 3 to 6: touching, not overlapping
  assert.equal(app.view.project.openings[door.id].offset, 3); void win;
});

test('it cannot be slid in front of a cabinet that would then block it', () => {
  const app = room(); const run = app.view.runs[1]; const wall = run.wallId;
  app.addOpening(wall, 'window', 6, 3, 3, 3);                                     // 36 in to 72 in up, 72 to 108 in along
  app.place(run.id, 'W12', { ...defaultConfig(km, 'W12'), height: 30 }, 12);      // 54 to 84 in up: clear of the window where it is
  const op = only(app).id;
  assert.throws(() => app.moveOpening(op, 0.5), /collides with opening|overlap/i);
  assert.equal(only(app).offset, 6);
});
