import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';

const raw = () => JSON.parse(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
const catalog = importCatalog(JSON.stringify(raw()));
const std = (w) => ({ width: w, height: 34.5, depth: 24, options: { doorStyle: 'shaker', finish: 'white', hardware: 'none' } });
const room = (cat = catalog) => {
  const app = createApp({ catalog: cat });
  app.newRoom(12, 10);
  return app;
};

test('countertops are off by default and the view says so', () => {
  const app = room();
  app.place(app.view.runs[0].id, 'B-STD', std(24), 0);
  assert.equal(app.view.surfaces, null);
  assert.equal(app.surfaceSettings.on, false);
});

test('turning countertops on adds them to the view, as one undoable step', () => {
  const app = room();
  app.place(app.view.runs[0].id, 'B-STD', std(24), 0);
  app.setSurfaces({ on: true });
  assert.equal(app.view.surfaces.tops.length, 1);
  assert.equal(app.history.labels.at(-1), 'Countertops on');
  app.undo();
  assert.equal(app.view.surfaces, null);
  app.redo();
  assert.equal(app.view.surfaces.tops.length, 1);
  app.setSurfaces({ on: false });
  assert.equal(app.history.labels.at(-1), 'Countertops off');
  assert.equal(app.view.surfaces, null);
});

test('the tops follow the cabinets: adding and moving a cabinet changes them', () => {
  const app = room();
  const run = app.view.runs[0];
  app.setSurfaces({ on: true });
  assert.equal(app.view.surfaces.tops.length, 0);
  app.place(run.id, 'B-STD', std(24), 0);
  const first = app.view.surfaces.totals.countertopAreaSqFt;
  app.place(run.id, 'B-STD', std(24), 24);
  assert.ok(app.view.surfaces.totals.countertopAreaSqFt > first);
  app.move(run.id, app.view.runs[0].items[1].id, 60);
  assert.equal(app.view.surfaces.tops.length, 2); // a gap now splits the top
});

test('settings are validated and merged; a refused change adds no step', () => {
  const app = room();
  app.setSurfaces({ on: true, material: 'Granite', pricePerSqFtCents: 7200, frontOverhang: 1.25, backsplash: { style: 'full' } });
  const s = app.surfaceSettings;
  assert.equal(s.material, 'Granite');
  assert.equal(s.pricePerSqFtCents, 7200);
  assert.equal(s.backsplash.style, 'full');
  assert.equal(s.backsplash.height, 4);
  const steps = app.history.labels.length;
  assert.throws(() => app.setSurfaces({ frontOverhang: -2 }), /overhang/i);
  assert.throws(() => app.setSurfaces({ backsplash: { style: 'huge' } }), /backsplash style/i);
  assert.equal(app.history.labels.length, steps);
  assert.equal(app.surfaceSettings.frontOverhang, 1.25);
  app.setSurfaces({ backsplash: { height: 6 } });
  assert.equal(app.surfaceSettings.backsplash.style, 'full');
  assert.equal(app.surfaceSettings.backsplash.height, 6); // nested merge
  assert.equal(app.history.labels.at(-1), 'Countertop settings');
});

test('save and open keep the settings; a file from before countertops opens with the defaults', () => {
  const app = room();
  app.place(app.view.runs[0].id, 'B-STD', std(36), 0);
  app.setSurfaces({ on: true, material: 'Quartz', pricePerSqFtCents: 8000 });
  const other = createApp({ catalog });
  other.load(app.save());
  assert.equal(other.surfaceSettings.material, 'Quartz');
  assert.equal(other.view.surfaces.totals.countertopCents, app.view.surfaces.totals.countertopCents);
  const old = JSON.parse(app.save());
  delete old.surfaces;
  const legacy = createApp({ catalog });
  legacy.load(JSON.stringify(old));
  assert.equal(legacy.surfaceSettings.on, false);
  assert.equal(legacy.view.surfaces, null);
});

test('countertop problems show up in the checks, named for the countertop', () => {
  const c = raw();
  c.products.find((p) => p.sku === 'B-STD').sink = { bowls: 1, byWidth: { 9: { opening: { width: 8, depth: 16 } } } };
  const app = createApp({ catalog: importCatalog(JSON.stringify(c)) });
  app.newRoom(12, 10);
  app.place(app.view.runs[0].id, 'B-STD', std(9), 40);
  assert.equal(app.view.warnings.length, 0); // off: nothing to check
  app.setSurfaces({ on: true });
  assert.ok(
    app.view.warnings.some((w) => /^Countertop: Wall 1: sink at 40.5" is within 3" of the countertop end/.test(w)),
    app.view.warnings.join('|'),
  );
});

test('the surfaces exist for the GLB export: nodes for each top and backsplash', () => {
  const app = room();
  app.place(app.view.runs[0].id, 'B-STD', std(36), 0);
  const plain = app.exportGlb();
  assert.equal(plain.counts.countertops ?? 0, 0);
  app.setSurfaces({ on: true });
  const r = app.exportGlb();
  assert.equal(r.counts.countertops, 1);
  assert.equal(r.counts.backsplashes, 1);
  assert.ok(r.glb.length > plain.glb.length);
});
