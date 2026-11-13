import test from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { defaultConfig } from '../app/catalogUi.js';
import { importCatalog } from '../src/catalog/catalog.js';

const km = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));
const room = () => { const app = createApp({ catalog: km }); app.newRoom(14, 10); return app; };

test('a wall cabinet can be hung lower or higher; its top moves with it', () => {
  const app = room(); const run = app.view.runs[0].id;
  app.place(run, 'WMC', { ...defaultConfig(km, 'WMC'), height: 45 }, 0);
  const id = app.view.runs[0].items[0].id;
  assert.equal(app.view.runs[0].items[0].top, 99);
  assert.ok(app.view.warnings.some((w) => /too tall/.test(w)));                          // 54 + 45 in an 8 ft wall
  app.setMount(run, id, 48);
  const it = app.view.runs[0].items[0];
  assert.deepEqual([it.bottom, it.top], [48, 93]);
  assert.equal(app.view.warnings.length, 0);
  assert.equal(app.history.labels.at(-1), 'Mount height');
  app.undo(); assert.equal(app.view.runs[0].items[0].bottom, 54);
});

test('floor cabinets stay on the floor; a wall cabinet cannot hang lower than 12 in or off the number line', () => {
  const app = room(); const run = app.view.runs[0].id;
  app.place(run, 'B1D', { ...defaultConfig(km, 'B1D'), width: 24 }, 0); app.place(run, 'WMC', defaultConfig(km, 'WMC'), 30);
  const [base, wall] = app.view.runs[0].items;
  assert.throws(() => app.setMount(run, base.id, 30), /Only wall cabinets/);
  assert.throws(() => app.setMount(run, wall.id, 6), /at least 12 in/);
  assert.throws(() => app.setMount(run, wall.id, NaN), /at least 12 in/);
  assert.throws(() => app.setMount(run, 'nope', 40), /No cabinet/);
  assert.equal(app.view.runs[0].items[1].bottom, 54);
});

test('hanging a cabinet into another one, or into a window, is refused and changes nothing', () => {
  const app = room(); const run = app.view.runs[0].id;
  app.place(run, 'W12', { ...defaultConfig(km, 'W12'), height: 30 }, 0);
  app.place(run, 'W18', { ...defaultConfig(km, 'W18'), height: 30 }, 12);
  const n = app.history.labels.length;
  app.setMount(run, app.view.runs[0].items[0].id, 60);                                   // beside, not in, the other: fine
  assert.equal(app.view.runs[0].items[0].bottom, 60);
  assert.equal(app.history.labels.length, n + 1);
  app.addOpening(app.view.runs[0].wallId, 'window', 4, 3, 0.75, 7);                      // a high window: 4 ft along, 3 ft wide, 9 in tall, sill at 7 ft (84 in), with a header left above it
  app.place(run, 'W18', { ...defaultConfig(km, 'W18'), height: 30 }, 60);                // 54 to 84: just under it
  assert.throws(() => app.setMount(run, app.view.runs[0].items.find((i) => i.u === 60).id, 60), /collides with opening/);      // 60 to 90 reaches into it
  assert.equal(app.view.runs[0].items.find((i) => i.u === 60).bottom, 54);
});

test('the crown follows the mount height', () => {
  const app = room(); const run = app.view.runs[0].id;
  app.place(run, 'WMC', defaultConfig(km, 'WMC'), 0); app.setTrim({ on: true, crown: { on: true } });
  assert.equal(app.view.trim.crown.boards[0].top, 54 + 36);
  app.setMount(run, app.view.runs[0].items[0].id, 50);
  assert.equal(app.view.trim.crown.boards[0].top, 86);
});
