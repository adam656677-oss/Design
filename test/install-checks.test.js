// Rules the Spec Book prints for wall hoods (between two cabinets or a wall) and top hinge cabinets (not against the ceiling).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog, validateCatalog } from '../src/catalog/catalog.js';
import { defaultConfig } from '../app/catalogUi.js';

const km = importCatalog(readFileSync(new URL('../data/kraftmaid-2022-23-slice.json', import.meta.url), 'utf8'));
const room = () => {
  const app = createApp({ catalog: km });
  app.newRoom(20, 14);
  return app;
};
const checks = (app, re) => app.view.warnings.filter((w) => re.test(w));
const put = (app, run, sku, width, u, height) => app.place(run.id, sku, { ...defaultConfig(km, sku), width, ...(height ? { height } : {}) }, u);

test('the catalog carries the rules and refuses an unknown one', () => {
  assert.deepEqual(km.products.find((p) => p.sku === 'WHB-18').install, { support: 'between' });
  assert.deepEqual(km.products.find((p) => p.sku === 'WTHG18').install, { notAtCeiling: true });
  const bad = structuredClone(km);
  bad.products[0].install = { support: 'floating', flies: true };
  assert.equal(validateCatalog(bad).filter((p) => /install/.test(p)).length, 2);
});
test('a hood in the middle of a wall with open ends needs support; wall cabinets or a wall at the ends clear it', () => {
  const app = room();
  const run = app.view.runs[0];
  const len = run.lengthIn;
  put(app, run, 'WHB-18', 30, 60, 30);
  assert.equal(checks(app, /must stand between/).length, 1);
  assert.match(checks(app, /must stand between/)[0], /left and right end is open/);
  put(app, run, 'W12', 12, 48);
  assert.match(checks(app, /must stand between/)[0], /its right end is open/);
  put(app, app.view.runs[0], 'W12', 12, 90);
  assert.equal(checks(app, /must stand between/).length, 0);
  assert.ok(len > 100);
});
test('a hood flush against the wall at one end and a cabinet at the other is fine', () => {
  const app = room();
  const run = app.view.runs[0];
  put(app, run, 'WHB-18', 30, 0, 30);
  put(app, app.view.runs[0], 'W12', 12, 30, 30);
  assert.equal(checks(app, /must stand between/).length, 0);
});
test('a top hinge cabinet that reaches the ceiling is a check; one below it is not', () => {
  const app = room();
  const run = app.view.runs[0];
  put(app, run, 'WTHG24', 30, 0);
  const id = app.view.runs[0].items[0].id;
  assert.equal(checks(app, /directly against the ceiling/).length, 0, 'the default mount leaves a gap');
  app.setMount(run.id, id, 96 - 23.5);
  assert.equal(checks(app, /directly against the ceiling/).length, 1);
  assert.match(checks(app, /directly against the ceiling/)[0], /WTHG3024/);
  app.setMount(run.id, id, 54);
  assert.equal(checks(app, /directly against the ceiling/).length, 0);
});
