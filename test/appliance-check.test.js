import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { defaultConfig } from '../app/catalogUi.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { cutOutRange } from '../src/cabinets/applianceCheck.js';

const km = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));
const room = () => {
  const app = createApp({ catalog: km });
  app.newRoom(14, 10);
  return app;
};

test('an oven cabinet knows its printed cut-out range; a cabinet with no table has none', () => {
  const app = room();
  const run = app.view.runs[0].id;
  app.place(run, 'OC3S', { ...defaultConfig(km, 'OC3S'), width: 27 }, 0);
  app.place(run, 'OC3D', defaultConfig(km, 'OC3D'), 30);
  const [single, double] = app.view.runs[0].items;
  assert.deepEqual(cutOutRange(single), { minWidth: 21, maxWidth: 25, minHeight: 21, maxHeight: 33.8125 });
  assert.equal(cutOutRange(double), null);
});

test("a microwave cabinet's range depends on its width and height", () => {
  const app = room();
  const run = app.view.runs[0].id;
  app.place(run, 'WMCE', { ...defaultConfig(km, 'WMCE'), width: 30, height: 36 }, 0);
  assert.deepEqual(cutOutRange(app.view.runs[0].items[0]), { minWidth: 19, maxWidth: 28, minHeight: 16, maxHeight: 22.5 });
});

test('an appliance that fits raises nothing; one too wide or too tall is a check saying which; clearing it removes the check', () => {
  const app = room();
  const run = app.view.runs[0].id;
  app.place(run, 'OC3S', { ...defaultConfig(km, 'OC3S'), width: 27 }, 0);
  const id = app.view.runs[0].items[0].id;
  app.setAppliance(run, id, { width: 24, height: 28 });
  assert.deepEqual(app.view.warnings, []);
  assert.equal(app.history.labels.at(-1), 'Appliance size');
  app.setAppliance(run, id, { width: 26, height: 28 });
  assert.deepEqual(app.view.warnings, ['OC272484S (wall 1): the appliance does not fit the cut-out, width 26" is outside 21" to 25"']);
  app.setAppliance(run, id, { width: 30, height: 40 });
  assert.match(app.view.warnings[0], /width 30" is outside 21" to 25" and height 40" is outside 21" to 33 13\/16"/);
  app.setAppliance(run, id, null);
  assert.deepEqual(app.view.warnings, []);
  assert.equal(app.history.labels.at(-1), 'Clear appliance size');
  assert.equal(app.view.runs[0].items[0].applianceSize, undefined);
});

test('bad sizes and cabinets with no cut-out are refused; the size is saved with the project', () => {
  const app = room();
  const run = app.view.runs[0].id;
  app.place(run, 'OC3S', { ...defaultConfig(km, 'OC3S'), width: 24 }, 0);
  app.place(run, 'B1D', { ...defaultConfig(km, 'B1D'), width: 24 }, 30);
  const [oven, base] = app.view.runs[0].items;
  assert.throws(() => app.setAppliance(run, oven.id, { width: 0, height: 20 }), /positive/);
  assert.throws(() => app.setAppliance(run, oven.id, { width: NaN, height: 20 }), /positive/);
  assert.throws(() => app.setAppliance(run, base.id, { width: 20, height: 20 }), /no appliance cut-out/);
  app.setAppliance(run, oven.id, { width: 21.5, height: 25 });
  const b = createApp({ catalog: km });
  b.load(app.save());
  assert.deepEqual(b.view.runs[0].items[0].applianceSize, { width: 21.5, height: 25 });
});
