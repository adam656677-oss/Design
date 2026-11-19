import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../app/store.js';
import { importCatalog } from '../src/catalog/catalog.js';
import { buildTrimNodes } from '../src/export/surfaceMesh.js';

const catalog = importCatalog(readFileSync(new URL('../data/sample-catalog.json', import.meta.url), 'utf8'));
const opt = { doorStyle: 'shaker', finish: 'white', hardware: 'none' };
const base = (w) => ({ width: w, height: 34.5, depth: 24, options: opt });
const wallCab = (w) => ({ width: w, height: 30, depth: 12, options: { doorStyle: 'glass', finish: 'white' } });
const room = () => {
  const app = createApp({ catalog });
  app.newRoom(12, 10);
  return app;
};

test('trim is off by default and the view says so', () => {
  const app = room();
  app.place(app.view.runs[0].id, 'B-STD', base(24), 0);
  assert.equal(app.view.trim, null);
  assert.equal(app.trimSettings.on, false);
});

test('turning trim on adds it to the view as one undoable step', () => {
  const app = room();
  app.place(app.view.runs[0].id, 'B-STD', base(24), 0);
  app.setTrim({ on: true });
  assert.equal(app.view.trim.toeKick.boards.length, 1);
  assert.equal(app.history.labels.at(-1), 'Trim on');
  app.undo();
  assert.equal(app.view.trim, null);
  app.redo();
  assert.equal(app.view.trim.toeKick.boards.length, 1);
  app.setTrim({ on: false });
  assert.equal(app.history.labels.at(-1), 'Trim off');
});

test('the trim follows the cabinets: a cabinet in the middle of a wall gets two end panels', () => {
  const app = room();
  const run = app.view.runs[0];
  app.setTrim({ on: true });
  app.place(run.id, 'B-STD', base(24), 24);
  assert.equal(app.view.trim.endPanels.length, 2);
  app.move(run.id, app.view.runs[0].items[0].id, 0);
  assert.equal(app.view.trim.endPanels.length, 1); // now against the wall on the left
});

test('settings merge, validate, and a refused change adds no step', () => {
  const app = room();
  app.setTrim({ on: true });
  const n = app.history.labels.length;
  app.setTrim({ crown: { on: true, height: 4 } });
  assert.equal(app.trimSettings.crown.height, 4);
  assert.equal(app.trimSettings.crown.projection, 2.75);
  assert.equal(app.trimSettings.toeKick.on, true);
  assert.equal(app.history.labels.at(-1), 'Trim settings');
  assert.throws(() => app.setTrim({ toeKick: { waste: 0.5 } }), /waste factor/);
  assert.equal(app.history.labels.length, n + 1);
});

test('crown that reaches the ceiling is a warning', () => {
  const app = room();
  const run = app.view.runs[0];
  app.place(run.id, 'W-GLS', wallCab(24), 0);
  app.setTrim({ on: true, crown: { on: true, height: 40 } });
  assert.ok(app.view.warnings.some((w) => /^Trim: Wall \d+: crown .* ceiling/.test(w)));
  app.setTrim({ crown: { height: 3 } });
  assert.ok(!app.view.warnings.some((w) => w.startsWith('Trim:')));
});

test('save and load keep the settings; an old file without trim loads with trim off', () => {
  const app = room();
  app.place(app.view.runs[0].id, 'B-STD', base(24), 0);
  app.setTrim({ on: true, toeKick: { pricePerFootCents: 350 } });
  const b = createApp({ catalog });
  b.load(app.save());
  assert.equal(b.trimSettings.on, true);
  assert.equal(b.trimSettings.toeKick.pricePerFootCents, 350);
  assert.equal(b.view.trim.toeKick.boards.length, 1);
  const old = JSON.parse(app.save());
  delete old.trim;
  const c = createApp({ catalog });
  c.load(JSON.stringify(old));
  assert.equal(c.trimSettings.on, false);
  assert.equal(c.view.trim, null);
});

test('the 3D model gets end panels and crown boards; the GLB counts them', () => {
  const app = room();
  const run = app.view.runs[0];
  app.place(run.id, 'B-STD', base(24), 24);
  app.place(run.id, 'W-GLS', wallCab(24), 24);
  app.setTrim({ on: true, crown: { on: true } });
  const nodes = buildTrimNodes(app.view.trim);
  assert.equal(nodes.filter((n) => n.extras.kind === 'endpanel').length, app.view.trim.endPanels.length);
  assert.equal(nodes.filter((n) => n.extras.kind === 'crown').length, 1);
  const zs = nodes.find((n) => n.extras.kind === 'crown').mesh.positions.filter((_, i) => i % 3 === 2);
  assert.equal(Math.min(...zs), 54 + 30);
  assert.equal(Math.max(...zs), 54 + 30 + 3);
  const g = app.exportGlb();
  assert.equal(g.counts.endPanels, app.view.trim.endPanels.length);
  assert.equal(g.counts.crownBoards, 1);
  assert.equal(buildTrimNodes(null).length, 0);
});

test('a project without trim exports no trim counts', () => {
  const app = room();
  app.place(app.view.runs[0].id, 'B-STD', base(24), 0);
  assert.equal('endPanels' in app.exportGlb().counts, false);
});
