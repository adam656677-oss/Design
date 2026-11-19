import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog, findProduct } from '../src/catalog/catalog.js';

const handed = () => {
  const c = JSON.parse(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
  c.options.hand = { L: { name: 'Left' }, R: { name: 'Right' } };
  findProduct(c, 'BB-BLIND').options.hand = ['L', 'R'];
  findProduct(c, 'BD-DIAG').options.hand = ['L', 'R']; // a hinge side, free to choose
  return importCatalog(JSON.stringify(c));
};
const blind = (w = 36, hand) => ({
  width: w,
  height: 34.5,
  depth: 24,
  options: { doorStyle: 'shaker', finish: 'white', hardware: 'none', ...(hand ? { hand } : {}) },
});
const room = () => {
  const app = createApp({ catalog: handed() });
  app.newRoom(12, 10);
  return app;
};

test('a blind corner gets its hand from the corner: R at the start of a wall, L at the end', () => {
  const app = room();
  const run = app.view.runs[0];
  app.placeCorner(run.id, 'BB-BLIND', blind(), 'start');
  assert.equal(app.view.runs[0].items[0].snapshot.options.hand, 'R');
  app.placeCorner(run.id, 'BB-BLIND', blind(), 'end');
  assert.equal(app.view.runs[0].items[1].snapshot.options.hand, 'L');
});

test('a hand that points away from the corner is refused, with what to use instead', () => {
  const app = room();
  const run = app.view.runs[0];
  assert.throws(() => app.placeCorner(run.id, 'BB-BLIND', blind(36, 'L'), 'start'), /blind side must face the corner \(use R at the start/);
  assert.throws(() => app.placeCorner(run.id, 'BB-BLIND', blind(36, 'R'), 'end'), /use L at the end/);
  assert.equal(app.view.runs[0].items.length, 0);
});

test('with no end named, a given hand picks the corner it fits', () => {
  const app = room();
  const run = app.view.runs[0];
  app.placeCorner(run.id, 'BB-BLIND', blind(36, 'L'));
  const it = app.view.runs[0].items[0];
  assert.equal(it.u + it.width, app.view.runs[0].lengthIn);
});

test('a non-blind corner keeps whatever hinge side the user chose', () => {
  const app = room();
  const run = app.view.runs[0];
  app.placeCorner(run.id, 'BD-DIAG', { width: 36, height: 34.5, depth: 36, options: { doorStyle: 'shaker', finish: 'white', hand: 'L' } }, 'start');
  assert.equal(app.view.runs[0].items[0].snapshot.options.hand, 'L');
});

test('dragging a blind corner to the other end flags that its blind side now faces away', () => {
  const app = room();
  const run = app.view.runs[0];
  app.placeCorner(run.id, 'BB-BLIND', blind(), 'start');
  assert.equal(app.view.warnings.length, 0);
  const it = app.view.runs[0].items[0];
  app.move(run.id, it.id, app.view.runs[0].lengthIn - it.width);
  assert.ok(
    app.view.warnings.some((w) => /blind side faces away from the corner/.test(w)),
    app.view.warnings.join('|'),
  );
  app.move(run.id, it.id, 0);
  assert.equal(app.view.warnings.length, 0);
});

test('a blind corner in the middle of a wall raises no hand warning', () => {
  const app = room();
  const run = app.view.runs[0];
  app.place(run.id, 'BB-BLIND', blind(36, 'R'), 40);
  assert.equal(app.view.warnings.length, 0);
});
